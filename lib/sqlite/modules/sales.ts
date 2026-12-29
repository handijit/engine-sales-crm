import { createStore } from "@handijitcom/data/sqlite";
import { newId } from "@handijitcom/data";
import type { Opportunity } from "@handijitcom/domain-opportunity";
import { OPPORTUNITY_TABLES } from "@handijitcom/domain-opportunity/sqlite";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  allOf,
  inClause,
  operation,
  operationTable,
  rangeClause,
  tableRecord,
  tableView,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  COMPETITOR,
  crmError,
  LOST_REASON,
  OPPORTUNITY,
  QUOTE_STATE_SQL,
  RELATED_TYPES,
  STAGE,
  weighted,
} from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { defineFunnel, stagesOf } from "../funnel";
import type { Stage } from "../funnel";
import { day, id } from "../input";
import { freeName } from "../names";
import { CLOSED_FROM_SQL, CLOSED_SQL, CRM_TABLE } from "../schema";
import { FUNNEL } from "../services";
import { MORNING, writeScanned } from "../tasks";
import type { CrmWorld } from "../world";

const OPPORTUNITY_JOINS = `JOIN casefile_file f ON f.id = t.file_id AND f.deleted_at IS NULL
  LEFT JOIN crm_stage g ON g.stage_key = f.stage AND g.deleted_at IS NULL
  LEFT JOIN crm_opportunity_detail d ON d.opportunity_id = t.id AND d.deleted_at IS NULL
  LEFT JOIN party_account a ON a.id = f.party_id
  LEFT JOIN party_contact c ON c.id = a.contact_id
  LEFT JOIN employee_staff s ON s.id = f.owner_user_id
  LEFT JOIN product_group u ON u.id = d.product_group_id
  LEFT JOIN crm_competitor k ON k.id = d.competitor_id
  LEFT JOIN opportunity_lost_reason r ON r.id = t.lost_reason_id
  LEFT JOIN crm_lead l ON t.origin_type = '${RELATED_TYPES.lead}' AND l.id = t.origin_id
  LEFT JOIN crm_lead_source w ON w.id = l.source_id`;

const overdue = (today: string): string =>
  `(f.state IN ('open','on_hold') AND t.decision_date < '${today}')`;

const opportunityView = ({
  clock,
  data,
}: CrmWorld): ReturnType<typeof tableView> =>
  tableView(data, {
    table: OPPORTUNITY_TABLES.opportunity,
    joins: OPPORTUNITY_JOINS,
    select:
      () => `f.title AS name, f.party_id AS account, c.name AS account_name,
      NULLIF(c.phone_e164, '') AS account_phone, g.id AS stage,
      g.name AS stage_name, g.probability AS probability, t.expected_amount AS amount,
      t.decision_date AS decision_date, f.owner_user_id AS owner, s.name AS owner_name,
      d.product_group_id AS product_group, u.name AS product_group_name, w.name AS source,
      NULLIF(f.note, '') AS note, f.state AS state, t.won_amount AS won_amount,
      f.actual_date AS closed_on, t.lost_reason_id AS lost_reason, r.label AS lost_reason_name,
      NULLIF(t.lost_note, '') AS lost_note, d.competitor_id AS competitor,
      k.name AS competitor_name, d.recontact_on AS recontact_on,
      CASE WHEN f.state = 'on_hold' THEN t.reopen_date END AS reopen_date,
      report_day(t.last_contact_at) AS last_activity, ${overdue(clock.today())} AS is_overdue`,
    booleans: ["is_overdue"],
    totals: { amount: "t.expected_amount", won_amount: "t.won_amount" },
    read: ({ id: opportunityId }) => {
      const people = data.db
        .prepare(
          `SELECT contact_id AS id, contact_name AS name FROM opportunity_contact_role
           WHERE opportunity_id = ? AND contact_type = 'party.person' AND deleted_at IS NULL
           ORDER BY contact_name, id`
        )
        .all(opportunityId) as { id: string; name: string }[];
      return {
        people: people.map((person) => person.id),
        people_names: people.map((person) => person.name),
      };
    },
    filters: {
      state: "f.state",
      stage: "g.id",
      owner: "f.owner_user_id",
      account: "f.party_id",
      decision: (value) => rangeClause("t.decision_date", value as never),
      closed: (value) => rangeClause("f.actual_date", value as never),
      overdue: (value) =>
        value === true
          ? { sql: overdue(clock.today()), params: [] }
          : { sql: "", params: [] },
    },
    sorts: {
      name: "f.title",
      amount: "t.expected_amount",
      decision_date: "t.decision_date",
    },
    name: "f.title",
    search: "(f.search || ' ' || coalesce(c.search, ''))",
  });

/** An opportunity as the engine's record keeps it: the package's row, its file and the detail. */
const opportunityRecord = (world: CrmWorld): RecordService => {
  const { data, services } = world;
  const { contacts, opportunities } = services.opportunities;
  const details = createStore(data, CRM_TABLE.opportunity_detail);
  const view = opportunityView(world);
  const stageKey = (stageId: unknown): string | undefined => {
    if (typeof stageId !== "string") return undefined;
    return stagesOf(data).find((stage) => stage.id === stageId)?.stage_key;
  };
  const savePeople = (
    opportunityId: string,
    people: readonly string[]
  ): void => {
    const kept = contacts.list(opportunityId);
    for (const { contact } of kept)
      if (!people.includes(contact.id)) contacts.remove(opportunityId, contact);
    for (const personId of people) {
      const person = data.db
        .prepare(
          `SELECT p.name AS name, r.role AS role FROM party_contact_person p
           LEFT JOIN crm_person_profile r ON r.person_id = p.id AND r.deleted_at IS NULL
           WHERE p.id = ?`
        )
        .get(personId) as { name: string; role: string | null };
      contacts.save(opportunityId, {
        contact: { type: "party.person", id: personId, name: person.name },
        role: person.role ?? "user",
      });
    }
  };
  return {
    ...view,
    save: ({ id: opportunityId, values, version }, previous) => {
      const has = (field: string): boolean => Object.hasOwn(values, field);
      if (previous !== null && previous["state"] !== "open")
        if (previous["state"] !== "on_hold")
          throw crmError(
            "WRONG_STATUS",
            "Kapanan fırsat değişmez; önce “Yeniden aç” deyin."
          );
      const wanted = stageKey(values["stage"]);
      if (previous === null && wanted !== undefined)
        requireOpenStage(data, wanted);
      const saved = opportunities.save({
        ...(opportunityId === null
          ? { type: FUNNEL, source: "manual", currency: "TRY" }
          : { id: opportunityId, version: version as number }),
        ...(previous === null && wanted !== undefined ? { stage: wanted } : {}),
        ...(has("name") ? { title: values["name"] as string } : {}),
        ...(has("account")
          ? {
              party: {
                type: "party.account",
                id: values["account"] as string,
                name: (
                  data.db
                    .prepare(
                      `SELECT c.name AS name FROM party_account a
                       JOIN party_contact c ON c.id = a.contact_id WHERE a.id = ?`
                    )
                    .get(values["account"] as string) as { name: string }
                ).name,
              },
            }
          : {}),
        ...(has("owner")
          ? { ownerUserId: values["owner"] as string | null }
          : {}),
        ...(has("note")
          ? { note: (values["note"] as string | null) ?? "" }
          : {}),
        ...(has("amount")
          ? { expectedAmount: values["amount"] as number | null }
          : {}),
        ...(has("decision_date")
          ? { decisionDate: values["decision_date"] as string }
          : {}),
      });
      if (has("product_group") || previous === null) {
        const [detail] = details.list({
          where: "opportunity_id = ?",
          params: [saved.id],
        });
        const group = values["product_group"] ?? null;
        if (detail === undefined)
          details.insert({ opportunity_id: saved.id, product_group_id: group });
        else
          details.update(detail["id"] as string, detail["version"] as number, {
            product_group_id: group,
          });
      }
      if (has("people"))
        savePeople(saved.id, values["people"] as readonly string[]);
      if (previous !== null && wanted !== undefined)
        moveTo(world, saved.id, wanted);
      return saved.id;
    },
    remove: ({ id: opportunityId, version }) => {
      if (
        data.db
          .prepare(
            `SELECT 1 FROM commercialdocument_document WHERE origin_type = ? AND origin_id = ?
             AND deleted_at IS NULL LIMIT 1`
          )
          .get(RELATED_TYPES.opportunity, opportunityId) !== undefined
      )
        throw crmError(
          "BLOCKED",
          "Teklifi olan fırsat silinmez; “Kaybedildi” deyin."
        );
      const { state } = opportunities.get(opportunityId) as Opportunity;
      if (state === "done" || state === "cancelled")
        throw crmError(
          "BLOCKED",
          "Kapanan fırsat raporlarda sayılır, silinmez; önce “Yeniden aç” deyin."
        );
      opportunities.remove(opportunityId, version);
    },
    restore: ({ id: opportunityId, version }) => {
      opportunities.restore(opportunityId, version);
      return view.get(opportunityId) as RecordServiceRow;
    },
  };
};

const requireOpenStage = (data: CrmWorld["data"], key: string): Stage => {
  const stage = stagesOf(data).find((each) => each.stage_key === key) as Stage;
  if (stage.state !== "open")
    throw crmError(
      "WRONG_STATUS",
      "Kazanma, kaybetme ve erteleme kendi düğmeleriyle yapılır.",
      "stage"
    );
  return stage;
};

/** Moves an open opportunity along the funnel; a stage that asks for a sent quote waits for it. */
const moveTo = (
  { data, services }: CrmWorld,
  opportunityId: string,
  key: string,
  version?: number
): void => {
  const { opportunities } = services.opportunities;
  const card = opportunities.get(opportunityId) as Opportunity;
  if (card.stage === key) return;
  if (card.state !== "open")
    throw crmError(
      "WRONG_STATUS",
      "Yalnız açık fırsatın aşaması değişir; önce “Yeniden aç” deyin.",
      "stage"
    );
  const stage = requireOpenStage(data, key);
  if (
    stage.needs_quote === 1 &&
    data.db
      .prepare(
        `SELECT 1 FROM commercialdocument_document WHERE type = 'quote' AND origin_type = ?
         AND origin_id = ? AND finalized_at IS NOT NULL AND deleted_at IS NULL LIMIT 1`
      )
      .get(RELATED_TYPES.opportunity, opportunityId) === undefined
  )
    throw crmError(
      "WRONG_STATUS",
      `“${stage.name}” aşamasına geçmek için önce teklifi gönderin.`,
      "stage"
    );
  opportunities.move(opportunityId, key, {
    version: version ?? card.version,
  });
};

const stageRecord = (world: CrmWorld): RecordService => {
  const { data, services } = world;
  const record = tableRecord(data, {
    table: CRM_TABLE.stage,
    joins: `LEFT JOIN (SELECT f.stage AS stage, count(*) AS held FROM opportunity_opportunity o
      JOIN casefile_file f ON f.id = o.file_id
      WHERE o.deleted_at IS NULL GROUP BY f.stage) h ON h.stage = t.stage_key`,
    select: `t.name AS name, t.probability AS probability, t.sort_order AS sort_order,
      t.needs_quote AS needs_quote, t.state AS state, t.stage_key AS stage_key,
      coalesce(h.held, 0) AS open_count`,
    booleans: ["needs_quote"],
    keys: { name: "name_key" },
    sorts: {
      sort_order:
        "CASE t.state WHEN 'open' THEN 0 WHEN 'on_hold' THEN 1 WHEN 'done' THEN 2 ELSE 3 END, t.sort_order",
    },
    write: ({ previous, value }) => {
      const state = (previous?.["state"] as string | undefined) ?? "open";
      // Won is certain, lost is nothing, one put off is in no forecast; they have no place in a row.
      if (previous !== null && state !== "open")
        for (const field of ["probability", "sort_order", "needs_quote"])
          if (value(field) !== previous[field])
            throw crmError(
              "WRONG_STATUS",
              "Kazanma, kaybetme ve erteleme aşamasının yalnız adı değişir.",
              field
            );
      return {
        ...(previous === null
          ? { stage_key: `s${newId().replaceAll("-", "").slice(-12)}`, state }
          : {}),
        ...freeName(data, "crm_stage", value("name") as string, previous?.id),
        probability: value("probability"),
        sort_order: value("sort_order"),
        needs_quote: value("needs_quote") === true,
      };
    },
    saved: () => {
      defineFunnel(data, services);
    },
    canRemove: ({ open_count, state }) => {
      if (state !== "open")
        throw crmError(
          "BLOCKED",
          "Bu aşama silinmez; adını değiştirebilirsiniz."
        );
      if (Number(open_count) > 0)
        throw crmError(
          "BLOCKED",
          "Fırsatı olan aşama silinmez; önce fırsatları başka aşamaya alın."
        );
      if (stagesOf(data).filter((stage) => stage.state === "open").length < 2)
        throw crmError("BLOCKED", "Huninin en az bir açık aşaması olmalı.");
    },
    removed: () => {
      defineFunnel(data, services);
    },
  });
  const { restore } = record;
  return {
    ...record,
    restore: (item) => {
      const row = restore(item);
      defineFunnel(data, services);
      return row;
    },
  };
};

const lostReasonRecord = ({ data, services }: CrmWorld): RecordService => {
  const { lostReasons } = services.opportunities;
  const view = tableView(data, {
    table: OPPORTUNITY_TABLES.lostReason,
    select: `t.label AS name, t.active AS active, t.code AS code, t.sort_order AS sort_order,
      (SELECT count(*) FROM opportunity_opportunity o WHERE o.lost_reason_id = t.id
        AND o.deleted_at IS NULL) AS lost_count`,
    booleans: ["active"],
    name: "t.label_sort",
    sorts: { name: "t.label_sort" },
  });
  return {
    ...view,
    save: ({ values }, previous) => {
      const label = (values["name"] ?? previous?.["name"]) as string;
      const twin = lostReasons
        .list({ includeInactive: true })
        .find(
          (each) =>
            each.id !== previous?.id &&
            each.label.toLocaleLowerCase("tr") === label.toLocaleLowerCase("tr")
        );
      if (twin !== undefined)
        throw crmError("CONFLICT", "Bu adda bir kayıp nedeni var.", "name");
      return lostReasons.define(
        (previous?.["code"] as string | undefined) ??
          `r${newId().replaceAll("-", "").slice(-12)}`,
        {
          label,
          active: (values["active"] ?? previous?.["active"]) as boolean,
          sortOrder: (previous?.["sort_order"] as number | undefined) ?? 99,
        }
      ).id;
    },
    remove: (_item, previous) => {
      if (Number(previous["lost_count"]) > 0)
        throw crmError(
          "BLOCKED",
          "Kayıpta kullanılan neden silinmez; “Kullanımda” işaretini kaldırın."
        );
      lostReasons.remove(previous["code"] as string);
    },
  };
};

const competitorRecord = ({ data }: CrmWorld): RecordService =>
  tableRecord(data, {
    table: CRM_TABLE.competitor,
    select: `t.name AS name, NULLIF(t.note, '') AS note, (SELECT count(*)
      FROM crm_opportunity_detail d WHERE d.competitor_id = t.id AND d.deleted_at IS NULL)
      AS lost_count`,
    keys: { name: "name_key" },
    write: ({ previous, value }) => ({
      ...freeName(
        data,
        "crm_competitor",
        value("name") as string,
        previous?.id
      ),
      note: value("note") ?? "",
    }),
    canRemove: ({ lost_count }) => {
      if (Number(lost_count) > 0)
        throw crmError("BLOCKED", "Kaybedilen fırsatta yazılı rakip silinmez.");
    },
  });

type Reopened = ReturnType<
  CrmWorld["services"]["opportunities"]["opportunities"]["reopenDue"]
>["reopened"];

/** The night's work: what was put off comes back; which. */
const reopenDue = ({
  clock,
  services,
}: Pick<CrmWorld, "clock" | "services">): Reopened =>
  services.opportunities.opportunities.reopenDue({ today: clock.today() })
    .reopened;

/** A task for each opportunity that came back. */
const remindReopened = (
  { clock, data }: Pick<CrmWorld, "clock" | "data">,
  reopened: Reopened
): void => {
  for (const { key, opportunity } of reopened)
    writeScanned(data, {
      key: `reopened:${key}`,
      kind: "task",
      subject: `Ertelenen fırsat yeniden açıldı: ${opportunity.title}`,
      ownerId: opportunity.ownerUserId,
      accountId: (opportunity.party as { id: string }).id,
      related: { type: RELATED_TYPES.opportunity, id: opportunity.id },
      dueAt: `${clock.today()}T${MORNING}`,
    });
};

/** A lost opportunity is asked again on its day. */
const remindLost = ({
  clock,
  data,
}: Pick<CrmWorld, "clock" | "data">): void => {
  const today = clock.today();
  const lost = data.db
    .prepare(
      `SELECT t.id AS id, f.title AS name, f.owner_user_id AS owner, f.party_id AS account,
         d.recontact_on AS day
       FROM crm_opportunity_detail d JOIN opportunity_opportunity t ON t.id = d.opportunity_id
         AND t.deleted_at IS NULL
       JOIN casefile_file f ON f.id = t.file_id
       WHERE d.recontact_on <= ? AND d.deleted_at IS NULL AND f.state = 'cancelled'`
    )
    .all(today) as unknown as {
    readonly id: string;
    readonly name: string;
    readonly owner: string | null;
    readonly account: string | null;
    readonly day: string;
  }[];
  for (const row of lost)
    writeScanned(data, {
      key: `recontact:${row.id}:${row.day}`,
      kind: "task",
      subject: `Kaybedilen fırsat için yeniden görüşün: ${row.name}`,
      ownerId: row.owner,
      accountId: row.account,
      related: { type: RELATED_TYPES.opportunity, id: row.id },
      dueAt: `${today}T${MORNING}`,
    });
};

/** `sales`: the funnel, its board and the weighted forecast. */
const salesModule = (world: CrmWorld): OperationTable => {
  const { bridge, clock, data, hooks, operations, services } = world;
  const { opportunities } = services.opportunities;
  const details = createStore(data, CRM_TABLE.opportunity_detail);
  const activities = createStore(data, CRM_TABLE.activity);
  const closings = createStore(data, CRM_TABLE.closing);

  const need = (opportunityId: string): Opportunity => {
    const card = opportunities.get(opportunityId);
    if (card === null)
      throw crmError("NOT_FOUND", "Fırsat bulunamadı; silinmiş olabilir.");
    return card;
  };
  const openCard = (opportunityId: string): Opportunity => {
    const card = need(opportunityId);
    if (card.state !== "open" && card.state !== "on_hold")
      throw crmError("WRONG_STATUS", "Bu fırsat zaten kapandı.");
    return card;
  };
  const firstOf = (state: Stage["state"]): string =>
    (stagesOf(data).find((stage) => stage.state === state) as Stage).stage_key;
  const saveDetail = (
    opportunityId: string,
    patch: Readonly<Record<string, string | null>>
  ): void => {
    // Written with the opportunity itself.
    const [detail] = details.list({
      where: "opportunity_id = ?",
      params: [opportunityId],
    }) as unknown as [RecordServiceRow];
    details.update(detail.id, detail.version, patch);
  };
  /** Keeps a closing as it is today: what is changed once it is open again never reaches it. */
  const noteClosing = (opportunityId: string): void => {
    closings.insert({
      ...(data.db
        .prepare(`SELECT ${CLOSED_SQL} FROM ${CLOSED_FROM_SQL} AND o.id = ?`)
        .get(opportunityId) as object),
      closed_on: clock.today(),
    });
  };
  /** The closing of one that is opened again; one put off never closed. */
  const noteReopening = (opportunityId: string): void => {
    for (const row of closings.list({
      where: "opportunity_id = ? AND reopened_on IS NULL",
      params: [opportunityId],
    }) as unknown as RecordServiceRow[])
      closings.update(row.id, row.version, { reopened_on: clock.today() });
  };

  /** The opportunity an activity speaks of with the customer; null when there is none. */
  const spokenOf = (activityId: string): string | null => {
    const activity = activities.require(activityId);
    const id = activity["related_id"] as string;
    return activity["related_type"] === RELATED_TYPES.opportunity &&
      activity["kind"] !== "note" &&
      opportunities.get(id) !== null
      ? id
      : null;
  };
  hooks.activityDone.push((activityId) => {
    const id = spokenOf(activityId);
    if (id !== null) opportunities.recordContact(id, clock.now(), activityId);
  });
  hooks.activityReopened.push((activityId) => {
    const id = spokenOf(activityId);
    if (id !== null) opportunities.takeBackContact(id, activityId);
  });

  return {
    ...bridge(STAGE, stageRecord(world)),
    ...bridge(LOST_REASON, lostReasonRecord(world)),
    ...bridge(COMPETITOR, competitorRecord(world)),
    ...bridge(OPPORTUNITY, opportunityRecord(world)),
    ...operationTable(operations, "sales", {
      "sales.opportunity.move": operation({
        input: z.object({ id, stage: id, version: z.number().int().nullish() }),
        write: true,
        run: ({ id: opportunityId, stage, version }) => {
          need(opportunityId);
          const wanted = stagesOf(data).find((each) => each.id === stage);
          if (wanted === undefined)
            throw crmError("NOT_FOUND", "Aşama bulunamadı.", "stage");
          moveTo(world, opportunityId, wanted.stage_key, version ?? undefined);
          return {};
        },
      }),
      "sales.opportunity.win": operation({
        input: z.object({
          id,
          /** KDV hariç; default the expected amount. */
          amount: z.number().int().min(0).nullish(),
          order: id.nullish(),
        }),
        write: true,
        run: ({ amount, id: opportunityId, order }) => {
          const card = openCard(opportunityId);
          opportunities.win(opportunityId, {
            version: card.version,
            stage: firstOf("done"),
            amount: amount ?? card.expectedAmount ?? 0,
            ...(order
              ? { target: { type: RELATED_TYPES.quote, id: order } }
              : {}),
          });
          noteClosing(opportunityId);
          return {};
        },
      }),
      "sales.opportunity.lose": operation({
        input: z.object({
          id,
          reason: z
            .string({ error: "Kayıp nedenini seçin." })
            .min(1, "Kayıp nedenini seçin."),
          competitor: id.nullish(),
          recontactOn: day.nullish(),
          note: z.string().trim().max(1000).default(""),
        }),
        write: true,
        run: ({ competitor, id: opportunityId, note, reason, recontactOn }) => {
          const card = openCard(opportunityId);
          if (recontactOn && recontactOn <= clock.today())
            throw crmError(
              "INVALID",
              "Yeniden görüşme günü bugünden sonra olmalı.",
              "recontactOn"
            );
          const known = data.db
            .prepare(
              "SELECT code FROM opportunity_lost_reason WHERE id = ? AND deleted_at IS NULL"
            )
            .get(reason) as { code: string } | undefined;
          if (known === undefined)
            throw crmError("INVALID", "Kayıp nedenini seçin.", "reason");
          opportunities.markLost(opportunityId, {
            version: card.version,
            stage: firstOf("cancelled"),
            reason: known.code,
            note,
          });
          saveDetail(opportunityId, {
            competitor_id: competitor ?? null,
            recontact_on: recontactOn ?? null,
          });
          noteClosing(opportunityId);
          return {};
        },
      }),
      "sales.opportunity.defer": operation({
        input: z.object({ id, reopenOn: day }),
        write: true,
        run: ({ id: opportunityId, reopenOn }) => {
          const card = openCard(opportunityId);
          if (reopenOn <= clock.today())
            throw crmError(
              "INVALID",
              "Yeniden açılma günü bugünden sonra olmalı.",
              "reopenOn"
            );
          opportunities.defer(opportunityId, {
            version: card.version,
            period: reopenOn,
            periodStart: reopenOn,
            reopenDate: reopenOn,
            stage: firstOf("on_hold"),
            ...(card.state === "open" && card.stage !== null
              ? { reopenStage: card.stage }
              : {}),
          });
          return {};
        },
      }),
      "sales.opportunity.reopen": operation({
        input: z.object({ id }),
        write: true,
        run: ({ id: opportunityId }) => {
          const card = need(opportunityId);
          if (card.state === "open")
            throw crmError("WRONG_STATUS", "Bu fırsat zaten açık.");
          // Won by a quote: the customer's yes is what is taken back, and it opens this one again.
          const accepted = data.db
            .prepare(
              `SELECT t.id AS id FROM commercialdocument_document t
               WHERE t.origin_type = '${RELATED_TYPES.opportunity}' AND t.origin_id = ?
                 AND t.deleted_at IS NULL AND ${QUOTE_STATE_SQL} = 'accepted' LIMIT 1`
            )
            .get(opportunityId) as { id: string } | undefined;
          if (card.state === "done" && accepted !== undefined) {
            world.call("quotes.quote.decide.reverse", { id: accepted.id });
            return {};
          }
          opportunities.move(opportunityId, firstOf("open"), {
            version: card.version,
            reason: "Yeniden açıldı",
          });
          saveDetail(opportunityId, {
            competitor_id: null,
            recontact_on: null,
          });
          noteReopening(opportunityId);
          return {};
        },
      }),
      "sales.board": operation({
        input: z
          .object({
            owner: id.nullish(),
            limit: z.number().int().min(1).max(200).default(50),
          })
          .prefault({}),
        run: ({ limit, owner }) => {
          const today = clock.today();
          const mine = inClause("f.owner_user_id", owner ? [owner] : []);
          return stagesOf(data)
            .filter(({ state }) => state === "open" || state === "on_hold")
            .map((stage) => {
              const where = allOf([
                { sql: "f.stage = ?", params: [stage.stage_key] },
                { sql: "t.deleted_at IS NULL", params: [] },
                mine,
              ]);
              const from = `opportunity_opportunity t ${OPPORTUNITY_JOINS}`;
              const { amount, count } = data.db
                .prepare(
                  `SELECT count(*) AS count, coalesce(sum(t.expected_amount), 0) AS amount
                   FROM opportunity_opportunity t
                   JOIN casefile_file f ON f.id = t.file_id AND f.deleted_at IS NULL
                   WHERE ${where.sql}`
                )
                .get(...where.params) as { amount: number; count: number };
              return {
                id: stage.id,
                name: stage.name,
                state: stage.state,
                probability: stage.probability,
                count,
                amount,
                cards: data.db
                  .prepare(
                    `SELECT t.id AS id, t.version AS version, f.title AS name,
                       c.name AS account_name, t.expected_amount AS amount,
                       t.decision_date AS decision_date, s.name AS owner_name,
                       t.reopen_date AS reopen_date, t.decision_date < ? AS is_overdue
                     FROM ${from} WHERE ${where.sql}
                     ORDER BY t.decision_date, f.title, t.id LIMIT ?`
                  )
                  .all(today, ...where.params, limit)
                  .map((found) => {
                    const card = found as Readonly<Record<string, unknown>>;
                    return { ...card, is_overdue: card["is_overdue"] === 1 };
                  }),
              };
            });
        },
      }),
      "sales.forecast": operation({
        input: z
          .object({
            from: day.nullish(),
            to: day.nullish(),
            owner: id.nullish(),
          })
          .prefault({}),
        run: ({ from, owner, to }) => {
          const where = allOf([
            { sql: "f.state = 'open' AND t.deleted_at IS NULL", params: [] },
            inClause("f.owner_user_id", owner ? [owner] : []),
            from || to
              ? rangeClause("t.decision_date", {
                  from: from ?? null,
                  to: to ?? null,
                } as never)
              : { sql: "", params: [] },
          ]);
          const rows = data.db
            .prepare(
              `SELECT f.stage AS stage, coalesce(t.expected_amount, 0) AS amount
               FROM opportunity_opportunity t
               JOIN casefile_file f ON f.id = t.file_id AND f.deleted_at IS NULL
               WHERE ${where.sql}`
            )
            .all(...where.params) as unknown as {
            readonly stage: string;
            readonly amount: number;
          }[];
          const stages = stagesOf(data)
            .filter(({ state }) => state === "open")
            .map((stage) => {
              const own = rows.filter((row) => row.stage === stage.stage_key);
              return {
                id: stage.id,
                name: stage.name,
                probability: stage.probability,
                count: own.length,
                amount: own.reduce((sum, row) => sum + row.amount, 0),
                weighted: own.reduce(
                  (sum, row) =>
                    sum +
                    weighted({
                      amount: row.amount,
                      probability: stage.probability,
                    }),
                  0
                ),
              };
            });
          return {
            stages,
            amount: stages.reduce((sum, stage) => sum + stage.amount, 0),
            weighted: stages.reduce((sum, stage) => sum + stage.weighted, 0),
          };
        },
      }),
    }),
  };
};

export {
  OPPORTUNITY_JOINS,
  remindLost,
  remindReopened,
  reopenDue,
  salesModule,
};
