// The channels the list, the data process and the screens must agree on. An operation the list
// forgets is refused by main while every other engine test, which calls the data process
// directly, still passes.
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  auditEngineChannels,
  auditRecordFields,
} from "@handijitcom/engine-kit/testing";
import {
  ALL_RECORDS,
  CRM_CHANNELS,
  SETTING_DEFAULTS,
} from "@handijitcom/engine-sales-crm";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const SCREENS = resolve(import.meta.dirname, "../../lib/react");

/** The terms the screens name that read like a channel. */
const TERMS = ["staff.plural"];
const PAGES = Object.fromEntries(
  globSync("**/*.{ts,tsx}", { cwd: SCREENS }).map((path) => [
    path,
    readFileSync(resolve(SCREENS, path), "utf8"),
  ])
);

it("agrees on every channel between the list, the data process and the screens", () => {
  expect(Object.keys(PAGES).length).toBeGreaterThan(20);
  expect(
    auditEngineChannels({
      channels: CRM_CHANNELS,
      operations: createTeam().engine.ops,
      pages: PAGES,
      names: [...TERMS, ...Object.keys(SETTING_DEFAULTS)],
    })
  ).toEqual([]);
});

it("asks for every field a record keeps", () => {
  expect(auditRecordFields({ records: ALL_RECORDS, pages: PAGES })).toEqual([]);
});

it("answers every filter a record's list or a field's choice asks with", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const wrong: string[] = [];
  for (const { channel, fields, id, list } of ALL_RECORDS)
    for (const filter of list.filters ?? []) {
      const field = fields[filter.field];
      const value =
        filter.kind === "boolean"
          ? true
          : filter.kind === "date-range"
            ? { from: "2026-12-01", to: "2026-12-31" }
            : field?.kind === "choice"
              ? [field.options[0]?.value]
              : [ayse];
      try {
        team.list(channel ?? id, { [filter.id]: value });
      } catch (error) {
        wrong.push(`${id}.${filter.id}: ${String(error)}`);
      }
    }
  expect(wrong).toEqual([]);
});

it("offers a new lead the sources in use, and no other", () => {
  const team = createTeam();
  const inUse = { active: true };
  const before = team.list("leads.source", inUse);
  expect(before.map(({ name }) => name)).toContain("Telefon");
  const [gone] = before as [(typeof before)[number]];
  team.change("leads.source", gone.id, { active: false });
  expect(team.list("leads.source", inUse)).toHaveLength(before.length - 1);
  expect(team.list("leads.source")).toHaveLength(before.length);
});
