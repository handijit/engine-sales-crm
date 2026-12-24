import type { DataContext } from "@handijitcom/data/sqlite";
import { createStore } from "@handijitcom/data/sqlite";

import { CRM_TABLE } from "./schema";

/** What a night's scan writes into the agenda. */
type ScannedActivity = {
  /** The scan's name for the row: the same scan never writes it twice, a removed one either. */
  readonly key: string;
  readonly kind: "task" | "visit";
  readonly subject: string;
  readonly ownerId: string | null;
  readonly accountId?: string | null;
  readonly related?: { readonly type: string; readonly id: string } | null;
  readonly planId?: string;
  /** Local, `YYYY-MM-DDTHH:MM`. */
  readonly dueAt: string;
};

/** The hour a day's work is due at when nobody wrote one. */
const MORNING = "09:00";

/** Writes a scan's row; its id, or null when it is already there. */
const writeScanned = (
  data: DataContext,
  {
    accountId,
    dueAt,
    key,
    kind,
    ownerId,
    planId,
    related,
    subject,
  }: ScannedActivity
): string | null => {
  if (
    data.db
      .prepare("SELECT 1 FROM crm_activity WHERE origin_key = ?")
      .get(key) !== undefined
  )
    return null;
  return createStore(data, CRM_TABLE.activity).insert({
    kind,
    subject: subject.slice(0, 200),
    owner_id: ownerId,
    account_id: accountId ?? null,
    related_type: related?.type ?? null,
    related_id: related?.id ?? null,
    visit_plan_id: planId ?? null,
    origin_key: key,
    due_at: dueAt,
    status: "planned",
  })["id"] as string;
};

/** The journal's reason on what taking a merge back wrote. */
const MERGE_TAKEN_BACK = "Birleştirme geri alındı";

/** Told once, when it happened: no later scan finds it again. By its key, where its customer is read. */
const TOLD_ONCE = [
  {
    prefix: "missed:",
    account:
      "SELECT account_id AS id FROM crm_activity WHERE id = ?1 AND status = 'missed' AND deleted_at IS NULL",
    about: "origin_key",
  },
  {
    prefix: "reopened:",
    account: `SELECT f.party_id AS id FROM opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
      WHERE o.id = ?1 AND o.deleted_at IS NULL`,
    about: "related_id",
  },
] as const;

type TakenBack = {
  readonly id: string;
  readonly version: number;
  readonly origin_key: string;
  readonly kind: ScannedActivity["kind"];
  readonly subject: string;
  readonly owner_id: string | null;
  readonly related_type: string | null;
  readonly related_id: string | null;
  readonly due_at: string;
};

/**
 * After a merge was taken back: the scans' tasks that went with it leave their keys, so `rescan`
 * writes them for the customer each is about; what is told only once is written here.
 */
const retellTakenBack = (data: DataContext, rescan: () => void): void => {
  const gone = (
    data.db
      .prepare(
        `SELECT id, version, origin_key, kind, subject, owner_id, related_type, related_id, due_at
         FROM crm_activity WHERE origin_key IS NOT NULL AND deleted_at IS NOT NULL`
      )
      .all() as unknown as TakenBack[]
  ).filter(
    ({ id }) =>
      data.journal.read({ table: "crm_activity", rowId: id }).at(-1)?.reason ===
      MERGE_TAKEN_BACK
  );
  for (const { id, origin_key, version } of gone) {
    data.db
      .prepare(
        "UPDATE crm_activity SET origin_key = NULL, version = version + 1 WHERE id = ?"
      )
      .run(id);
    data.journal.append({
      table: "crm_activity",
      rowId: id,
      op: "update",
      version: version + 1,
      changes: { origin_key: [origin_key, null] },
      reason: null,
    });
  }
  rescan();
  for (const row of gone)
    for (const { about, account, prefix } of TOLD_ONCE) {
      if (!row.origin_key.startsWith(prefix)) continue;
      const source =
        about === "origin_key"
          ? row.origin_key.slice(prefix.length)
          : row.related_id;
      const customer = data.db.prepare(account).get(source) as
        { id: string | null } | undefined;
      if (customer === undefined) continue;
      writeScanned(data, {
        key: row.origin_key,
        kind: row.kind,
        subject: row.subject,
        ownerId: row.owner_id,
        accountId: customer.id,
        related:
          row.related_type === null || row.related_id === null
            ? null
            : { type: row.related_type, id: row.related_id },
        dueAt: row.due_at,
      });
    }
};

export type { ScannedActivity };
export { MERGE_TAKEN_BACK, MORNING, retellTakenBack, writeScanned };
