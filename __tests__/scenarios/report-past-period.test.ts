import { REPORTS } from "@handijitcom/engine-sales-crm";
import { describe, expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Team } from "../support/sales";

/** The reports whose period is of days gone by. */
const PAST = [
  "activities",
  "goals",
  "lead-sources",
  "missed-visits",
  "quotes",
  "won-lost",
] as const;
/** Those whose period is of days ahead: what is open today, asked for the spring. */
const AHEAD = ["funnel", "renewals"] as const;
const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
const SPRING = { from: "2027-03-01", to: "2027-05-31" };

type Values = Readonly<Record<string, unknown>>;
type Said = readonly (readonly [string, readonly Values[]])[];

/**
 * The only things of a past period that follow today, and why. The goals and what was won have none.
 * - What became of a quote sent then, or of a lead that came then: the report tells their fate, so a
 *   month's quotes and leads can be weighed by how many turned out well. Whose a lead is belongs to
 *   it: one that came to nobody is handed out later.
 * - A job not done stands on the day it was due until it is done, then on the day it was: it is one
 *   row, never two. The jobs done never move.
 */
const FATE: Readonly<Record<string, readonly string[]>> = {
  quotes: ["state_name", "accepted", "rejected", "expired"],
  "lead-sources": [
    "status",
    "converted",
    "minutes",
    "in_time",
    "late",
    "owner",
  ],
};
const stands = (id: string, row: Values): boolean =>
  id !== "activities" || row["done"] === 1;

/** What the reports say of a period, a row for each thing; the days left are always today's. */
const read = (
  team: Team,
  ids: readonly string[],
  day: { from: string; to: string }
): Said =>
  ids.map((id) => [
    id,
    team
      .call<{ rows: { values: Values }[] }>("dashboard.report.page", {
        id,
        request: { filters: { day }, grouping: null, limit: 100 },
      })
      .rows.filter(({ values }) => stands(id, values))
      .map(({ values }) =>
        Object.fromEntries(
          Object.entries(values).filter(
            ([key]) => key !== "days_left" && !FATE[id]?.includes(key)
          )
        )
      ),
  ]);
const past = (team: Team): Said => read(team, PAST, DECEMBER);
const ahead = (team: Team): Said => read(team, AHEAD, SPRING);
/** The same without the customers' names: two cards of one customer are one after a merge. */
const nameless = (reports: Said): Said =>
  reports.map(([id, rows]) => [
    id,
    rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) => !key.startsWith("account"))
      )
    ),
  ]);

/** A December with something in every report, and the steps a month is made of. */
const openDecember = () => {
  const team = createTeam();
  const { call, engine, named, save } = team;
  const ayse = team.person("Ayşe Demir");
  const can = team.person("Can Ak");
  const account = team.customer("Yıldız Makina", { owner: ayse });
  const twin = team.customer("Yıldız Makine", { owner: ayse });
  const summer = { decision_date: "2027-06-15" };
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
  const offer = (of: string): { deal: string; quote: string } => {
    const deal = team.opportunity(of, ayse, summer);
    const quote = team.quote(deal, [{ unitPrice: 500_000 }]);
    team.write(quote, [{ unitPrice: 500_000 }], { validUntil: "2027-12-31" });
    call("quotes.quote.send", { id: quote });
    return { deal, quote };
  };
  const win = (of = account): string => {
    const { deal, quote } = offer(of);
    call("quotes.quote.decide", { id: quote, accepted: true });
    return deal;
  };
  const lose = (): string => {
    const id = team.opportunity(account, ayse, summer);
    call("sales.opportunity.lose", {
      id,
      reason: named("sales.lost-reason", "Fiyat"),
    });
    return id;
  };
  const contract = (title: string, endsOn: string): string =>
    save("followups.contract-term", {
      account,
      title,
      starts_on: "2026-01-01",
      ends_on: endsOn,
      amount: 100_000,
      notice_days: 60,
    }).id;
  goal();
  const won = win();
  const alone = team.opportunity(account, ayse, summer);
  call("sales.opportunity.win", { id: alone });
  win(twin);
  const waiting = offer(account).deal;
  const late = offer(account);
  const lost = lose();
  talk();
  act("visit");
  const cold = lead("Kaya");
  const warm = lead("Ada");
  team.opportunity(account, ayse, { decision_date: "2027-03-15" });
  contract("Bakım", "2027-04-30");
  const ending = [
    contract("Kira", "2027-01-20"),
    contract("Sigorta", "2027-01-25"),
    contract("Lisans", "2027-01-30"),
  ] as const;
  return {
    ...team,
    ayse,
    can,
    account,
    twin,
    won,
    alone,
    waiting,
    lost,
    late: late.quote,
    cold,
    warm,
    ending,
    act,
    talk,
    lead,
    goal,
    win,
    lose,
  };
};

describe("a report of a period", () => {
  it("is known here, whether of days gone by or ahead", () => {
    expect(
      REPORTS.filter(({ filters = [] }) =>
        filters.some(({ type }) => type === "dateRange")
      )
        .map(({ id }) => id)
        .toSorted()
    ).toEqual([...PAST, ...AHEAD].toSorted());
  });

  it("is what it was, whatever was written after it", () => {
    const team = openDecember();
    const { call } = team;
    // The visit is missed, and the month is over.
    team.pass(12);
    team.startDay();
    const before = past(team);
    const open = ahead(team);
    for (const [id, rows] of [...before, ...open])
      expect(rows, id).not.toHaveLength(0);
    const reopen = (id: string): void => {
      call("sales.opportunity.reopen", { id });
    };
    const followup = (contract: string): string =>
      (
        team.list("followups.followup", { status: ["open"] }) as unknown as {
          id: string;
          detail: string;
        }[]
      ).find(({ detail }) => detail.startsWith(contract))?.id as string;
    const steps: readonly (readonly [string, () => void])[] = [
      ["a goal", team.goal],
      ["a win", () => team.win()],
      ["a loss", () => team.lose()],
      ["a talk", team.talk],
      ["a visit", () => team.act("visit")],
      ["a lead", () => team.lead("Deniz")],
      [
        "a lead talked to",
        () =>
          call("leads.lead.logContact", {
            lead: team.cold,
            kind: "call",
            outcome: "Aradı",
          }),
      ],
      [
        "a lead turned into a customer",
        () =>
          call("leads.lead.convert", {
            lead: team.warm,
            newAccount: { kind: "company", name: "Ada" },
          }),
      ],
      [
        "a lead given to another",
        () => team.change("leads.lead", team.cold, { owner: team.can }),
      ],
      [
        "a quote refused",
        () =>
          call("quotes.quote.decide", {
            id: team.late,
            accepted: false,
            reason: "Pahalı",
          }),
      ],
      ["a won one opened", () => reopen(team.won)],
      ["one won without a quote opened", () => reopen(team.alone)],
      ["a lost one opened", () => reopen(team.lost)],
      [
        "one opened again changed",
        () =>
          team.change("sales.opportunity", team.won, {
            name: "Yeni iş",
            amount: 77,
            owner: team.can,
            product_group: team.save("catalog.group", { name: "Yedek" }).id,
          }),
      ],
      [
        "one with a quote waiting given to another",
        () =>
          team.change("sales.opportunity", team.waiting, { owner: team.can }),
      ],
      [
        "one opened again won",
        () => call("sales.opportunity.win", { id: team.lost }),
      ],
      [
        "one opened again deleted",
        () => team.remove("sales.opportunity", team.alone),
      ],
      [
        "a contract renewed",
        () =>
          call("followups.contract-term.renew", {
            id: team.ending[0],
            endsOn: "2028-01-20",
          }),
      ],
      [
        "a follow-up done",
        () =>
          call("followups.followup.done", {
            id: followup("Sigorta"),
            outcome: "Arandı",
          }),
      ],
      [
        "a follow-up dismissed",
        () => call("followups.followup.dismiss", { id: followup("Lisans") }),
      ],
    ];
    for (const [name, step] of steps) {
      team.pass(1);
      team.startDay();
      step();
      expect.soft(past(team), name).toEqual(before);
      expect.soft(ahead(team), `${name}, ahead`).toEqual(open);
    }
    // Whose the customer is today is what a report of the days ahead says.
    team.pass(1);
    team.change("party.account", team.account, { owner: team.can });
    call("staff.leave", {
      staff: team.ayse,
      leftOn: team.engine.clock.today(),
    });
    expect.soft(past(team), "somebody gone").toEqual(before);
    team.pass(1);
    call("party.duplicates.merge", {
      keep: team.account,
      merge: team.twin,
      version: team.get("party.account", team.twin).version,
    });
    expect.soft(nameless(past(team)), "a merge").toEqual(nameless(before));
    // The month's rows of the one that went are the one's that stayed.
    expect(JSON.stringify(past(team))).not.toContain("Yıldız Makine");
    team.pass(1);
    const merged = call<{ id: string }>("party.duplicates.merged", {
      account: team.account,
    });
    call("party.duplicates.unmerge", { merge: merged.id });
    expect.soft(past(team), "a merge taken back").toEqual(before);
    team.pack();
    team.startDay();
    expect(past(team), "the journal packed").toEqual(before);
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
