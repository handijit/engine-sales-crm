// What is printed and what Ctrl+K finds.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Row } from "../support/sales";

type Printed = { readonly html: string; readonly title: string };

const createPrinted = () => {
  const team = createTeam();
  const ayse = team.person("Ayşe Demir");
  const kaya = team.customer("Kaya Makina", {
    owner: ayse,
    phone: "+902241112233",
    district: "Nilüfer",
    city: "Bursa",
  });
  const people = [
    { name: "Can Kaya", role: "decision_maker" },
    { name: "Ece Kaya", role: null },
  ].map(
    (person) =>
      team.save("party.contact-person", { account: kaya, ...person }).id
  );
  const deal = team.opportunity(kaya, ayse, { name: "Hava hattı", people });
  const print = (output: string, record: string, params?: object): Printed =>
    team.call<Printed>("outputs.render", {
      output,
      record,
      ...(params === undefined ? {} : { params }),
    });
  return { ...team, ayse, kaya, deal, print };
};

it("prints a quote, and a sent one always as it was sent", () => {
  const team = createPrinted();
  const id = team.quote(team.deal, [
    { description: "Kompresör", unitPrice: 100_000_000 },
  ]);
  expect(
    team.refusal("outputs.render", { output: "quote", record: "yok" })
  ).toBe("NOT_FOUND");
  expect(
    team.refusal("outputs.render", { output: "order-summary", record: id })
  ).toBe("WRONG_STATUS");
  expect(team.print("quote", id).html).toContain("Taslak");
  team.write(
    id,
    [{ description: "Kompresör", unitPrice: 100_000_000, discount: 500 }],
    {
      paymentTerms: "Peşin",
      deliveryTerms: "3 hafta",
      note: "Montaj dahil",
    }
  );
  team.call("quotes.quote.send", { id });
  const sent = team.print("quote", id).html;
  for (const text of [
    "Kompresör",
    "Can Kaya",
    "Peşin",
    "3 hafta",
    "Montaj dahil",
    "Nilüfer, Bursa",
  ])
    expect(sent).toContain(text);
  team.change("party.account", team.kaya, { name: "Kaya A.Ş." });
  expect(team.print("quote", id).html).toBe(sent);
  team.call("quotes.quote.decide", { id, accepted: true });
  expect(team.print("order-summary", id).html).toMatch(/SIP2026/u);
});

it("goes without VAT from the line to the paper and to what the opportunity won", () => {
  const team = createPrinted();
  // 2 x 184.000,00 with 18 % off.
  const id = team.quote(team.deal, [
    { quantity: 20_000, unitPrice: 1_840_000_000, discount: 1800 },
  ]);
  const opened = team.call<{
    lines: readonly Row[];
    totals: Readonly<Record<string, number>>;
  }>("quotes.quote.open", { id });
  expect(opened.lines[0]).toMatchObject({ amount: 30_176_000 });
  expect(opened.totals).toMatchObject({ subtotal: 30_176_000 });
  team.call("quotes.quote.send", { id, reason: "Yıl sonu indirimi" });
  const { html } = team.print("quote", id);
  const cells = (row: RegExp): readonly string[] =>
    [...(row.exec(html)?.[0] ?? "").matchAll(/<td[^>]*>([^<]*)<\/td>/gu)].map(
      ([, text = ""]) => text
    );
  expect(html).toContain("Tutar (KDV hariç)");
  expect(cells(/<tr><td>1<\/td>.*?<\/tr>/u).at(-1)).toBe("301.760,00 TL");
  expect(cells(/<tr><td>Toplam \(KDV hariç\).*?<\/tr>/u).at(-1)).toBe(
    "301.760,00 TL"
  );
  expect(cells(/<tr><td>KDV<\/td>.*?<\/tr>/u).at(-1)).toBe("60.352,00 TL");
  expect(cells(/<tr><td>Genel toplam.*?<\/tr>/u).at(-1)).toBe("362.112,00 TL");
  team.call("quotes.quote.decide", { id, accepted: true });
  expect(team.get("sales.opportunity", team.deal)).toMatchObject({
    state: "done",
    won_amount: 30_176_000,
  });
});

it("prints a quote that names nobody, in a unit of its own", () => {
  const team = createPrinted();
  const deal = team.opportunity(team.kaya, team.ayse, { name: "Boru" });
  const id = team.quote(deal, [{ unitPrice: 100_000 }]);
  team.write(id, [{ unit: "KMT", unitPrice: 100_000 }]);
  const { html } = team.print("quote", id);
  expect(html).toContain("KMT");
  expect(html).not.toContain("Can Kaya");
});

it("prints a customer's card with their people, opportunities and talks", () => {
  const team = createPrinted();
  const call = team.save("activities.activity", {
    kind: "call",
    subject: "Tanışma",
    account: team.kaya,
    owner: team.ayse,
    due_at: "2026-12-22T11:00",
  }).id;
  team.call("activities.activity.complete", { id: call, outcome: "Olumlu" });
  const { html } = team.print("account-card", team.kaya);
  for (const text of [
    "Kaya Makina",
    "Can Kaya",
    "Karar verici",
    "Hava hattı",
    "Tanışma",
    "Arama",
  ])
    expect(html).toContain(text);
  expect(
    team.refusal("outputs.render", { output: "account-card", record: "yok" })
  ).toBe("NOT_FOUND");
});

it("prints the agenda of a day or a week, everybody's or one person's", () => {
  const team = createPrinted();
  const lead = team.save("leads.lead", {
    company_name: "Demir Ltd.",
    source: team.named("leads.source", "Web"),
  }).id;
  const plan = (subject: string, about: object, due_at: string) =>
    team.save("activities.activity", {
      kind: "task",
      subject,
      due_at,
      ...about,
    });
  plan("Numune", { account: team.kaya, owner: team.ayse }, "2026-12-22T14:00");
  plan("Broşür", { lead, owner: team.person("Veli") }, "2026-12-24T14:00");
  const day = team.print("agenda", "2026-12-22");
  expect(day.html).toContain("Numune");
  expect(day.html).not.toContain("Broşür");
  const week = team.print("agenda", "2026-12-22", { to: "2026-12-28" });
  expect(week.html).toContain("Demir Ltd.");
  expect(
    team.print("agenda", "2026-12-22", { to: "2026-12-28", owner: team.ayse })
      .html
  ).not.toContain("Demir Ltd.");
});

it("finds everything by its name, a person at their customer", () => {
  const team = createPrinted();
  team.save("leads.lead", {
    company_name: "Kaya Yapı",
    source: team.named("leads.source", "Web"),
  });
  team.save("catalog.product", {
    name: "Kaya matkabı",
    kind: "stock",
    unit: "adet",
    vat_rate: 2000,
  });
  team.quote(team.deal, [{ unitPrice: 100_000 }]);
  const hits = team.call<
    (Row & { kind: string; title: string; subtitle: string })[]
  >("shell.search", { text: "kaya" });
  expect(new Set(hits.map(({ kind }) => kind))).toEqual(
    new Set([
      "account",
      "contact_person",
      "lead",
      "opportunity",
      "product",
      "quote",
    ])
  );
  expect(hits.find(({ title }) => title === "Can Kaya")?.id).toBe(team.kaya);
  expect(hits.find(({ kind }) => kind === "quote")).toMatchObject({
    title: "Taslak teklif",
    subtitle: "Kaya Makina · Hava hattı",
  });
});

/** The customer's people: whoever calls is one of them. */
const PEOPLE = ["contact_person", "contact_person"];
it.each([
  ["the phone as it is typed", "0224 111", ["account", ...PEOPLE]],
  ["the phone's last digits", "2233", ["account", ...PEOPLE]],
  ["what the customer is in", "konveyör", ["account"]],
  ["words of the customer and the opportunity", "kaya hava", ["opportunity"]],
  ["signs alone", "...", []],
])("finds a customer or an opportunity by %s", (_name, text, kinds) => {
  const team = createPrinted();
  team.customer("Demir Ltd.", { sector: "Konveyör bant" });
  expect(
    team
      .call<{ kind: string }[]>("shell.search", { text })
      .map(({ kind }) => kind)
  ).toEqual(kinds);
});
