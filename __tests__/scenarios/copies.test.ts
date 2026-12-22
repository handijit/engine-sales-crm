// A record saved a second time as it is, is written or refused in a sentence: never in the file's own words.
import { ALL_RECORDS } from "@handijitcom/engine-sales-crm";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

it("a copy of any record is written or refused in a sentence", () => {
  const team = createTeam();
  team.call("sample.load");
  const said: string[] = [];
  let copied = 0;
  for (const { channel, fields } of ALL_RECORDS) {
    if (channel === undefined) continue;
    for (const row of team.list(channel).slice(0, 5)) {
      const values = Object.fromEntries(
        Object.entries(fields)
          .filter(([, field]) => field.readOnly !== true)
          .map(([name]) => [name, row[name]])
      );
      try {
        team.save(channel, values);
      } catch (error) {
        said.push(`${channel}: ${(error as Error).message}`);
      }
      copied += 1;
    }
  }
  expect(copied).toBeGreaterThan(40);
  expect(said).not.toEqual([]);
  expect(
    said.filter((text) => /constraint|SQLITE|Error:|undefined/i.test(text))
  ).toEqual([]);
}, 60_000);
