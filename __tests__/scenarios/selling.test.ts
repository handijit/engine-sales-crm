// The engine document's acceptance scenarios (section 9) in the data process.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Row } from "../support/sales";

type Page = Row & {
  readonly state: string;
  readonly number: string | null;
  readonly totals: Record<string, number>;
  readonly discount: { readonly reason: string | null };
  readonly order: { readonly number: string } | null;
  readonly opportunity: { readonly state: string };
};
type Report = {
  readonly rows: readonly { readonly values: Record<string, unknown> }[];
};

const report = (
  team: ReturnType<typeof createTeam>,
  id: string
): readonly Record<string, unknown>[] =>
  team
    .call<Report>("dashboard.report.page", {
      id,
      request: { limit: 100 },
    })
    .rows.map(({ values }) => values);

it("S01: a lead from the web becomes a won opportunity", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe Demir");
  const web = team.named("leads.source", "Web");
  team.save("leads.rule", {
    name: "Web adayları",
    source: web,
    people: [ayse],
  });
  const lead = team.save("leads.lead", {
    company_name: "Kaya Makina",
    person_name: "Can Kaya",
    phone: "+905321234567",
    source: web,
  });
  expect(lead).toMatchObject({
    code: "AD00001",
    owner: ayse,
    status: "new",
    // Four working hours from 11:00.
    first_contact_due_at: expect.stringContaining("2026-12-22T12:00:00"),
  });

  team.passMinutes(60);
  team.call("leads.lead.logContact", {
    lead: lead.id,
    kind: "call",
    outcome: "Teklif istiyor",
  });
  expect(team.get("leads.lead", lead.id)).toMatchObject({
    status: "contacted",
    is_late: false,
    first_contact_at: expect.stringContaining("2026-12-22T09:00:00"),
  });

  const converted = team.call<{ account: string; opportunity: string }>(
    "leads.lead.convert",
    {
      lead: lead.id,
      newAccount: { kind: "company", name: "Kaya Makina" },
      opportunity: {
        name: "Bakım anlaşması",
        owner: ayse,
        stage: team.named("sales.stage", "Yeni"),
        amount: 10_000_000,
        decision_date: "2027-01-15",
      },
    }
  );
  expect(team.get("party.account", converted.account)).toMatchObject({
    owner: ayse,
    source: "Web",
    open_opportunities: 1,
    last_contact: "2026-12-22",
  });
  expect(team.list("party.contact-person")).toMatchObject([
    { name: "Can Kaya", account: converted.account },
  ]);
  expect(team.get("leads.lead", lead.id)["status"]).toBe("converted");
  expect(
    team.refusal("leads.lead:save", {
      id: lead.id,
      version: team.get("leads.lead", lead.id).version,
      interest: "başka",
    })
  ).toBe("WRONG_STATUS");
  expect(team.get("sales.opportunity", converted.opportunity)["source"]).toBe(
    "Web"
  );

  const first = team.quote(converted.opportunity, [
    { unitPrice: 1_000_000_000 },
  ]);
  const sent = team.call<Page>("quotes.quote.send", { id: first });
  expect(sent).toMatchObject({
    state: "sent",
    totals: { subtotal: 10_000_000, vat: 2_000_000, grand: 12_000_000 },
  });
  const second = team.call<Row>("quotes.quote.newRevision", { id: first }).id;
  // Asked again, the version begun is opened.
  expect(team.call<Row>("quotes.quote.newRevision", { id: first }).id).toBe(
    second
  );
  team.write(second, [{ unitPrice: 1_000_000_000, discount: 1000 }]);
  expect(team.call("quotes.quote.send", { id: second })).toMatchObject({
    number: sent.number,
    revision: 2,
    totals: { subtotal: 9_000_000, grand: 10_800_000 },
  });
  expect(team.call("quotes.quote.open", { id: first })).toMatchObject({
    state: "superseded",
  });
  expect(
    team.refusal("quotes.quote.decide", { id: first, accepted: true })
  ).toBe("WRONG_STATUS");
  expect(
    team.call("quotes.quote.diff", { before: first, after: second })
  ).toMatchObject({
    grandTotalBefore: 12_000_000,
    grandTotalAfter: 10_800_000,
  });

  const accepted = team.call<Page>("quotes.quote.decide", {
    id: second,
    accepted: true,
  });
  expect(accepted).toMatchObject({
    state: "accepted",
    opportunity: { state: "done" },
  });
  expect(accepted.order?.number).toMatch(/^SIP/);
  expect(team.get("sales.opportunity", converted.opportunity)).toMatchObject({
    state: "done",
    won_amount: 9_000_000,
    closed_on: "2026-12-22",
  });

  team.save("goals.goal", {
    period: "quarter",
    starts_on: "2026-12-01",
    staff: ayse,
    amount: 18_000_000,
  });
  expect(team.call("goals.progress", { period: "quarter" })).toMatchObject({
    name: "2026 4. çeyrek",
    rows: [{ who: "Ayşe Demir", achieved: 9_000_000, rate: 5000 }],
  });
  expect(report(team, "goals")).toMatchObject([
    { achieved: 9_000_000, remaining: 9_000_000, rate: 5000 },
  ]);

  // Without a quote, the expected amount is what was won.
  const other = team.opportunity(converted.account, ayse);
  team.call("sales.opportunity.win", { id: other });
  expect(team.get("sales.opportunity", other)["won_amount"]).toBe(10_000_000);
});

it("S02: a discount over the limit is asked about once, and goes with a reason or without", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const deal = team.opportunity(team.customer("Kaya"), ayse);
  const quote = team.quote(deal, [{ unitPrice: 100_000, discount: 2000 }]);
  const refused = team.answer<Record<string, unknown>>("quotes.quote.send", {
    id: quote,
  });
  expect(refused).toMatchObject({
    ok: false,
    code: "INVALID",
    details: { reason: "discountReason", limit: 1500, highest: 2000 },
  });
  expect(
    team.call<Page>("quotes.quote.send", {
      id: quote,
      reason: "Üç yıllık anlaşma",
    }).discount.reason
  ).toBe("Üç yıllık anlaşma");
  expect(report(team, "quotes")).toMatchObject([
    { discount: 2000, reason: "Üç yıllık anlaşma" },
  ]);
  const untold = team.quote(team.opportunity(team.customer("Can"), ayse), [
    { unitPrice: 100_000, discount: 2000 },
  ]);
  expect(
    team.call<Page>("quotes.quote.send", { id: untold, reason: "" }).discount
      .reason
  ).toBe("Neden yazılmadı");
  const within = team.quote(team.opportunity(team.customer("Ak"), ayse), [
    { unitPrice: 100_000, discount: 1500 },
  ]);
  expect(team.refusal("quotes.quote.send", { id: within })).toBeUndefined();
});

it("S03: leads go round, and whoever left is passed over", () => {
  const team = createTeam();
  const people = ["Ayşe", "Berk", "Cem"].map(team.person);
  const web = team.named("leads.source", "Web");
  team.save("leads.rule", { name: "Web", source: web, people });
  const lead = (source: string) =>
    team.save("leads.lead", { company_name: "Aday", source })["owner"];
  const given = Array.from({ length: 7 }, () => lead(web));
  expect(
    people.map((who) => given.filter((each) => each === who).length)
  ).toEqual([3, 2, 2]);
  expect(lead(team.named("leads.source", "Fuar"))).toBeNull();
  expect(team.call("dashboard.today")).toMatchObject({
    counts: { ownerlessLeads: 1 },
  });
  team.call("staff.leave", { staff: people[1], leftOn: "2026-12-22" });
  expect([lead(web), lead(web)]).toEqual([people[2], people[0]]);
});

it("S04: the forecast weighs each amount by its stage", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya");
  const deals = [
    ["Görüşüldü", 4_000_000],
    ["Pazarlık", 2_000_000],
    ["Yeni", 1_000_000],
  ] as const;
  for (const [stage, amount] of deals)
    team.opportunity(kaya, ayse, {
      stage: team.named("sales.stage", stage),
      amount,
    });
  const quoted = team.opportunity(kaya, ayse, { amount: 6_000_000 });
  const stage = team.named("sales.stage", "Teklif verildi");
  expect(team.refusal("sales.opportunity.move", { id: quoted, stage })).toBe(
    "WRONG_STATUS"
  );
  team.call("quotes.quote.send", {
    id: team.quote(quoted, [{ unitPrice: 100_000 }]),
  });
  team.call("sales.opportunity.move", { id: quoted, stage });
  expect(team.call("sales.forecast")).toMatchObject({
    amount: 13_000_000,
    weighted: 5_600_000,
  });
  expect(report(team, "funnel")).toHaveLength(4);
  expect(
    team
      .call<{ name: string; count: number }[]>("sales.board")
      .map(({ count, name }) => [name, count])
  ).toEqual([
    ["Yeni", 1],
    ["Görüşüldü", 1],
    ["Teklif verildi", 1],
    ["Pazarlık", 1],
    ["Ertelendi", 0],
  ]);
});

it("S05: a monthly visit is planned once, and a missed one is told", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya");
  team.save("activities.visit-plan", {
    account: kaya,
    owner: ayse,
    frequency: "monthly",
    starts_on: "2026-12-24",
  });
  const visits = (status: string) =>
    team.list("activities.activity", { kind: ["visit"], status: [status] });
  expect(visits("planned")).toHaveLength(1);
  team.startDay();
  expect(visits("planned")).toHaveLength(1);
  team.pass(40);
  team.startDay();
  team.startDay();
  expect(visits("missed")).toHaveLength(1);
  expect(
    team
      .list("activities.activity", { kind: ["task"] })
      .filter(({ subject }) => String(subject).startsWith("Yapılmayan"))
  ).toHaveLength(1);
  expect(report(team, "missed-visits")).toHaveLength(1);
});

it("S06: whom to call for a renewal and after a long silence", () => {
  const team = createTeam("2026-09-18T08:00:00Z");
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya", { owner: ayse });
  const call = team.save("activities.activity", {
    kind: "call",
    subject: "Tanışma",
    account: kaya,
    owner: ayse,
    due_at: "2026-09-18T11:00",
  });
  team.call("activities.activity.complete", { id: call.id, outcome: "Olumlu" });
  team.pass(95);
  team.save("followups.contract-term", {
    account: kaya,
    title: "Bakım",
    starts_on: "2026-02-10",
    ends_on: "2027-02-10",
    notice_days: 60,
  });
  team.startDay();
  const rows = team.list("followups.followup");
  expect(rows.map(({ reason }) => reason).sort()).toEqual([
    "inactive",
    "renewal",
  ]);
  expect(rows.every(({ owner }) => owner === ayse)).toBe(true);
  expect(team.call("followups.scan")).toEqual({ written: 0 });
  expect(team.list("followups.followup")).toHaveLength(2);

  // Calling the customer ends the silence, its task with it.
  const silent = rows.find(({ reason }) => reason === "inactive") as Row;
  team.call("followups.followup.done", { id: silent.id, outcome: "Görüştük" });
  expect(
    team.list("activities.activity", { status: ["planned"] })
  ).toHaveLength(1);
  expect(report(team, "renewals")).toHaveLength(1);
  expect(report(team, "inactive")).toHaveLength(0);
});

it("S07: one customer made of two keeps every opportunity and activity", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const [keep, gone] = ["Kaya Makina", "Kaya Mak."].map((name) =>
    team.customer(name, { phone: "+905321234567" })
  ) as [string, string];
  for (const name of ["Bir", "İki", "Üç"])
    team.opportunity(gone, ayse, { name });
  team.save("activities.activity", {
    kind: "call",
    subject: "Arama",
    account: gone,
    owner: ayse,
    due_at: "2026-12-23T10:00",
  });
  expect(
    team.call<Row[]>("party.duplicates.find", {
      phone: "+905321234567",
      exclude: keep,
    })
  ).toMatchObject([{ id: gone, open_opportunities: 3 }]);
  team.call("party.duplicates.merge", {
    keep,
    merge: gone,
    version: team.get("party.account", gone).version,
  });
  expect(team.list("party.account")).toMatchObject([
    { id: keep, open_opportunities: 3 },
  ]);
  expect(team.list("activities.activity", { account: [keep] })).toHaveLength(1);
});

it("S08: a lost one asks again on its day, one put off comes back", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya");
  const lost = team.opportunity(kaya, ayse, { name: "Kayıp" });
  const later = team.opportunity(kaya, ayse, { name: "Sonra" });
  const rival = team.save("sales.competitor", { name: "Rakip A.Ş." }).id;
  expect(team.refusal("sales.opportunity.lose", { id: lost, reason: "" })).toBe(
    "INVALID"
  );
  team.call("sales.opportunity.lose", {
    id: lost,
    reason: team.named("sales.lost-reason", "Rakip"),
    competitor: rival,
    recontactOn: "2027-01-05",
  });
  expect(report(team, "won-lost")).toMatchObject([
    { reason: "Rakip", competitor: "Rakip A.Ş.", lost: 10_000_000 },
  ]);
  team.call("sales.opportunity.defer", { id: later, reopenOn: "2027-01-05" });
  expect(team.call("sales.forecast")).toMatchObject({ weighted: 0 });

  team.pass(20);
  team.startDay();
  const tasks = () => team.list("activities.activity", { kind: ["task"] });
  expect(tasks()).toHaveLength(2);
  expect(team.get("sales.opportunity", lost)["state"]).toBe("cancelled");
  expect(team.get("sales.opportunity", later)).toMatchObject({
    state: "open",
    stage_name: "Yeni",
  });
  team.pass(1);
  team.startDay();
  expect(tasks()).toHaveLength(2);
});
