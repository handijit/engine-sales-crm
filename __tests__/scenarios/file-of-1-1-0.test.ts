// A file 1.1.0 wrote, opened by today's engine: what it still knows of its closings and its sent quotes
// is noted once, and what it does not know is not made up.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Team } from "../support/sales";

const YEARS = { from: "2025-01-01", to: "2027-12-31" };

type Values = Readonly<Record<string, unknown>>;

const report = (team: Team, id: string): readonly Values[] =>
  team
    .call<{ rows: { values: Values }[] }>("dashboard.report.page", {
      id,
      request: { filters: { day: YEARS }, grouping: null, limit: 100 },
    })
    .rows.map(({ values }) => values);

/** Takes from the file what came after 1.1.0 and opens it again. */
const openAsOld = (team: Team): void => {
  team.engine.db.raw.exec(`DROP TABLE crm_closing;
    DROP TABLE crm_quote_sent;
    DELETE FROM data_sample WHERE table_name IN ('crm_closing', 'crm_quote_sent');
    UPDATE crm_schema SET version = 2;
    PRAGMA user_version = 44`);
  team.restart();
};
const count = (team: Team, table: string): number =>
  (
    team.read<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)[0] as {
      n: number;
    }
  ).n;

it("keeps what was closed and sent, and nothing of one opened again", () => {
  const team = createTeam();
  const { call } = team;
  const ayse = team.person("Ayşe Demir");
  const can = team.person("Can Ak");
  const account = team.customer("Yıldız Makina", { owner: ayse });
  const reason = team.named("sales.lost-reason", "Fiyat");
  const deal = (name: string): string =>
    team.opportunity(account, ayse, { name, amount: 5000 });
  const won = deal("Kazanılan");
  const quote = team.quote(won, [{ unitPrice: 700_000 }]);
  call("quotes.quote.send", { id: quote });
  call("quotes.quote.decide", { id: quote, accepted: true });
  const lost = deal("Kaybedilen");
  call("sales.opportunity.lose", { id: lost, reason });
  const again = deal("Yeniden açılan");
  call("sales.opportunity.win", { id: again });
  team.pass(1);
  call("sales.opportunity.reopen", { id: again });
  deal("Süren");
  const before = report(team, "won-lost").filter(
    ({ name }) => name !== "Yeniden açılan"
  );
  const quotes = report(team, "quotes");
  expect(before).toHaveLength(2);
  expect(quotes).toHaveLength(1);

  openAsOld(team);
  expect(report(team, "won-lost")).toEqual(before);
  expect(report(team, "quotes")).toEqual(quotes);
  expect(count(team, "crm_closing")).toBe(2);
  // Opened once more, nothing is noted twice.
  team.restart();
  expect(count(team, "crm_closing")).toBe(2);
  expect(count(team, "crm_quote_sent")).toBe(1);

  // An old closing opened today is taken off today, and given to another it stays whose it was.
  team.pass(1);
  call("sales.opportunity.reopen", { id: won });
  team.change("sales.opportunity", won, { owner: can });
  expect(report(team, "won-lost")).toEqual(expect.arrayContaining(before));
  expect(report(team, "won-lost")).toHaveLength(3);
  // Its quote waits for an answer again; the day it was sent and its amount are as they were.
  expect(report(team, "quotes")).toEqual([
    {
      ...quotes[0],
      accepted: 0,
      state_name: "Gönderildi",
    },
  ]);
});

it("lets the sample of an old file go whole", () => {
  const team = createTeam();
  team.call("sample.load");
  const closings = count(team, "crm_closing");
  const sent = count(team, "crm_quote_sent");
  expect(Math.min(closings, sent)).toBeGreaterThan(0);
  openAsOld(team);
  expect(count(team, "crm_closing")).toBeGreaterThan(0);
  expect(count(team, "crm_quote_sent")).toBe(sent);
  team.call("sample.clear");
  expect(count(team, "crm_closing")).toBe(0);
  expect(count(team, "crm_quote_sent")).toBe(0);
  expect(team.call("sample.status")).toEqual({ rows: 0 });
});
