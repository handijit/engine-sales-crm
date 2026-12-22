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

export type { ScannedActivity };
export { MORNING, writeScanned };
