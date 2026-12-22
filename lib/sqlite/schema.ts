import type { TableDefinition } from "@handijitcom/data";
import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  CONTACT_ROLES,
  FOLLOWUP_REASONS,
  FOLLOWUP_STATUSES,
  LEAD_STATUSES,
  STAGE_STATES,
  TALKED_SQL,
  VISIT_FREQUENCIES,
} from "@handijitcom/engine-sales-crm";
import { column, defineSchema } from "@handijitcom/engine-kit/sqlite";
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

/**
 * The engine's tables (engine document section 3.1) as one migration step. Until the engine is
 * published this step may change; once a program has shipped, every change is a new step.
 */
const CRM_SCHEMA_V1_SQL = SCHEMA.sql;

/** The declarations of the tables, for the undo stack, the sample and the backup. */
const CRM_TABLES: readonly TableDefinition[] = SCHEMA.tables;

/** The tables by their short name. */
const CRM_TABLE = SCHEMA.table;

const SETTING_TABLE = SCHEMA.table.setting;

export { CRM_SCHEMA_V1_SQL, CRM_TABLE, CRM_TABLES, ENGINE, SETTING_TABLE };
