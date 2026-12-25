import { REPORTS } from "@handijitcom/engine-sales-crm";
import { describe, expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Team } from "../support/sales";

/** The reports whose period is of days gone by; the other two look ahead of today. */
const DATED = [
  "activities",
  "goals",
  "lead-sources",
  "missed-visits",
  "quotes",
  "won-lost",
] as const;
const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };

/** What every dated report says of December. */
const december = (team: Team): readonly (readonly [string, object[]])[] =>
  DATED.map((id) => [
    id,
    team
      .call<{ rows: { values: object }[] }>("dashboard.report.page", {
        id,
        request: { filters: { day: DECEMBER }, limit: 100 },
      })
      .rows.map(({ values }) => values),
  ]);

/** A December with something in every report, and the steps a month is made of. */
const openDecember = () => {
  const team = createTeam();
  const { call, engine, named, save } = team;
  const ayse = team.person("Ayşe Demir");
  const can = team.person("Can Ak");
  const account = team.customer("Yıldız Makina", { owner: ayse });
  const act = (kind: string): string =>
    save("activities.activity", {
      kind,
      subject: "Yıllık bakım",
      owner: ayse,
      account,
      due_at: `${engine.clock.today()}T10:00`,
    }).id;
  const talk = (): void => {
    call("activities.activity.complete", {
      id: act("call"),
      outcome: "Olumlu",
    });
  };
  const lead = (name: string): string =>
    save("leads.lead", {
      company_name: name,
      source: named("leads.source", "Web"),
    }).id;
  const goal = (): void => {
    save("goals.goal", {
      period: "month",
      starts_on: engine.clock.today(),
      staff: ayse,
      amount: 18_000_000,
    });
  };
  const win = (): void => {
    const offer = team.quote(
      team.opportunity(account, ayse, { decision_date: "2027-03-15" }),
      [{ unitPrice: 500_000 }]
    );
    call("quotes.quote.send", { id: offer });
    call("quotes.quote.decide", { id: offer, accepted: true });
  };
  const lose = (): void => {
    call("sales.opportunity.lose", {
      id: team.opportunity(account, ayse, { decision_date: "2027-03-15" }),
      reason: named("sales.lost-reason", "Fiyat"),
    });
  };
  goal();
  win();
  lose();
  talk();
  act("visit");
  lead("Kaya");
  return { ...team, ayse, can, account, act, talk, lead, goal, win, lose };
};

describe("a report of a period gone by", () => {
  it("is known here with the reports that look ahead", () => {
    expect(
      REPORTS.filter(({ filters = [] }) =>
        filters.some(({ type }) => type === "dateRange")
      )
        .map(({ id }) => id)
        .toSorted()
    ).toEqual([...DATED, "funnel", "renewals"].toSorted());
  });

  it("is what it was, whatever was written after it", () => {
    const team = openDecember();
    // The visit is missed, and the month is over.
    team.pass(12);
    team.startDay();
    const said = december(team);
    for (const [id, rows] of said) expect(rows, id).not.toHaveLength(0);
    const steps: readonly (() => void)[] = [
      team.goal,
      team.win,
      team.lose,
      team.talk,
      () => team.act("visit"),
      () => team.lead("Deniz"),
      () => team.change("party.account", team.account, { owner: team.can }),
      () =>
        team.call("staff.leave", {
          staff: team.ayse,
          leftOn: team.engine.clock.today(),
        }),
    ];
    steps.forEach((step, index) => {
      team.pass(1);
      team.startDay();
      step();
      expect(december(team), String(index)).toEqual(said);
    });
  });
});

describe("a moment after midnight", () => {
  /** 23 December 00:30 in Istanbul, still the 22nd in UTC. */
  const NIGHT = "2026-12-22T21:30:00Z";

  it("is its own day on an opportunity's last activity", () => {
    const team = createTeam(NIGHT);
    const ayse = team.person("Ayşe Demir");
    const account = team.customer("Yıldız Makina", { owner: ayse });
    const opportunity = team.opportunity(account, ayse);
    const { id } = team.save("activities.activity", {
      kind: "call",
      subject: "Arama",
      owner: ayse,
      account,
      opportunity,
      due_at: "2026-12-23T00:30",
    });
    team.call("activities.activity.complete", { id, outcome: "Olumlu" });
    expect(team.get("sales.opportunity", opportunity)["last_activity"]).toBe(
      "2026-12-23"
    );
  });

  it("is after the last day of a contract that ended the day before", () => {
    const team = createTeam(NIGHT);
    const account = team.customer("Yıldız Makina", {
      owner: team.person("Ayşe Demir"),
    });
    const ending = (title: string, day: string) =>
      team.save("followups.contract-term", {
        account,
        title,
        starts_on: "2025-12-22",
        ends_on: day,
      });
    ending("Eski", "2026-12-22");
    ending("Biten", "2026-12-23");
    team.startDay();
    const open = team.list("followups.followup", { status: ["open"] });
    expect(open).toHaveLength(1);
  });
});
