import { uniqueKey } from "@handijitcom/data";
import { createSequences, createStore } from "@handijitcom/data/sqlite";
import type { Opportunity } from "@handijitcom/domain-opportunity";
import { sortKeyTr } from "@handijitcom/tr";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  operation,
  operationTable,
  tableRecord,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  ASSIGNMENT_RULE,
  crmError,
  LEAD,
  LEAD_SOURCE,
  RELATED_TYPES,
  workingDeadline,
} from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { id, text, whyIfTold } from "../input";
import { freeName } from "../names";
import { CRM_TABLE } from "../schema";
import { MORNING, writeScanned } from "../tasks";
import type { CrmWorld } from "../world";
import { LEAD_NAME } from "./activities";

/** The kinds that are a contact with the lead: a task or a note is none. */
const CONTACT_KINDS: ReadonlySet<unknown> = new Set([
  "call",
  "meeting",
  "visit",
  "email",
]);

const OPEN_LEADS = "('new','contacted','qualified')";
const lead_name = LEAD_NAME.replaceAll("l.", "t.");

/** A lead nobody has spoken to in time. */
const lateOf = (now: string): string =>
  `(t.first_contact_at IS NULL AND t.status IN ${OPEN_LEADS} AND t.first_contact_due_at < '${now}')`;

const sourceRecord = ({ data }: CrmWorld): RecordService =>
  tableRecord(data, {
    table: CRM_TABLE.lead_source,
    joins: `LEFT JOIN (SELECT source_id, count(*) AS leads FROM crm_lead
      WHERE deleted_at IS NULL GROUP BY source_id) l ON l.source_id = t.id`,
    select: `t.name AS name, t.active AS active, coalesce(l.leads, 0) AS lead_count`,
    booleans: ["active"],
    filters: { active: "t.active" },
    keys: { name: "name_key" },
    write: ({ previous, value }) => ({
      ...freeName(
        data,
        "crm_lead_source",
        value("name") as string,
        previous?.id
      ),
      active: value("active"),
    }),
    canRemove: ({ lead_count }) => {
      if (Number(lead_count) > 0)
        throw crmError(
          "BLOCKED",
          "Adayı olan geliş yolu silinmez; “Kullanımda” işaretini kaldırın."
        );
    },
  });

const ruleRecord = ({ data }: CrmWorld): RecordService =>
  tableRecord(data, {
    table: CRM_TABLE.assignment_rule,
    joins: "LEFT JOIN crm_lead_source s ON s.id = t.source_id",
    select: `t.name AS name, t.source_id AS source, s.name AS source_name,
      t.staff_ids_json AS people, t.sort_order AS sort_order, t.active AS active`,
    booleans: ["active"],
    read: (row) => ({ people: JSON.parse(row["people"] as string) }),
    sorts: { sort_order: "t.sort_order" },
    write: ({ previous, value }) => {
      const people = value("people") as readonly string[];
      return {
        name: value("name"),
        name_sort: sortKeyTr(value("name") as string),
        source_id: value("source"),
        staff_ids_json: people,
        sort_order: value("sort_order"),
        active: value("active"),
        // Other people: the turn starts with the first of them.
        ...(previous !== null &&
        JSON.stringify(previous["people"]) !== JSON.stringify(people)
          ? { last_index: -1 }
          : {}),
      };
    },
  });

type RuleRow = {
  readonly id: string;
  readonly version: number;
  readonly staff_ids_json: string;
  readonly last_index: number;
};

/** Whose turn it is for a lead of a source; the first rule that fits, who left is passed over. */
const nextOwner = ({ data }: CrmWorld, sourceId: string): string | null => {
  const rule = data.db
    .prepare(
      `SELECT id, version, staff_ids_json, last_index FROM crm_assignment_rule
       WHERE active = 1 AND deleted_at IS NULL AND (source_id IS NULL OR source_id = ?)
       ORDER BY sort_order, created_at, id LIMIT 1`
    )
    .get(sourceId) as RuleRow | undefined;
  if (rule === undefined) return null;
  const people = JSON.parse(rule.staff_ids_json) as string[];
  const works = data.db.prepare(
    "SELECT 1 FROM employee_staff WHERE id = ? AND status = 'active' AND deleted_at IS NULL"
  );
  for (let step = 1; step <= people.length; step += 1) {
    const index = (rule.last_index + step) % people.length;
    const person = people[index] as string;
    if (works.get(person) === undefined) continue;
    createStore(data, CRM_TABLE.assignment_rule).update(rule.id, rule.version, {
      last_index: index,
    });
    return person;
  }
  return null;
};

const leadRecord = (
  world: CrmWorld
): Required<Omit<RecordService, "asks" | "totals" | "undoInsert">> => {
  const { clock, data, settings } = world;
  const numbers = createSequences(data);
  const dueFrom = (receivedAt: string): string =>
    new Date(
      workingDeadline(
        Date.parse(receivedAt),
        clock.today(),
        Number(settings.read("leads.firstContactHours")) * 60,
        {
          start: settings.read("leads.workStart") as string,
          end: settings.read("leads.workEnd") as string,
          lastWeekday: settings.read("leads.lastWeekday") as number,
        }
      )
    ).toISOString();
  return tableRecord(data, {
    table: CRM_TABLE.lead,
    joins: `JOIN crm_lead_source s ON s.id = t.source_id
      LEFT JOIN employee_staff e ON e.id = t.owner_id`,
    select: () => `t.code AS code, ${lead_name} AS name,
      NULLIF(t.company_name, '') AS company_name, NULLIF(t.person_name, '') AS person_name,
      NULLIF(t.phone_e164, '') AS phone, NULLIF(t.email, '') AS email, t.source_id AS source,
      s.name AS source_name, NULLIF(t.interest, '') AS interest, t.owner_id AS owner,
      e.name AS owner_name, t.received_at AS received_at,
      t.first_contact_due_at AS first_contact_due_at, t.first_contact_at AS first_contact_at,
      ${lateOf(clock.now())} AS is_late, t.owner_id IS NULL AS is_unowned,
      t.status AS status, NULLIF(t.disqualify_reason, '') AS disqualify_reason, t.account_id AS account_id,
      t.opportunity_id AS opportunity_id`,
    booleans: ["is_late", "is_unowned"],
    filters: {
      unowned: "(t.owner_id IS NULL)",
      status: "t.status",
      source: "t.source_id",
      owner: "t.owner_id",
      late: (value) =>
        value === true
          ? { sql: lateOf(clock.now()), params: [] }
          : { sql: "", params: [] },
    },
    sorts: { received_at: "t.received_at", code: "t.code" },
    keys: { code: "code_key" },
    write: ({ previous, value }) => {
      if (previous?.["status"] === "converted")
        throw crmError(
          "WRONG_STATUS",
          "Müşteriye dönüştürülen aday değişmez; müşterisini açın."
        );
      const name =
        (value("company_name") as string | null) ??
        (value("person_name") as string);
      const row = {
        company_name: value("company_name") ?? "",
        person_name: value("person_name") ?? "",
        name_sort: sortKeyTr(name),
        phone_e164: value("phone") ?? "",
        email: value("email") ?? "",
        source_id: value("source"),
        interest: value("interest") ?? "",
        owner_id: value("owner"),
      };
      if (previous !== null) return row;
      const receivedAt = clock.now();
      const { text: code } = numbers.next("crm.lead", {
        prefix: "AD",
        width: 5,
      });
      return {
        ...row,
        owner_id: row.owner_id ?? nextOwner(world, row.source_id as string),
        code,
        code_key: uniqueKey(code),
        received_at: receivedAt,
        first_contact_due_at: dueFrom(receivedAt),
        status: "new",
      };
    },
    canRemove: ({ status }) => {
      if (status === "converted")
        throw crmError("BLOCKED", "Müşteriye dönüştürülen aday silinmez.");
    },
  });
};

/** A lead nobody has spoken to in time: one task for its owner, or for nobody yet. */
const remindFirstContacts = ({
  clock,
  data,
}: Pick<CrmWorld, "clock" | "data">): number =>
  (
    data.db
      .prepare(
        `SELECT t.id AS id, ${lead_name} AS name, t.owner_id AS owner FROM crm_lead t
         WHERE t.deleted_at IS NULL AND ${lateOf(clock.now())}`
      )
      .all() as unknown as {
      readonly id: string;
      readonly name: string;
      readonly owner: string | null;
    }[]
  ).filter(
    ({ id: leadId, name, owner }) =>
      writeScanned(data, {
        key: `first-contact:${leadId}`,
        kind: "task",
        subject: `İlk teması geçen aday: ${name}`,
        ownerId: owner,
        related: { type: RELATED_TYPES.lead, id: leadId },
        dueAt: `${clock.today()}T${MORNING}`,
      }) !== null
  ).length;

/** `leads`: who asked, whose turn it is, and the customer and opportunity a lead becomes. */
const leadsModule = (world: CrmWorld): OperationTable => {
  const { bridge, call, clock, data, hooks, local, operations, services } =
    world;
  const leads = createStore(data, CRM_TABLE.lead);
  const activities = createStore(data, CRM_TABLE.activity);
  const record = leadRecord(world);
  const need = (leadId: string): RecordServiceRow => {
    const row = record.get(leadId);
    if (row === null)
      throw crmError("NOT_FOUND", "Aday bulunamadı; silinmiş olabilir.");
    return row;
  };
  const openLead = (leadId: string): RecordServiceRow => {
    const row = need(leadId);
    if (row["status"] === "converted" || row["status"] === "disqualified")
      throw crmError(
        "WRONG_STATUS",
        "Bu aday kapandı: müşteriye dönüştürülmüş ya da elenmiş."
      );
    return row;
  };
  /** Closes the reminder a night opened: the lead was spoken to, or is no lead any more. */
  const closeReminder = (leadId: string): void => {
    const [task] = activities.list({
      where: "origin_key = ? AND status = 'planned'",
      params: [`first-contact:${leadId}`],
    });
    if (task !== undefined)
      activities.update(task["id"] as string, task["version"] as number, {
        status: "cancelled",
      });
  };
  // The first contact is the first call, meeting, visit or e-mail with the lead.
  hooks.activityDone.push((activityId) => {
    const done = activities.require(activityId);
    if (
      done["related_type"] !== RELATED_TYPES.lead ||
      !CONTACT_KINDS.has(done["kind"])
    )
      return;
    const lead = leads.get(done["related_id"] as string);
    if (lead === undefined || lead["status"] === "converted") return;
    closeReminder(lead["id"] as string);
    if (lead["first_contact_at"] !== null) return;
    leads.update(lead["id"] as string, lead["version"] as number, {
      first_contact_at: clock.now(),
      ...(lead["status"] === "new" ? { status: "contacted" } : {}),
    });
  });

  return {
    ...bridge(LEAD_SOURCE, sourceRecord(world)),
    ...bridge(ASSIGNMENT_RULE, ruleRecord(world)),
    ...bridge(LEAD, record),
    ...operationTable(operations, "leads", {
      "leads.lead.logContact": operation({
        input: z.object({
          lead: id,
          kind: z.enum(["call", "meeting", "visit", "email"]),
          outcome: text.min(1, "Sonucunu yazın."),
        }),
        undo: "Görüşme yazıldı",
        run: ({ kind, lead, outcome }) => {
          const row = openLead(lead);
          const activity = activities.insert({
            kind,
            subject: `Aday görüşmesi: ${String(row["name"])}`,
            related_type: RELATED_TYPES.lead,
            related_id: lead,
            owner_id: row["owner"],
            due_at: local(),
            done_at: local(),
            status: "done",
            outcome,
          })["id"] as string;
          for (const told of hooks.activityDone) told(activity);
          return { id: activity };
        },
      }),
      "leads.lead.qualify": operation({
        input: z.object({ lead: id }),
        undo: "Aday uygun bulundu",
        run: ({ lead }) => {
          const row = openLead(lead);
          leads.update(lead, row.version, { status: "qualified" });
          return {};
        },
      }),
      "leads.lead.disqualify": operation({
        input: z.object({ lead: id, reason: whyIfTold }),
        undo: "Aday elendi",
        run: ({ lead, reason: why }) => {
          const row = openLead(lead);
          leads.update(lead, row.version, {
            status: "disqualified",
            disqualify_reason: why,
          });
          closeReminder(lead);
          return {};
        },
      }),
      "leads.lead.reopen": operation({
        input: z.object({ lead: id }),
        undo: "Aday yeniden açıldı",
        run: ({ lead }) => {
          const row = need(lead);
          if (row["status"] !== "disqualified")
            throw crmError(
              "WRONG_STATUS",
              "Yalnız elenen aday yeniden açılır."
            );
          leads.update(lead, row.version, {
            status: row["first_contact_at"] === null ? "new" : "contacted",
            disqualify_reason: "",
          });
          return {};
        },
      }),
      "leads.lead.convert": operation({
        input: z
          .object({
            lead: id,
            /** The saved customer the lead is; null: a new one. */
            account: id.nullable().default(null),
            newAccount: z
              .record(z.string(), z.unknown())
              .nullable()
              .default(null),
            opportunity: z
              .record(z.string(), z.unknown())
              .nullable()
              .default(null),
          })
          .refine(
            ({ account, newAccount }) =>
              (account === null) !== (newAccount === null),
            { message: "Kayıtlı müşteriyi seçin ya da yeni müşteri yazın." }
          ),
        write: true,
        run: ({ account, lead, newAccount, opportunity }) => {
          const row = openLead(lead);
          const accountId =
            account ??
            call<{ id: string }>("party.account:save", {
              ...newAccount,
              owner: newAccount?.["owner"] ?? row["owner"],
              source: row["source_name"],
            }).id;
          // The person who asked becomes the business's contact person.
          const person = row["person_name"] as string | null;
          if (
            account === null &&
            newAccount?.["kind"] !== "person" &&
            person !== null
          )
            call("party.contact-person:save", {
              account: accountId,
              name: person,
              phone: row["phone"],
              email: row["email"],
            });
          const opportunityId =
            opportunity === null
              ? null
              : call<{ id: string }>("sales.opportunity:save", {
                  ...opportunity,
                  account: accountId,
                }).id;
          if (opportunityId !== null) {
            const { opportunities } = services.opportunities;
            const { version } = opportunities.get(opportunityId) as Opportunity;
            opportunities.save({
              id: opportunityId,
              version,
              origin: { type: RELATED_TYPES.lead, id: lead },
            });
          }
          // What was spoken with the lead is the customer's history too.
          for (const activity of activities.list({
            where: "related_type = ? AND related_id = ?",
            params: [RELATED_TYPES.lead, lead],
          }))
            activities.update(
              activity["id"] as string,
              activity["version"] as number,
              { account_id: accountId }
            );
          closeReminder(lead);
          leads.update(lead, need(lead).version, {
            status: "converted",
            account_id: accountId,
            opportunity_id: opportunityId,
          });
          return { account: accountId, opportunity: opportunityId };
        },
      }),
    }),
  };
};

export { leadsModule, remindFirstContacts };
