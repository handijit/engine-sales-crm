import { uniqueKey } from "@handijitcom/data";
import type { DataContext } from "@handijitcom/data/sqlite";
import { sortKeyTr } from "@handijitcom/tr";
import { crmError } from "@handijitcom/engine-sales-crm";

/** The columns of a list's name: as written, by its order, and folded for "the same name". */
const nameColumns = (
  name: string
): {
  readonly name: string;
  readonly name_key: string;
  readonly name_sort: string;
} => ({ name, name_key: uniqueKey(name), name_sort: sortKeyTr(name) });

/** The same, refused when another live row of the list has the name. */
const freeName = (
  { db }: Pick<DataContext, "db">,
  table: string,
  name: string,
  rowId: string | undefined
): ReturnType<typeof nameColumns> => {
  const columns = nameColumns(name);
  if (
    db
      .prepare(
        `SELECT 1 FROM ${table} WHERE name_key = ? AND id <> ? AND deleted_at IS NULL`
      )
      .get(columns.name_key, rowId ?? "") !== undefined
  )
    throw crmError(
      "CONFLICT",
      "Bu ad listede var; başka bir ad yazın.",
      "name"
    );
  return columns;
};

export { freeName, nameColumns };
