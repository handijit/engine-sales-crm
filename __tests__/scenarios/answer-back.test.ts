import { barLists } from "@handijitcom/engine-sales-crm";
import type { BarFigure } from "@handijitcom/engine-sales-crm";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const QUOTE = "quotes.quote";
type Page = {
  readonly state: string;
  readonly order: { readonly number: string } | null;
  readonly rejectReason: string | null;
};

/** A quote of 1.000,00 TL (KDV hariç) the customer has. */
const createSent = () => {
  const team = createTeam();
  const kaya = team.customer("Kaya");
  const deal = team.opportunity(kaya, team.person("Ayşe"));
  const id = team.quote(deal, [
    { description: "Kompresör", quantity: 10_000, unitPrice: 10_000_000 },
  ]);
  team.call(`${QUOTE}.send`, { id });
  const report = (which: string) =>
    team
      .call<{ rows: { values: Record<string, unknown> }[] }>(
        "dashboard.report.page",
        { id: which, request: { filters: {}, page: 0, pageSize: 20 } }
      )
      .rows.map(({ values }) => values);
  return {
    ...team,
    deal,
    id,
    report,
    decide: (accepted: boolean) =>
      team.call<Page>(`${QUOTE}.decide`, {
        id,
        accepted,
        reason: accepted ? "" : "Pahalı",
      }),
    back: () => team.call<Page>(`${QUOTE}.decide.reverse`, { id }),
    page: () => team.call<Page>(`${QUOTE}.open`, { id }),
    summary: () =>
      team.call<{ html: string }>("outputs.render", {
        output: "order-summary",
        record: id,
      }).html,
  };
};

it("takes a yes back with its order, its win and its count in the reports", () => {
  const team = createSent();
  expect(team.refusal(`${QUOTE}.decide.reverse`, { id: team.id })).toBe(
    "WRONG_STATUS"
  );
  const first = team.decide(true).order?.number as string;
  expect(team.get("sales.opportunity", team.deal)["state"]).toBe("done");
  expect(team.summary()).toContain(first);

  expect(team.back()).toMatchObject({ state: "sent", order: null });
  expect(team.get("sales.opportunity", team.deal)).toMatchObject({
    state: "open",
  });
  expect(
    team.refusal("outputs.render", {
      output: "order-summary",
      record: team.id,
    })
  ).toBe("WRONG_STATUS");
  expect(team.report("quotes")).toMatchObject([{ accepted: 0, sent: 1 }]);
  expect(team.report("won-lost")).toEqual([]);

  // The customer says yes after all: another order, on a paper of its own.
  const second = team.decide(true).order?.number as string;
  expect(second).not.toBe(first);
  expect(team.summary()).toContain(second);
  expect(team.summary()).not.toContain(first);
  expect(team.report("quotes")).toMatchObject([{ accepted: 1 }]);
});

it("takes a no back too, and the quote can be answered again", () => {
  const team = createSent();
  expect(team.decide(false)).toMatchObject({
    state: "rejected",
    rejectReason: "Pahalı",
  });
  expect(team.back()).toMatchObject({ state: "sent", rejectReason: null });
  // Nobody has to say why.
  expect(
    team.call(`${QUOTE}.decide`, { id: team.id, accepted: false })
  ).toMatchObject({ state: "rejected", rejectReason: "Neden yazılmadı" });
  team.back();
  expect(team.decide(true).state).toBe("accepted");
});

it("opens the quote again with the opportunity it won", () => {
  const team = createSent();
  team.decide(true);
  team.call("sales.opportunity.reopen", { id: team.deal });
  expect(team.page()).toMatchObject({ state: "sent", order: null });
  expect(team.get("sales.opportunity", team.deal)["state"]).toBe("open");
});

it("leaves the answer when another quote of the opportunity is written since", () => {
  const team = createSent();
  team.decide(false);
  team.quote(team.deal, [{ quantity: 10_000, unitPrice: 10_000 }]);
  expect(team.refusal(`${QUOTE}.decide.reverse`, { id: team.id })).toBe(
    "CONFLICT"
  );
});

it("says on the bottom bar what the lists it opens have", () => {
  const team = createSent();
  const today = team.call<{ day: string }>("dashboard.today").day;
  const other = team.opportunity(team.customer("Demir"), team.person("Can"));
  for (const [kind, due_at] of [
    ["call", `${today}T23:50`],
    ["visit", `${today}T23:50`],
    ["call", "2024-01-05T10:00"],
  ] as const)
    team.save("activities.activity", {
      kind,
      subject: "Görüş",
      account: team.get("sales.opportunity", other)["account"],
      owner: team.get("sales.opportunity", other)["owner"],
      due_at,
    });
  team.decide(true);
  const bar = team.call<Record<BarFigure, number>>("dashboard.bar");
  expect(bar).toEqual({ open: 1, sales: 100_000, calls: 1, late: 1 });
  for (const [figure, { filters, record, ...by }] of Object.entries(
    barLists(today)
  )) {
    const rows = team.list(record.channel as string, filters);
    expect(bar[figure as BarFigure], figure).toBe(
      "sum" in by
        ? rows.reduce((sum, row) => sum + (row[by.sum] as number), 0)
        : rows.length
    );
  }
});
