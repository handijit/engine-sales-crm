import { newId } from "@handijitcom/data";
import type { TableDefinition } from "@handijitcom/data";
import type { SqlConnection } from "@handijitcom/data/sqlite";
import { zonedTimeToInstant } from "@handijitcom/date";
import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  CONTACT_ROLES,
  FOLLOWUP_REASONS,
  FOLLOWUP_STATUSES,
  LEAD_STATUSES,
  STAGE_STATES,
  RELATED_TYPES,
  TALKED_SQL,
  VISIT_FREQUENCIES,
} from "@handijitcom/engine-sales-crm";
import {
  column,
  defineSchema,
  defineTables,
} from "@handijitcom/engine-kit/sqlite";
import type { SchemaTable } from "@handijitcom/engine-kit/sqlite";

/** The engine's catalog short name and its tables' prefix (engine document section 1). */
const ENGINE = Object.freeze({ name: "crm", prefix: "crm_" });

const {
  anyId,
  choice,
  day,
  flag,
  instant,
  key,
  list,
  optionalDay,
  optionalId,
  optionalInstant,
  optionalRef,
  optionalScaled,
  optionalText,
  optionalWallTime,
  ref,
  required,
  scaled,
  sortText,
  text,
  whole,
} = column;

const valuesOf = <Value extends string>(
  options: readonly { readonly value: Value }[]
): readonly Value[] => options.map(({ value }) => value);

/** Section 3.1's tables in its order, by the module that writes them. */
const TABLES = {
  // party: what domain-party's cards do not keep
  account_profile: {
    columns: { account_id: ref("party_account"), sector: text },
    unique: [["account_id"]],
  },
  person_profile: {
    columns: {
      person_id: ref("party_contact_person"),
      role: choice(valuesOf(CONTACT_ROLES)),
    },
    unique: [["person_id"]],
  },
  // leads
  lead_source: {
    columns: {
      name: required,
      name_key: key("name"),
      name_sort: sortText,
      sort_order: whole("$ >= 0", 0),
      active: flag(true),
    },
    search: ["name"],
    unique: [["name_key"]],
  },
  lead: {
    columns: {
      code: required,
      code_key: key("code"),
      company_name: text,
      person_name: text,
      name_sort: sortText,
      phone_e164: text,
      email: text,
      source_id: ref("crm_lead_source"),
      interest: text,
      owner_id: optionalRef("employee_staff"),
      received_at: instant,
      first_contact_due_at: optionalInstant,
      first_contact_at: optionalInstant,
      status: choice(valuesOf(LEAD_STATUSES), "new"),
      disqualify_reason: text,
      account_id: optionalRef("party_account"),
      opportunity_id: optionalRef("opportunity_opportunity"),
    },
    search: ["code", "company_name", "person_name", "phone_e164", "email"],
    unique: [["code_key"]],
    index: [
      ["status", "received_at"],
      ["phone_e164"],
      ["email"],
      ["owner_id"],
      ["account_id"],
      ["opportunity_id"],
    ],
    checks: [
      "company_name <> '' OR person_name <> ''",
      "status <> 'disqualified' OR disqualify_reason <> ''",
    ],
  },
  assignment_rule: {
    columns: {
      name: required,
      name_sort: sortText,
      // None: every source.
      source_id: optionalRef("crm_lead_source"),
      staff_ids_json: list,
      last_index: whole("$ >= -1", -1),
      sort_order: whole("$ >= 0", 0),
      active: flag(true),
    },
    search: ["name"],
  },
  // activities
  visit_plan: {
    columns: {
      account_id: ref("party_account"),
      owner_id: ref("employee_staff"),
      frequency: choice(valuesOf(VISIT_FREQUENCIES)),
      starts_on: day,
      rule_json: { sql: "TEXT NOT NULL", spec: { type: "json" } },
      next_due_on: day,
      active: flag(true),
    },
    unique: [["account_id", "owner_id"]],
    index: [["next_due_on"]],
  },
  activity: {
    columns: {
      kind: choice(valuesOf(ACTIVITY_KINDS)),
      subject: required,
      account_id: optionalRef("party_account"),
      contact_id: optionalRef("party_contact_person"),
      related_type: optionalText,
      related_id: optionalId,
      // None only on the task a scan opens for a lead that has no owner.
      owner_id: optionalRef("employee_staff"),
      // Local times: what the user wrote is what the calendar shows.
      due_at: optionalWallTime,
      done_at: optionalWallTime,
      outcome: text,
      visit_plan_id: optionalRef("crm_visit_plan"),
      // The scan's own name for the row, so the same day's scan never writes it twice.
      origin_key: optionalText,
      status: choice(valuesOf(ACTIVITY_STATUSES), "planned"),
    },
    search: ["subject", "outcome"],
    index: [
      ["owner_id", "status", "due_at"],
      ["account_id"],
      ["related_type", "related_id"],
      ["status", "due_at"],
    ],
    checks: [
      "status <> 'done' OR done_at IS NOT NULL",
      "kind = 'note' OR due_at IS NOT NULL OR done_at IS NOT NULL",
    ],
    raw: [
      "CREATE UNIQUE INDEX $_origin_idx ON $ (origin_key) WHERE origin_key IS NOT NULL",
      // The agenda's order both ways, the report's day and a customer's last talk, each read by itself.
      "CREATE INDEX $_moment_idx ON $ (coalesce(due_at, done_at), id)",
      "CREATE INDEX $_latest_idx ON $ (coalesce(due_at, done_at) DESC, id)",
      "CREATE INDEX $_day_idx ON $ (substr(coalesce(done_at, due_at), 1, 10))",
      `CREATE INDEX $_talk_idx ON $ (account_id, done_at) WHERE ${TALKED_SQL}`,
    ],
  },
  // sales
  stage: {
    columns: {
      stage_key: required,
      name: required,
      name_key: key("name"),
      name_sort: sortText,
      probability: scaled("pct2", "$ BETWEEN 0 AND 10000"),
      state: choice(valuesOf(STAGE_STATES), "open"),
      needs_quote: flag(),
      sort_order: whole("$ >= 0", 0),
    },
    search: ["name"],
    unique: [["stage_key"], ["name_key"]],
  },
  competitor: {
    columns: {
      name: required,
      name_key: key("name"),
      name_sort: sortText,
      note: text,
    },
    search: ["name"],
    unique: [["name_key"]],
  },
  opportunity_detail: {
    columns: {
      opportunity_id: ref("opportunity_opportunity"),
      product_group_id: optionalRef("product_group"),
      competitor_id: optionalRef("crm_competitor"),
      recontact_on: optionalDay,
    },
    unique: [["opportunity_id"]],
    index: [["recontact_on"], ["competitor_id"], ["product_group_id"]],
  },
  // quotes
  discount_reason: {
    columns: {
      document_id: anyId,
      max_discount_pct: scaled("pct2"),
      limit_pct: scaled("pct2"),
      reason: {
        sql: "TEXT NOT NULL CHECK (length($) >= 3)",
        spec: { type: "text" },
      },
    },
    unique: [["document_id"]],
  },
  // followups
  contract_term: {
    columns: {
      account_id: ref("party_account"),
      title: required,
      starts_on: day,
      ends_on: day,
      amount: optionalScaled("kurus"),
      notice_days: whole("$ BETWEEN 0 AND 3650", 60),
    },
    search: ["title"],
    index: [["ends_on"], ["account_id"]],
    checks: ["ends_on >= starts_on"],
  },
  followup: {
    columns: {
      account_id: ref("party_account"),
      reason: choice(valuesOf(FOLLOWUP_REASONS)),
      source_type: optionalText,
      source_id: optionalId,
      due_on: day,
      activity_id: optionalRef("crm_activity"),
      status: choice(valuesOf(FOLLOWUP_STATUSES), "open"),
      closed_on: optionalDay,
    },
    unique: [["account_id", "reason", "due_on", "IFNULL(source_id, '')"]],
    index: [["status", "due_on"]],
  },
} satisfies Record<string, SchemaTable>;

const SCHEMA = defineSchema(ENGINE.prefix, TABLES);

/** The tables a later step makes. */
const KEPT = defineTables(ENGINE.prefix, {
  /**
   * Every time an opportunity was won or lost, as it was that day, and the day it was opened again:
   * what the reports of won and lost and the goals count (`CLOSING_MOVES_SQL`). A row is written
   * once; only the day it was opened again is added.
   */
  closing: {
    columns: {
      opportunity_id: ref("opportunity_opportunity"),
      state: choice(["done", "cancelled"]),
      closed_on: day,
      reopened_on: optionalDay,
      title: required,
      account_id: optionalRef("party_account"),
      owner_id: optionalRef("employee_staff"),
      product_group_id: optionalRef("product_group"),
      lost_reason_id: optionalRef("opportunity_lost_reason"),
      competitor_id: optionalRef("crm_competitor"),
      /** Won: the amount it was won for. Lost: the amount that was expected. */
      amount: scaled("kurus"),
    },
    index: [
      ["opportunity_id"],
      ["closed_on"],
      ["reopened_on"],
      ["account_id"],
      ["competitor_id"],
    ],
    checks: ["reopened_on IS NULL OR reopened_on >= closed_on"],
  },
  /** Whose a quote was as it was sent; the opportunity given to another later leaves it alone. */
  quote_sent: {
    columns: {
      document_id: ref("commercialdocument_document"),
      title: required,
      owner_id: optionalRef("employee_staff"),
      product_group_id: optionalRef("product_group"),
    },
    index: [["document_id"]],
  },
});

/** What an opportunity closed now is kept as; `o` is it, over `CLOSED_FROM_SQL`. */
const CLOSED_SQL = `o.id AS opportunity_id, f.state AS state, f.actual_date AS closed_on,
  f.title AS title, f.party_id AS account_id, f.owner_user_id AS owner_id,
  d.product_group_id AS product_group_id, o.lost_reason_id AS lost_reason_id,
  d.competitor_id AS competitor_id,
  coalesce(CASE f.state WHEN 'done' THEN o.won_amount ELSE o.expected_amount END, 0) AS amount`;
const CLOSED_FROM_SQL = `opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
  LEFT JOIN crm_opportunity_detail d ON d.opportunity_id = o.id AND d.deleted_at IS NULL
  WHERE o.deleted_at IS NULL AND f.deleted_at IS NULL AND f.state IN ('done', 'cancelled')`;

/** Whose a quote is while it is sent; `t` is it, over `SENT_FROM_SQL`. */
const SENT_SQL = `t.id AS document_id, f.title AS title, f.owner_user_id AS owner_id,
  d.product_group_id AS product_group_id`;
const SENT_FROM_SQL = `commercialdocument_document t
  JOIN opportunity_opportunity o ON o.id = t.origin_id JOIN casefile_file f ON f.id = o.file_id
  LEFT JOIN crm_opportunity_detail d ON d.opportunity_id = o.id AND d.deleted_at IS NULL
  WHERE t.type = 'quote' AND t.origin_type = '${RELATED_TYPES.opportunity}'
    AND t.finalized_at IS NOT NULL AND t.deleted_at IS NULL`;

/** Writes the rows a file made before a table was kept is known by; the sample's go with the sample. */
const noteRows = (
  db: SqlConnection,
  table: string,
  rows: readonly Readonly<Record<string, string | number | null>>[],
  of: { readonly column: string; readonly table: string }
): void => {
  const at = new Date().toISOString();
  const mark = db.prepare(
    `INSERT INTO data_sample (table_name, row_id, created_at)
     SELECT ?, ?, created_at FROM data_sample WHERE table_name = ? AND row_id = ?`
  );
  for (const row of rows) {
    const id = newId();
    const entries = Object.entries({
      ...row,
      id,
      created_at: at,
      updated_at: at,
    });
    db.prepare(
      `INSERT INTO ${table} (${entries.map(([name]) => name).join(", ")})
       VALUES (${entries.map(() => "?").join(", ")})`
    ).run(...entries.map(([, value]) => value));
    mark.run(table, id, of.table, row[of.column] as string);
  }
};

/**
 * Makes the tables kept for the past and notes what a file made before them still knows: the
 * opportunities closed now, on the day they carry, and whose each sent quote is today. One opened
 * again since left no day behind, so none is written for it.
 */
const keepPast = (db: SqlConnection): void => {
  db.exec(KEPT.sql);
  const read = (sql: string): Record<string, string | number | null>[] =>
    db.prepare(sql).all() as Record<string, string | number | null>[];
  noteRows(
    db,
    "crm_closing",
    read(
      `SELECT ${CLOSED_SQL} FROM ${CLOSED_FROM_SQL} AND f.actual_date IS NOT NULL`
    ),
    { column: "opportunity_id", table: "opportunity_opportunity" }
  );
  noteRows(
    db,
    "crm_quote_sent",
    read(`SELECT ${SENT_SQL} FROM ${SENT_FROM_SQL}`),
    { column: "document_id", table: "commercialdocument_document" }
  );
};

/**
 * Tells each opportunity of a file made before its contacts were kept which done activities they
 * were, so that one opened again gives the last contact its earlier day there too. The last contact
 * itself stays as it is; the activity of its minute is the one that wrote it.
 */
const noteContacts = (db: SqlConnection): void => {
  const contacts = db
    .prepare(
      `SELECT v.id AS source, v.related_id AS opportunity, v.done_at AS done_at,
         o.last_contact_at AS last
       FROM crm_activity v JOIN opportunity_opportunity o ON o.id = v.related_id
       WHERE v.related_type = '${RELATED_TYPES.opportunity}' AND v.kind <> 'note'
         AND v.status = 'done' AND v.deleted_at IS NULL AND o.last_contact_at IS NOT NULL
       ORDER BY v.done_at, v.id`
    )
    .all() as {
    source: string;
    opportunity: string;
    done_at: string;
    last: string;
  }[];
  const logs = new Map<string, { at: string; source: string }[]>();
  // In the order of their minutes: many of a large file share one.
  let minute = "";
  let at = "";
  for (const { done_at: doneAt, last, opportunity, source } of contacts) {
    if (doneAt !== minute) {
      minute = doneAt;
      at = new Date(
        zonedTimeToInstant(doneAt.slice(0, 10), doneAt.slice(11, 16))
      ).toISOString();
    }
    const log = logs.get(opportunity) ?? [];
    log.push({ at: at.slice(0, 16) === last.slice(0, 16) ? last : at, source });
    logs.set(opportunity, log);
  }
  const write = db.prepare(
    "UPDATE opportunity_opportunity SET contact_log = ? WHERE id = ?"
  );
  for (const [opportunity, log] of logs)
    write.run(JSON.stringify(log), opportunity);
};

/**
 * The engine's tables (engine document section 3.1) as one migration step. Until the engine is
 * published this step may change; once a program has shipped, every change is a new step.
 */
const CRM_SCHEMA_V1_SQL = SCHEMA.sql;

/** The declarations of the tables, for the undo stack, the sample and the backup. */
const CRM_TABLES: readonly TableDefinition[] = Object.freeze([
  ...SCHEMA.tables,
  ...KEPT.tables,
]);

/** The tables by their short name. */
const CRM_TABLE = Object.freeze({ ...SCHEMA.table, ...KEPT.table });

const SETTING_TABLE = SCHEMA.table.setting;

export {
  CLOSED_FROM_SQL,
  CLOSED_SQL,
  CRM_SCHEMA_V1_SQL,
  CRM_TABLE,
  CRM_TABLES,
  ENGINE,
  keepPast,
  noteContacts,
  SENT_FROM_SQL,
  SENT_SQL,
  SETTING_TABLE,
};
