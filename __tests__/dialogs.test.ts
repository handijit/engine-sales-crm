// Every form of the engine is app-kit's WriteFormDialog: what is typed in it is not lost.
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { auditDialogs } from "@handijitcom/engine-kit/testing";
import { expect, it } from "vitest";

import { ALL_RECORDS } from "../lib/index";

const SCREENS = resolve(import.meta.dirname, "../lib/react");

it("has no dialog that drops what is typed without a question", () => {
  const pages = Object.fromEntries(
    globSync("**/*.tsx", { cwd: SCREENS }).map((path) => [
      path,
      readFileSync(resolve(SCREENS, path), "utf8"),
    ])
  );
  expect(Object.keys(pages).length).toBeGreaterThan(20);
  expect(auditDialogs({ pages })).toEqual([]);
});

it("asks only what its record keeps", () => {
  const fieldsOf = new Map(
    ALL_RECORDS.map(({ fields, id }) => [id, new Set(Object.keys(fields))])
  );
  const words = (text: string): string[] =>
    [...text.matchAll(/"([^"]+)"/g)].map(([, word]) => word as string);
  const unknown: string[] = [];
  let asked = 0;
  for (const path of globSync("**/*.tsx", { cwd: SCREENS })) {
    const source = readFileSync(resolve(SCREENS, path), "utf8");
    const lists = [
      ...source.matchAll(/const (\w+_FIELDS)(?:: [^=]+)? = \[([^\]]*)\]/g),
    ].map(([, name, list]) => [name as string, words(list as string)] as const);
    for (const [, record, given] of source.matchAll(
      /record="([a-z_]+)"(?:(?!\/>)[^])*?\bfields=\{(\[[^\]]*\]|\w+)/g
    )) {
      const own = given as string;
      const named = lists.filter(([name]) => name === own);
      const keys = own.startsWith("[")
        ? words(own)
        : (named.length > 0 ? named : lists).flatMap(([, list]) => list);
      asked += keys.length;
      for (const key of keys)
        if (!fieldsOf.get(record as string)?.has(key))
          unknown.push(`${path}: ${record as string}.${key}`);
    }
  }
  expect(asked).toBeGreaterThan(40);
  expect(unknown).toEqual([]);
});
