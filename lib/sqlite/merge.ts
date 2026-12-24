import type { DataContext } from "@handijitcom/data/sqlite";
import type { TableDefinition } from "@handijitcom/data";

/** A package's face that moves what it keeps about a merged card (ORTAK section 17). */
type SubjectMover = {
  readonly moveSubject: (type: string, from: string, to: string) => unknown;
};

/** A ledger package's face that moves an account's entries to the account that stays. */
type AccountMover = {
  readonly movePartyAccount: (from: never, to: never) => unknown;
};

/** What a merge of two cards moves. */
type CardMovers = {
  /** Every package with a `moveSubject`, the follow-ups among them. */
  readonly subjects: readonly SubjectMover[];
  /** The packages that keep money by account. */
  readonly accounts: readonly AccountMover[];
};

/** Moves every package's rows of one card's record (`party.contact`, `party.account`, the engine's own). */
type CardMove = (type: string, from: string, to: string) => void;

/**
 * The one place a merge calls the packages from. The movers are read on every call: the party
 * store is made first and the packages over it. A package whose tables are in the chain and whose
 * face is missing here fails the merge test (`auditPartyMerge`).
 */
const createCardMove =
  (movers: () => CardMovers): CardMove =>
  (type, from, to) => {
    const { subjects, accounts } = movers();
    if (type === "party.account")
      for (const mover of accounts)
        mover.movePartyAccount(from as never, to as never);
    for (const mover of subjects) mover.moveSubject(type, from, to);
  };

/** A column naming another table's records. */
type Reference = { readonly table: string; readonly column: string };

/** The columns of these tables that name `target`'s records, by their foreign keys. */
const referencesTo = (
  tables: readonly TableDefinition[],
  target: string
): readonly Reference[] =>
  tables.flatMap((table) =>
    Object.entries(table.columns).flatMap(([column, { references }]) =>
      references === target ? [{ table: table.name, column }] : []
    )
  );

/** The engine's own mover: its rows name the record that stays, each in the journal. */
const moveReferences = (
  data: DataContext,
  references: readonly Reference[],
  from: string,
  to: string
): void => {
  for (const { table, column } of references) {
    const rows = data.db
      .prepare(`SELECT id FROM ${table} WHERE ${column} = ?`)
      .all(from) as { id: string }[];
    for (const { id } of rows) {
      data.db
        .prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`)
        .run(to, id);
      data.journal.append({
        table,
        rowId: id,
        op: "update",
        version: null,
        changes: { [column]: [from, to] },
        reason: null,
      });
    }
  }
};

/** The rows a customer has one of, by what makes them the same one. */
const ONE_PER_ACCOUNT = [
  { table: "crm_account_profile", same: "1" },
  { table: "crm_visit_plan", same: "k.owner_id = t.owner_id" },
  {
    table: "crm_followup",
    same: "k.reason = t.reason AND k.due_on = t.due_on AND k.source_id IS t.source_id",
  },
] as const;

/** Takes out the rows of the customer that goes which the one that stays has already. */
const dropDoubles = (data: DataContext, from: string, to: string): void => {
  for (const { same, table } of ONE_PER_ACCOUNT) {
    const rows = data.db
      .prepare(
        `SELECT t.id AS id, t.version AS version FROM ${table} t WHERE t.account_id = ? AND t.deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM ${table} k WHERE k.account_id = ?
             AND k.deleted_at IS NULL AND ${same})`
      )
      .all(from, to) as { id: string; version: number }[];
    for (const { id, version } of rows) {
      const at = data.now();
      data.db
        .prepare(
          `UPDATE ${table} SET deleted_at = ?1, updated_at = ?1, version = version + 1 WHERE id = ?2`
        )
        .run(at, id);
      data.journal.append({
        table,
        rowId: id,
        op: "delete",
        version: version + 1,
        changes: { deleted_at: [null, at] },
        reason: null,
      });
    }
  }
};

export type { CardMove, CardMovers };
export { createCardMove, dropDoubles, moveReferences, referencesTo };
