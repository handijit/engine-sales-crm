import { describe, expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Team } from "../support/sales";

const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
const JANUARY = { from: "2027-01-01", to: "2027-01-31" };

type Values = Readonly<Record<string, unknown>>;

const rowsOf = (team: Team, id: string, day: object): readonly Values[] =>
  team
    .call<{ rows: { values: Values }[] }>("dashboard.report.page", {
      id,
      request: { filters: { day }, limit: 100 },
    })
    .rows.map(({ values }) => values);

const sumOf = (rows: readonly Values[], key: string): number =>
  rows.reduce((sum, row) => sum + Number(row[key]), 0);

/** A month's closings, added up. */
const closed = (team: Team, day: object) => {
  const rows = rowsOf(team, "won-lost", day);
  return {
    won: [sumOf(rows, "won_count"), sumOf(rows, "won")],
    lost: [sumOf(rows, "lost_count"), sumOf(rows, "lost")],
  };
};

/** Five won and one lost in December, with the month's and the next one's goals. */
const openMonth = () => {
  const team = createTeam();
  const { call, engine, named, save } = team;
  const ayse = team.person("Ayşe Demir");
  const can = team.person("Can Ak");
  const account = team.customer("Yıldız Makina", { owner: ayse });
  const goal = (startsOn: string, staff: string | null): void => {
    save("goals.goal", {
      period: "month",
      starts_on: startsOn,
      staff,
      amount: 100_000,
    });
  };
  for (const staff of [ayse, null]) {
    goal("2026-12-01", staff);
    goal("2027-01-01", staff);
  }
  const deals = Array.from({ length: 6 }, (_, index) =>
    team.opportunity(account, ayse, {
      name: `İş ${String(index + 1)}`,
      amount: 5000,
    })
  );
  const [lost, ...won] = deals as [string, ...string[]];
  for (const id of won) call("sales.opportunity.win", { id });
  const lose = (id: string): void => {
    call("sales.opportunity.lose", {
      id,
      reason: named("sales.lost-reason", "Fiyat"),
    });
  };
  lose(lost);
  const achieved = (month: string) =>
    call<{ rows: { achieved: number }[] }>("goals.progress", {
      period: "month",
      on: `${month}-01`,
    }).rows.map((row) => row.achieved);
  const reported = (day: object) =>
    rowsOf(team, "goals", day).map((row) => row["achieved"]);
  const reopen = (id: string): void => {
    call("sales.opportunity.reopen", { id });
  };
  return {
    ...team,
    today: () => engine.clock.today(),
    ayse,
    can,
    account,
    lost,
    won: won as [string, ...string[]],
    lose,
    reopen,
    achieved,
    reported,
  };
};

describe("an opportunity opened again in a later month", () => {
  it("leaves the month it was won in, and is taken off on its own day", () => {
    const team = openMonth();
    const before = {
      won: [5, 25_000],
      lost: [1, 5000],
    };
    expect(closed(team, DECEMBER)).toEqual(before);
    expect(team.achieved("2026-12")).toEqual([25_000, 25_000]);
    team.pass(14);
    team.reopen(team.won[0]);
    expect(closed(team, DECEMBER)).toEqual(before);
    expect(team.achieved("2026-12")).toEqual([25_000, 25_000]);
    expect(team.reported(DECEMBER)).toEqual([25_000, 25_000]);
    expect(closed(team, JANUARY)).toEqual({ won: [-1, -5000], lost: [0, 0] });
    expect(team.achieved("2027-01")).toEqual([-5000, -5000]);
    expect(team.reported(JANUARY)).toEqual([-5000, -5000]);
    expect(rowsOf(team, "won-lost", JANUARY)).toMatchObject([
      { closed_on: "2027-01-05", result: "Yeniden açıldı", name: "İş 2" },
    ]);
  });

  it("leaves the month it was lost in, its reason with it", () => {
    const team = openMonth();
    const said = rowsOf(team, "won-lost", DECEMBER);
    team.pass(14);
    team.reopen(team.lost);
    expect(rowsOf(team, "won-lost", DECEMBER)).toEqual(said);
    expect(closed(team, JANUARY)).toEqual({ won: [0, 0], lost: [-1, -5000] });
    expect(rowsOf(team, "won-lost", JANUARY)).toMatchObject([
      { reason: "Fiyat" },
    ]);
  });

  it("is counted anew when it is won again, as it is by then", () => {
    const team = openMonth();
    const [deal] = team.won;
    const said = rowsOf(team, "won-lost", DECEMBER);
    team.pass(14);
    team.reopen(deal);
    team.change("sales.opportunity", deal, {
      name: "Büyüyen iş",
      owner: team.can,
      amount: 9000,
    });
    team.pass(1);
    team.call("sales.opportunity.win", { id: deal });
    expect(rowsOf(team, "won-lost", DECEMBER)).toEqual(said);
    expect(closed(team, JANUARY).won).toEqual([0, 4000]);
    // The person it was taken off is the one it was won by.
    expect(team.achieved("2027-01")).toEqual([4000, -5000]);
  });
});

describe("an opportunity opened again on the day it closed", () => {
  it("never closed", () => {
    const team = openMonth();
    team.reopen(team.won[0]);
    team.reopen(team.lost);
    expect(closed(team, DECEMBER)).toEqual({ won: [4, 20_000], lost: [0, 0] });
    expect(team.achieved("2026-12")).toEqual([20_000, 20_000]);
    expect(rowsOf(team, "won-lost", DECEMBER)).toHaveLength(4);
    team.lose(team.lost);
    expect(closed(team, DECEMBER).lost).toEqual([1, 5000]);
  });
});

describe("a closed opportunity", () => {
  it("is not deleted, and says the way", () => {
    const team = openMonth();
    for (const id of [team.won[0], team.lost]) {
      expect(team.keeps("sales.opportunity", id)).toBe("BLOCKED");
      const { message } = team.answer<{ message: string }>(
        "sales.opportunity:remove",
        { id, version: team.get("sales.opportunity", id).version }
      );
      expect(message).toBe(
        "Kapanan fırsat raporlarda sayılır, silinmez; önce “Yeniden aç” deyin."
      );
    }
  });

  it("is deleted once open, and the months keep it", () => {
    const team = openMonth();
    const said = rowsOf(team, "won-lost", DECEMBER);
    team.pass(14);
    team.reopen(team.won[0]);
    team.remove("sales.opportunity", team.won[0]);
    expect(rowsOf(team, "won-lost", DECEMBER)).toEqual(said);
    expect(closed(team, JANUARY).won).toEqual([-1, -5000]);
    expect(team.achieved("2026-12")).toEqual([25_000, 25_000]);
  });

  it("is told of its quote first", () => {
    const team = openMonth();
    const offer = team.quote(team.opportunity(team.account, team.ayse), [
      { unitPrice: 500_000 },
    ]);
    const id = team.get("quotes.quote", offer)["opportunity"] as string;
    team.call("quotes.quote.send", { id: offer });
    team.call("quotes.quote.decide", { id: offer, accepted: true });
    expect(
      team.answer<{ message: string }>("sales.opportunity:remove", {
        id,
        version: team.get("sales.opportunity", id).version,
      }).message
    ).toBe("Teklifi olan fırsat silinmez; “Kaybedildi” deyin.");
  });
});
