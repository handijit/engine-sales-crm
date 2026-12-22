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
