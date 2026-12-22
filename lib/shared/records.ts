import type { RecordDefinition } from "@handijitcom/engine-kit";

import { ACTIVITY, VISIT_PLAN } from "./records/activities";
import { PRODUCT, PRODUCT_GROUP } from "./records/catalog";
import { CONTRACT_TERM, FOLLOWUP } from "./records/followups";
import { GOAL } from "./records/goals";
import { ASSIGNMENT_RULE, LEAD, LEAD_SOURCE } from "./records/leads";
import { ACCOUNT, CONTACT_PERSON, TAG } from "./records/party";
import { NUMBER_SERIES, QUOTE } from "./records/quotes";
import { COMPETITOR, LOST_REASON, OPPORTUNITY, STAGE } from "./records/sales";
import { EMPLOYEE } from "./records/staff";

/** The records engine-kit keeps itself (their tables come from the definition). */
const RECORDS: readonly RecordDefinition[] = Object.freeze([]);

/** The records a domain package or the engine's own service keeps (`serviceRecordOps`). */
const SERVICE_RECORDS: readonly RecordDefinition[] = Object.freeze([
  EMPLOYEE,
  TAG,
  ACCOUNT,
  CONTACT_PERSON,
  PRODUCT_GROUP,
  PRODUCT,
  LEAD_SOURCE,
  ASSIGNMENT_RULE,
  LEAD,
  STAGE,
  LOST_REASON,
  COMPETITOR,
  OPPORTUNITY,
  NUMBER_SERIES,
  QUOTE,
  VISIT_PLAN,
  ACTIVITY,
  CONTRACT_TERM,
  FOLLOWUP,
  GOAL,
] as unknown as readonly RecordDefinition[]);

/** Every record, in the order the export and the import list them. */
const ALL_RECORDS: readonly RecordDefinition[] = Object.freeze([
  ...RECORDS,
  ...SERVICE_RECORDS,
]);

/** Whether a record goes into the Excel export; one that declares no columns stays out. */
const isExported = (record: Pick<RecordDefinition, "export">): boolean =>
  typeof record.export === "object";

/** Whether a spreadsheet can bring the record in. */
const isImported = (record: Pick<RecordDefinition, "import">): boolean =>
  typeof record.import === "object";

export { ALL_RECORDS, isExported, isImported, RECORDS, SERVICE_RECORDS };
