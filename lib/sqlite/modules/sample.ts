import { moduleTables, sampleOps } from "@handijitcom/engine-kit/sqlite";
import type {
  EngineModule,
  OperationTable,
  SamplePart,
  SampleScript,
} from "@handijitcom/engine-kit/sqlite";

import { CRM_MIGRATION_CHAIN } from "../chain";
import type { CrmWorld } from "../world";

/** What a record of this engine is whole with: a customer with their sector, a deal with its rival. */
const PARTS: readonly SamplePart[] = [
  // A customer names who is responsible by their card.
  ["employee_staff", "contact_id"],
  ["crm_account_profile", "account_id"],
  ["crm_person_profile", "person_id"],
  ["crm_opportunity_detail", "opportunity_id"],
  ["crm_closing", "opportunity_id"],
  ["crm_discount_reason", "document_id"],
  ["crm_quote_sent", "document_id"],
];

/** The rows the scans write by themselves: what they are about, by its column. */
const SCANNED = [
  ["crm_followup", "t.account_id", "party_account", "t.status = 'open'"],
  [
    "crm_activity",
    "t.account_id",
    "party_account",
    "t.origin_key IS NOT NULL AND t.status IN ('planned','missed')",
  ],
  [
    "crm_activity",
    "t.related_id",
    "crm_lead",
    "t.origin_key IS NOT NULL AND t.status IN ('planned','missed')",
  ],
] as const;

/** `sample`: the sector's sample through the engine's own operations, removed row by row. */
const sampleModule = (
  { clock, data, operations, ops, undo }: CrmWorld,
  {
    modules,
    parts,
    script,
    startDay,
  }: {
    readonly script: SampleScript;
    /** Writes what a new day brings: the visits, the reminders, whom to call. */
    readonly startDay: () => void;
    /** The sector's tables, and which of them are parts of another record. */
    readonly modules: readonly EngineModule[];
    readonly parts: readonly SamplePart[];
  }
): OperationTable =>
  sampleOps(operations, {
    data,
    // Today's reminders are written with it, not by the coming night.
    script: (call, context) => {
      script(call, context);
      startDay();
    },
    ops,
    registry: moduleTables([...CRM_MIGRATION_CHAIN, ...modules]),
    clock,
    undo,
    // The nights since wrote reminders about the sample too; what somebody did is theirs.
    alsoCleared: () => {
      const found: Record<string, string[]> = {};
      for (const [table, column, about, where] of SCANNED)
        found[table] = [
          ...(found[table] ?? []),
          ...(
            data.db
              .prepare(
                `SELECT t.id AS id FROM ${table} t JOIN data_sample s
                   ON s.table_name = '${about}' AND s.row_id = ${column} WHERE ${where}`
              )
              .all() as { id: string }[]
          ).map(({ id }) => id),
        ];
      return found;
    },
    keep: { parts: [...PARTS, ...parts] },
  });

export { sampleModule };
