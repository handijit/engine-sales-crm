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
import type { SearchSource } from "@handijitcom/engine-kit/sqlite";
import { formatPhoneInput } from "@handijitcom/tr";

import type { CrmWorld } from "./world";

type Found = readonly [
  definition: RecordDefinition,
  subtitle: (row: RecordServiceRow) => readonly unknown[],
];

const found = (
  definition: unknown,
  subtitle: (row: RecordServiceRow) => readonly unknown[]
): Found => [definition as RecordDefinition, subtitle];

/** What each hit says under its name. */
const SUBTITLES: readonly Found[] = [
  found(ACCOUNT, (row) => [formatPhoneInput(row["phone"]), row["owner_name"]]),
  found(CONTACT_PERSON, (row) => [
    row["account_name"],
    formatPhoneInput(row["phone"]),
  ]),
  found(LEAD, (row) => [row["code"], row["source_name"]]),
  found(OPPORTUNITY, (row) => [row["account_name"], row["stage_name"]]),
  found(QUOTE, (row) => [row["account_name"], row["opportunity_name"]]),
  found(PRODUCT, (row) => [row["code"]]),
];

/** What Ctrl+K finds, the customers first. */
const searchSources = (world: CrmWorld): readonly SearchSource[] =>
  SUBTITLES.map(([definition, subtitle]) => ({
    module: definition.module,
    find: (text, limit) =>
      world
        .record(definition.id)
        .list({
          search: text,
          filters: {},
          sort: definition.list.defaultSort,
          offset: 0,
          limit,
        })
        .rows.map((row) => ({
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
