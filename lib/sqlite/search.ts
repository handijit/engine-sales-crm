import { searchText } from "@handijitcom/data";
import {
  ACCOUNT,
  CONTACT_PERSON,
  LEAD,
  OPPORTUNITY,
  PRODUCT,
  QUOTE,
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
    query: (text: string) => ReturnType<typeof searchClause>
  ): Finder =>
  (world, text, limit) => {
    const { params, sql } = query(text);
    return (
      world.data.db
        .prepare(`${sql} LIMIT ?`)
        .all(...params, limit) as unknown as { readonly id: string }[]
    ).map(({ id }) => world.record(record).get(id) as RecordServiceRow);
  };

/** The digits of a phone as it is stored, without the 0 or the 90 it is typed with. */
const phoneDigits = (text: string): string | null => {
  const digits = text.replace(/\D/g, "").replace(/^(?:90|0)/, "");
  return digits.length < 4 ? null : digits;
};

const accountsByText = byIds(ACCOUNT.id, (text) => {
  const name = searchClause("c.search", text);
  const sector = searchClause("crm_search(s.sector)", text);
  const phone = phoneDigits(text);
  return {
    sql: `SELECT a.id AS id FROM party_contact c
      CROSS JOIN party_account a
      LEFT JOIN crm_account_profile s ON s.account_id = a.id AND s.deleted_at IS NULL
      WHERE a.contact_id = c.id AND a.deleted_at IS NULL AND c.deleted_at IS NULL
        AND ((${name.sql}) OR (s.sector <> '' AND ${sector.sql})
        ${phone === null ? "" : "OR c.phone_e164 LIKE ?"})
      ORDER BY c.name_sort, a.id`,
    params: [
      ...name.params,
      ...sector.params,
      ...(phone === null ? [] : [`%${phone}%`]),
    ],
  };
});

/** Each word starts a word of the opportunity's name or of its customer's. */
const opportunitiesByText = byIds(OPPORTUNITY.id, (text) => {
  const words = searchText(text).split(" ");
  const starts = "LIKE '% ' || ? || '%'";
  return {
    sql: `SELECT t.id AS id FROM casefile_file f
      JOIN opportunity_opportunity t ON t.file_id = f.id AND t.deleted_at IS NULL
      WHERE f.deleted_at IS NULL AND ${words
        .map(
          () => `((' ' || f.search) ${starts} OR f.party_id IN (
            SELECT a.id FROM party_account a WHERE a.contact_id IN (
              SELECT c.id FROM party_contact c WHERE (' ' || c.search) ${starts})))`
        )
        .join(" AND ")}
      ORDER BY f.title, t.id`,
    params: words.flatMap((word) => [word, word]),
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
  found(QUOTE, (row) => [row["account_name"], row["opportunity_name"]]),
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
