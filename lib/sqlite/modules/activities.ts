import { createStore } from "@handijitcom/data/sqlite";
import { addDays } from "@handijitcom/date";
import { nextOccurrence, occurrencesBetween } from "@handijitcom/recurrence";
import type { CalendarRule } from "@handijitcom/recurrence";
import { HOLIDAY_COVERAGE } from "@handijitcom/tr-codes";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  allOf,
  inClause,
  operation,
  operationTable,
  rangeClause,
  tableRecord,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  ACTIVITY,
  crmError,
  RELATED_TYPES,
  VISIT_PLAN,
  visitRule,
} from "@handijitcom/engine-sales-crm";
import type { VisitFrequency } from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { day, id, moment, text } from "../input";
import { CRM_TABLE } from "../schema";
import { MORNING, writeScanned } from "../tasks";
import type { CrmWorld } from "../world";

/** The days ahead a plan's visits stand in the agenda. */
const HORIZON = 30;

const related = (type: string): string =>
  `CASE WHEN t.related_type = '${type}' THEN t.related_id END`;

/** The day an activity stands on. */
const DUE_ON = "substr(t.due_at, 1, 10)";

const ACTIVITY_JOINS = `LEFT JOIN party_account a ON a.id = t.account_id
  LEFT JOIN party_contact c ON c.id = a.contact_id
  LEFT JOIN party_contact_person p ON p.id = t.contact_id
  LEFT JOIN employee_staff s ON s.id = t.owner_id
  LEFT JOIN crm_lead l ON t.related_type = '${RELATED_TYPES.lead}' AND l.id = t.related_id
  LEFT JOIN opportunity_opportunity o ON t.related_type = '${RELATED_TYPES.opportunity}'
    AND o.id = t.related_id
  LEFT JOIN casefile_file f ON f.id = o.file_id
  LEFT JOIN commercialdocument_document q ON t.related_type = '${RELATED_TYPES.quote}'
    AND q.id = t.related_id`;

/** Whether a save writes what came of it; one opened again keeps its old result and stays open. */
const isResultNew = (
  previous: Readonly<Record<string, unknown>> | null,
  outcome: unknown
): boolean =>
  (outcome ?? "") !== "" && outcome !== (previous?.["outcome"] ?? null);

/** What an activity that was done lets go of, and whom it is told to. */
const finished = (
  { data, hooks }: Pick<CrmWorld, "data" | "hooks">,
  activityId: string
): void => {
  const store = createStore(data, CRM_TABLE.activity);
  // The reminder of a visit that was made after all has nothing to say any more.
  const [reminder] = store.list({
    where: "origin_key = ? AND status = 'planned'",
    params: [`missed:${activityId}`],
  });
  if (reminder !== undefined)
    store.update(reminder["id"] as string, reminder["version"] as number, {
      status: "cancelled",
    });
  for (const told of hooks.activityDone) told(activityId);
};

/** The lead's name as the lists say it: the business, else the person. */
const LEAD_NAME =
  "CASE WHEN l.company_name <> '' THEN l.company_name ELSE l.person_name END";

const lateOf = (now: string): string =>
  `(t.status = 'planned' AND t.due_at < '${now}')`;

const activityRecord = (
  world: CrmWorld
): Required<Omit<RecordService, "asks" | "totals" | "undoInsert">> => {
  const { data, local } = world;
  return tableRecord(data, {
    table: CRM_TABLE.activity,
    joins: ACTIVITY_JOINS,
    select:
      () => `t.kind AS kind, t.subject AS subject, t.account_id AS account,
      c.name AS account_name, ${related(RELATED_TYPES.lead)} AS lead, ${LEAD_NAME} AS lead_name,
      t.contact_id AS contact, p.name AS contact_name,
      ${related(RELATED_TYPES.opportunity)} AS opportunity, f.title AS opportunity_name,
      q.number AS quote, ${related(RELATED_TYPES.quote)} AS quote_id,
      t.owner_id AS owner, s.name AS owner_name, t.due_at AS due_at, ${DUE_ON} AS due_on, t.done_at AS done_at,
      NULLIF(t.outcome, '') AS outcome, t.status AS status, ${lateOf(local())} AS is_late`,
    booleans: ["is_late"],
    filters: {
      kind: "t.kind",
      status: "t.status",
      owner: "t.owner_id",
      account: "t.account_id",
      lead: related(RELATED_TYPES.lead),
      opportunity: related(RELATED_TYPES.opportunity),
      due: (value) => rangeClause(DUE_ON, value as never),
      late: (value) =>
        value === true
          ? { sql: lateOf(local()), params: [] }
          : { sql: "", params: [] },
    },
    sorts: { due_at: "coalesce(t.due_at, t.done_at)" },
    // The order the indexes hold; another key would sort the whole agenda for one page.
    name: "t.id",
    search:
      "(t.search || ' ' || coalesce(c.search, '') || ' ' || coalesce(l.search, ''))",
    write: ({ previous, value }) => {
      if (previous !== null && previous["status"] === "done")
        throw crmError(
          "WRONG_STATUS",
          "Yapılmış aktivite değişmez; önce “Yapılmadı” deyin."
        );
      const lead = value("lead") as string | null;
      const opportunity = value("opportunity") as string | null;
      const account = value("account") as string | null;
      const isNote = value("kind") === "note";
      const hasResult = isResultNew(previous, value("outcome"));
      if (
        value("contact") !== null &&
        data.db
          .prepare(
            `SELECT 1 FROM party_contact_person p JOIN party_account a ON a.contact_id = p.contact_id
             WHERE p.id = ? AND a.id = ?`
          )
          .get(value("contact") as string, account) === undefined
      )
        throw crmError(
          "INVALID",
          "Bu yetkili seçilen müşterinin değil.",
          "contact"
        );
      return {
        kind: value("kind"),
        subject: value("subject"),
        account_id: account,
        contact_id: value("contact"),
        ...(opportunity !== null
          ? { related_type: RELATED_TYPES.opportunity, related_id: opportunity }
          : lead !== null
            ? { related_type: RELATED_TYPES.lead, related_id: lead }
            : (previous?.["quote_id"] ?? null) !== null
              ? {}
              : { related_type: null, related_id: null }),
        owner_id: value("owner"),
        due_at: value("due_at"),
        outcome: value("outcome") ?? "",
        // A note is written when it happened; the others are planned until they are done.
        // One whose result is written is done too: it is not asked for a second time.
        ...(isNote || hasResult ? { status: "done", done_at: local() } : {}),
        ...(!hasResult &&
        previous?.["status"] === "missed" &&
        String(value("due_at")) >= local().slice(0, 10)
          ? { status: "planned" }
          : {}),
      };
    },
    saved: (activityId, { previous, value }) => {
      if (
        (previous === null && value("kind") === "note") ||
        isResultNew(previous, value("outcome"))
      )
        finished(world, activityId);
    },
  });
};

/** Beyond a quarter: no rule's next visit is farther. */
const FARTHEST = 120;

/** The rule from a day on; past the last year whose holidays are known the days stand as they fall. */
const ruleFrom = (rule: CalendarRule, from: string): CalendarRule => {
  if (addDays(from, FARTHEST) <= HOLIDAY_COVERAGE.to) return rule;
  const plain = { ...rule };
  delete plain.nonBusinessDay;
  return plain;
};

/** A rule has no end, so there is always a next one. */
const nextVisit = (rule: CalendarRule, from: string): string =>
  (nextOccurrence(ruleFrom(rule, from), from) as { date: string }).date;

type PlanRow = {
  readonly id: string;
  readonly version: number;
  readonly account_id: string;
  readonly account_name: string;
  readonly owner_id: string;
  readonly rule_json: string;
  readonly starts_on: string;
  readonly next_due_on: string;
};

/** Puts the plans' visits of the next days into the agenda; how many were written. */
const generateVisits = (
  { clock, data }: Pick<CrmWorld, "clock" | "data">,
  planId?: string
): number => {
  const today = clock.today();
  const store = createStore(data, CRM_TABLE.visit_plan);
  const plans = data.db
    .prepare(
      `SELECT t.id, t.version, t.account_id, c.name AS account_name, t.owner_id, t.rule_json,
         t.starts_on, t.next_due_on
       FROM crm_visit_plan t JOIN party_account a ON a.id = t.account_id
       JOIN party_contact c ON c.id = a.contact_id
       WHERE t.active = 1 AND t.deleted_at IS NULL ${planId === undefined ? "" : "AND t.id = ?"}`
    )
    .all(...(planId === undefined ? [] : [planId])) as unknown as PlanRow[];
  let written = 0;
  for (const plan of plans) {
    const rule = JSON.parse(plan.rule_json) as CalendarRule;
    const from = plan.starts_on > today ? plan.starts_on : today;
    for (const { date } of occurrencesBetween(
      ruleFrom(rule, from),
      from,
      addDays(today, HORIZON)
    ))
      if (
        writeScanned(data, {
          key: `visit:${plan.id}:${date}`,
          kind: "visit",
          subject: `Düzenli ziyaret: ${plan.account_name}`,
          ownerId: plan.owner_id,
          accountId: plan.account_id,
          planId: plan.id,
          dueAt: `${date}T${MORNING}`,
        }) !== null
      )
        written += 1;
    const next = nextVisit(rule, from);
    if (next !== plan.next_due_on)
      store.update(plan.id, plan.version, { next_due_on: next });
  }
  return written;
};

/** A visit whose day is over without a result is missed, and its owner is told so. */
const markMissed = ({
  clock,
  data,
}: Pick<CrmWorld, "clock" | "data">): number => {
  const today = clock.today();
  const store = createStore(data, CRM_TABLE.activity);
  const visits = data.db
    .prepare(
      `SELECT id, version, subject, account_id, owner_id, substr(due_at, 1, 10) AS day
       FROM crm_activity WHERE kind = 'visit' AND status = 'planned' AND due_at < ?
         AND deleted_at IS NULL`
    )
    .all(today) as unknown as {
    readonly id: string;
    readonly version: number;
    readonly subject: string;
    readonly account_id: string | null;
    readonly owner_id: string | null;
    readonly day: string;
  }[];
  for (const visit of visits) {
    store.update(visit.id, visit.version, { status: "missed" });
    writeScanned(data, {
      key: `missed:${visit.id}`,
      kind: "task",
      subject: `Yapılmayan ziyaret: ${visit.subject}`,
      ownerId: visit.owner_id,
      accountId: visit.account_id,
      dueAt: `${today}T${MORNING}`,
    });
  }
  return visits.length;
};

/** Takes a plan's visits still ahead out of the agenda: the plan changed or went. */
const dropAhead = (
  { clock, data }: Pick<CrmWorld, "clock" | "data">,
  planId: string
): void => {
  const store = createStore(data, CRM_TABLE.activity);
  for (const row of store.list({
    where: "visit_plan_id = ? AND status = 'planned' AND due_at >= ?",
    params: [planId, clock.today()],
  })) {
    // The key goes with the row, so the new plan may write the same day again.
    const { version } = store.update(
      row["id"] as string,
      row["version"] as number,
      { origin_key: null }
    );
    store.remove(row["id"] as string, version as number);
  }
};

const visitPlanRecord = (
  world: CrmWorld
): Required<Omit<RecordService, "asks" | "totals" | "undoInsert">> => {
  const { clock, data } = world;
  return tableRecord(data, {
    table: CRM_TABLE.visit_plan,
    joins: `JOIN party_account a ON a.id = t.account_id JOIN party_contact c ON c.id = a.contact_id
      JOIN employee_staff s ON s.id = t.owner_id`,
    select: `t.account_id AS account, c.name AS account_name, t.owner_id AS owner,
      s.name AS owner_name, t.frequency AS frequency, t.starts_on AS starts_on,
      t.next_due_on AS next_due_on, t.active AS active, c.name AS label`,
    booleans: ["active"],
    filters: { account: "t.account_id", owner: "t.owner_id" },
    sorts: { next_due_on: "t.next_due_on" },
    name: "c.name_sort",
    search: "(c.search || ' ' || s.search)",
    write: ({ previous, value }) => {
      const frequency = value("frequency") as VisitFrequency;
      const startsOn = value("starts_on") as string;
      const rule = visitRule(frequency, startsOn);
      const [twin] = createStore(data, CRM_TABLE.visit_plan).list({
        where: "account_id = ? AND owner_id = ?",
        params: [value("account") as string, value("owner") as string],
      });
      if (twin !== undefined && twin["id"] !== previous?.id)
        throw crmError(
          "CONFLICT",
          "Bu müşteri için bu sorumlunun ziyaret planı var.",
          "account"
        );
      const today = clock.today();
      return {
        account_id: value("account"),
        owner_id: value("owner"),
        frequency,
        starts_on: startsOn,
        rule_json: rule,
        next_due_on: nextVisit(rule, startsOn > today ? startsOn : today),
        active: value("active"),
      };
    },
    saved: (planId) => {
      dropAhead(world, planId);
      generateVisits(world, planId);
    },
    removed: ({ id: planId }) => {
      dropAhead(world, planId);
    },
  });
};

type NextActivity = {
  readonly kind: string;
  readonly subject: string;
  readonly dueAt: string;
};

/** `activities`: the agenda, what was done and the regular visits. */
const activitiesModule = (world: CrmWorld): OperationTable => {
  const { bridge, data, hooks, local, operations } = world;
  const store = createStore(data, CRM_TABLE.activity);
  const record = activityRecord(world);
  const need = (activityId: string): RecordServiceRow => {
    const row = record.get(activityId);
    if (row === null)
      throw crmError("NOT_FOUND", "Aktivite bulunamadı; silinmiş olabilir.");
    return row;
  };
  const complete = (
    activityId: string,
    outcome: string,
    next: NextActivity | null
  ): { readonly next: string | null } => {
    const row = need(activityId);
    if (row["status"] === "done")
      throw crmError("WRONG_STATUS", "Bu aktivite zaten yapıldı.");
    if (outcome === "" && (row["kind"] === "call" || row["kind"] === "visit"))
      throw crmError("INVALID", "Sonucunu yazın.", "outcome");
    store.update(activityId, row.version, {
      status: "done",
      done_at: local(),
      outcome,
    });
    finished(world, activityId);
    if (next === null) return { next: null };
    const stored = store.require(activityId);
    return {
      next: store.insert({
        kind: next.kind,
        subject: next.subject,
        due_at: next.dueAt,
        status: "planned",
        account_id: stored["account_id"],
        contact_id: stored["contact_id"],
        related_type: stored["related_type"],
        related_id: stored["related_id"],
        owner_id: stored["owner_id"],
      })["id"] as string,
    };
  };

  return {
    ...bridge(ACTIVITY, record),
    ...bridge(VISIT_PLAN, visitPlanRecord(world)),
    ...operationTable(operations, "activities", {
      "activities.activity.complete": operation({
        input: z.object({
          id,
          outcome: text.default(""),
          next: z
            .object({
              kind: z.enum(["call", "meeting", "visit", "email", "task"]),
              subject: z.string().trim().min(1, "Konusunu yazın.").max(200),
              dueAt: moment,
            })
            .nullable()
            .default(null),
        }),
        undo: "Aktivite tamamlandı",
        run: ({ id: activityId, next, outcome }) =>
          complete(activityId, outcome, next),
      }),
      "activities.activity.reopen": operation({
        input: z.object({ id }),
        undo: "Aktivite yeniden açıldı",
        run: ({ id: activityId }) => {
          const row = need(activityId);
          if (row["status"] === "planned" || row["kind"] === "note")
            throw crmError("WRONG_STATUS", "Bu aktivite zaten açık.");
          store.update(activityId, row.version, {
            status: "planned",
            done_at: null,
          });
          for (const told of hooks.activityReopened) told(activityId);
          return {};
        },
      }),
      "activities.activity.cancel": operation({
        input: z.object({ id }),
        undo: "Aktivite iptal edildi",
        run: ({ id: activityId }) => {
          const row = need(activityId);
          if (row["status"] === "done")
            throw crmError("WRONG_STATUS", "Yapılmış aktivite iptal edilmez.");
          store.update(activityId, row.version, { status: "cancelled" });
          return {};
        },
      }),
      "activities.activity.move": operation({
        input: z.object({ id, dueAt: moment }),
        undo: "Aktivitenin zamanı değişti",
        run: ({ dueAt, id: activityId }) => {
          const row = need(activityId);
          if (row["status"] === "done")
            throw crmError("WRONG_STATUS", "Yapılmış aktivite taşınmaz.");
          store.update(activityId, row.version, {
            due_at: dueAt,
            status: "planned",
          });
          return {};
        },
      }),
      "activities.agenda": operation({
        input: z.object({
          from: day,
          to: day,
          owner: id.nullish(),
          late: z.boolean().default(false),
        }),
        run: ({ from, late, owner, to }) => {
          const where = allOf([
            { sql: "t.deleted_at IS NULL", params: [] },
            late
              ? {
                  sql: "((t.due_at >= ? AND t.due_at < ?) OR (t.status = 'planned' AND t.due_at < ?))",
                  params: [from, addDays(to, 1), from],
                }
              : {
                  sql: "t.due_at >= ? AND t.due_at < ?",
                  params: [from, addDays(to, 1)],
                },
            { sql: "t.status <> 'cancelled'", params: [] },
            inClause("t.owner_id", owner ? [owner] : []),
          ]);
          return data.db
            .prepare(
              `SELECT t.id, t.kind, t.subject, t.status, t.due_at, t.owner_id AS owner,
                 s.name AS owner_name, t.account_id AS account, c.name AS account_name,
                 ${LEAD_NAME} AS lead_name, coalesce(NULLIF(c.phone_e164, ''), NULLIF(l.phone_e164, '')) AS phone,
                 ${lateOf(local())} AS is_late
               FROM crm_activity t ${ACTIVITY_JOINS} WHERE ${where.sql}
               ORDER BY t.due_at, t.id`
            )
            .all(...where.params)
            .map((found) => {
              const row = found as Readonly<Record<string, unknown>>;
              return { ...row, is_late: row["is_late"] === 1 };
            });
        },
      }),
    }),
  };
};

export { activitiesModule, generateVisits, LEAD_NAME, markMissed };
