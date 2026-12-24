// A paper is kept in the step that issues it: a step cut off on the way (a fault, the power) leaves
// neither the record nor the paper behind.
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

type Team = ReturnType<typeof createTeam>;

const databaseOf = (folder: string): DatabaseSync =>
  new DatabaseSync(join(folder, "data.sqlite"));

/** Every row of every table but the search index's own, as text. */
const rowsOf = (db: DatabaseSync): Record<string, string> =>
  Object.fromEntries(
    (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE '%VIRTUAL%' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts_%'"
        )
        .all() as { name: string }[]
    ).map(({ name }) => [
      name,
      JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all()),
    ])
  );

/** What the disk holds: a copy of the file and its journal, opened as after a power cut. */
const onDisk = (team: Team): Record<string, string> => {
  const copy = mkdtempSync(join(tmpdir(), "cut-"));
  cpSync(join(team.directory, "data"), copy, { recursive: true });
  const db = databaseOf(copy);
  try {
    return rowsOf(db);
  } finally {
    db.close();
    rmSync(copy, { recursive: true });
  }
};

/** Runs `step` with the paper's row refused; answers what the disk held at that moment. */
const cutOff = (team: Team, step: () => unknown): Record<string, string> => {
  const { raw } = team.engine.db;
  let seen: Record<string, string> | undefined;
  raw.function("cut_off", { directOnly: false }, () => {
    seen = onDisk(team);
    return 1;
  });
  raw.exec(
    `CREATE TEMP TRIGGER cut BEFORE INSERT ON main.doctemplate_print
     BEGIN SELECT cut_off(); SELECT RAISE(ABORT, 'cut off'); END`
  );
  expect(step).toThrow("cut off");
  raw.exec("DROP TRIGGER cut");
  return seen as Record<string, string>;
};

/** The tables that hold something else. */
const changedIn = (
  was: Record<string, string>,
  now: Record<string, string>
): string[] => Object.keys(was).filter((table) => was[table] !== now[table]);

const createOffer = () => {
  const team = createTeam();
  const owner = team.person("Ayşe Demir");
  const deal = team.opportunity(team.customer("Kaya", { owner }), owner, {
    name: "Hava hattı",
  });
  return { ...team, id: team.quote(deal, [{ unitPrice: 100_000 }]) };
};

it.each([
  ["sent", () => undefined, "quotes.quote.send", {}],
  [
    "accepted",
    (team: Team, id: string) => team.call("quotes.quote.send", { id }),
    "quotes.quote.decide",
    { accepted: true },
  ],
])("leaves nothing of a quote %s halfway", (_name, before, channel, input) => {
  const { id, ...team } = createOffer();
  before(team as Team, id);
  const was = onDisk(team as Team);
  const seen = cutOff(team as Team, () => team.call(channel, { id, ...input }));
  expect(changedIn(was, seen)).toEqual([]);
  expect(changedIn(was, onDisk(team as Team))).toEqual([]);
  // The step goes through once nothing stands in its way.
  team.call(channel, { id, ...input });
});
