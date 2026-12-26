import { searchText } from "@handijitcom/data";
import {
  ACCOUNT,
  CONTACT_PERSON,
  LEAD,
  OPPORTUNITY,
  PRODUCT,
  QUOTE,
  RELATED_TYPES,
} from "@handijitcom/engine-sales-crm";
import type {
  RecordDefinition,
  RecordServiceRow,
} from "@handijitcom/engine-kit";
import { searchClause } from "@handijitcom/engine-kit/sqlite";
import type { SearchSource } from "@handijitcom/engine-kit/sqlite";
import { formatPhoneInput } from "@handijitcom/tr";

import type { CrmWorld } from "./world";

type Finder = (
  world: CrmWorld,
  text: string,
  limit: number
) => readonly RecordServiceRow[];
type Found = readonly [
  definition: RecordDefinition,
  subtitle: (row: RecordServiceRow) => readonly unknown[],
  find: Finder,
];

/** The first rows of the record's own list. */
const listed =
  (definition: RecordDefinition): Finder =>
  (world, text, limit) =>
    world.record(definition.id).list({
      search: text,
      filters: {},
      sort: definition.list.defaultSort,
      offset: 0,
      limit,
    }).rows;

/** Reads only the rows whose ids a slim query found: the list of a large record counts it all. */
const byIds =
  (
    record: string,
    query: (text: string, world: CrmWorld) => ReturnType<typeof searchClause>
  ): Finder =>
  (world, text, limit) => {
    const { params, sql } = query(text, world);
    return (
      world.data.db
        .prepare(`${sql} LIMIT ?`)
        .all(...params, limit) as unknown as { readonly id: string }[]
    ).map(({ id }) => world.record(record).get(id) as RecordServiceRow);
  };

const accountsByText = byIds(ACCOUNT.id, (text) => {
  const name = searchClause("c.search", text);
  const sector = searchClause("crm_search(sector)", text);
  return {
    sql: `SELECT a.id AS id FROM party_contact c
      CROSS JOIN party_account a
      WHERE a.contact_id = c.id AND a.deleted_at IS NULL AND c.deleted_at IS NULL
        AND ((${name.sql}) OR a.id IN (SELECT account_id FROM crm_account_profile
          WHERE sector <> '' AND deleted_at IS NULL AND ${sector.sql}))
      ORDER BY c.name_sort, a.id`,
    params: [...name.params, ...sector.params],
  };
});

/** A word starts one of the text's. */
const STARTS = "LIKE '% ' || ? || '%'";
type Customers = { readonly key: string; readonly ids: readonly string[] };
const lastCustomers = new WeakMap<CrmWorld, Customers>();

/**
 * For each word the customers whose name has it, as a JSON list: the opportunities and the quotes of
 * one search ask for the same ones, and a large file's names are read once for both. The file's count
 * of changes says whether what was read still stands.
 */
const customersOf = (
  world: CrmWorld,
  words: readonly string[]
): readonly string[] => {
  const { db } = world.data;
  const { n } = db.prepare("SELECT total_changes() AS n").get() as {
    n: number;
  };
  const key = `${String(n)} ${words.join(" ")}`;
  const last = lastCustomers.get(world);
  if (last?.key === key) return last.ids;
  const read = db.prepare(
    `SELECT json_group_array(a.id) AS ids FROM party_account a WHERE a.contact_id IN (
      SELECT c.id FROM party_contact c WHERE (' ' || c.search) ${STARTS})`
  );
  const ids = words.map((word) => (read.get(word) as { ids: string }).ids);
  lastCustomers.set(world, { key, ids });
  return ids;
};

const opportunitiesByText = byIds(OPPORTUNITY.id, (text, world) => {
  const words = searchText(text).split(" ");
  const customers = customersOf(world, words);
  return {
    sql: `SELECT t.id AS id FROM casefile_file f
      JOIN opportunity_opportunity t ON t.file_id = f.id AND t.deleted_at IS NULL
      WHERE f.deleted_at IS NULL AND ${words
        .map(
          () => `((' ' || f.search) ${STARTS}
            OR f.party_id IN (SELECT value FROM json_each(?)))`
        )
        .join(" AND ")}
      ORDER BY f.title, t.id`,
    params: words.flatMap((word, at) => [word, customers[at] as string]),
  };
});

/** A quote's own text is its number and the customer's name written on it. */
const quotesByText = byIds(QUOTE.id, (text, world) => {
  const words = searchText(text).split(" ");
  const customers = customersOf(world, words);
  return {
    sql: `SELECT t.id AS id FROM commercialdocument_document t
      WHERE t.type = 'quote' AND t.origin_type = '${RELATED_TYPES.opportunity}'
        AND t.deleted_at IS NULL AND ${words
          .map(
            () => `((' ' || coalesce(t.search, '')) ${STARTS}
              OR t.account_id IN (SELECT value FROM json_each(?))
              OR t.origin_id IN (SELECT o.id FROM casefile_file f
                JOIN opportunity_opportunity o ON o.file_id = f.id
                WHERE (' ' || f.search) ${STARTS}))`
          )
          .join(" AND ")}
      ORDER BY t.date DESC, t.id`,
    params: words.flatMap((word, at) => [word, customers[at] as string, word]),
  };
});

const found = (
  definition: unknown,
  subtitle: (row: RecordServiceRow) => readonly unknown[],
  find: Finder = listed(definition as RecordDefinition)
): Found => [definition as RecordDefinition, subtitle, find];

/** What each hit says under its name. */
const SUBTITLES: readonly Found[] = [
  found(
    ACCOUNT,
    (row) => [formatPhoneInput(row["phone"]), row["owner_name"]],
    accountsByText
  ),
  found(CONTACT_PERSON, (row) => [
    row["account_name"],
    formatPhoneInput(row["phone"]),
  ]),
  found(LEAD, (row) => [row["code"], row["source_name"]]),
  found(
    OPPORTUNITY,
    (row) => [row["account_name"], row["stage_name"]],
    opportunitiesByText
  ),
  found(
    QUOTE,
    (row) => [row["account_name"], row["opportunity_name"]],
    quotesByText
  ),
  found(PRODUCT, (row) => [row["code"]]),
];

/** What Ctrl+K finds, the customers first. */
const searchSources = (world: CrmWorld): readonly SearchSource[] =>
  SUBTITLES.map(([definition, subtitle, find]) => ({
    module: definition.module,
    find: (text, limit) =>
      // Signs alone fold to nothing, and nothing is not looked for.
      (searchText(text) === "" ? [] : find(world, text, limit)).map((row) => ({
        kind: definition.id,
        // A person opens their customer's page.
        id:
          definition === (CONTACT_PERSON as unknown)
            ? String(row["account"])
            : row.id,
        title: String(row[definition.title as string] ?? "Taslak teklif"),
        subtitle: subtitle(row).filter(Boolean).join(" · "),
      })),
  }));

export { searchSources };
