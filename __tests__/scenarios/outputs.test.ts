// What is printed and what Ctrl+K finds.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Row } from "../support/sales";

type Printed = {
  readonly html: string;
  readonly title: string;
  readonly fileName: {
    readonly of: string | null;
    readonly document: string;
    readonly detail: string;
  };
};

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

it("names a paper's file after whose it is, which paper it is and its number or days", () => {
  const team = createPrinted();
  const file = (output: string, record: string, params?: object) => {
    const { detail, document, of } = team.print(
      output,
      record,
      params
    ).fileName;
    return [of, document, detail];
  };
  const id = team.quote(team.deal, [{ unitPrice: 1_000_000 }]);
  expect(file("quote", id)).toEqual(["Kaya Makina", "Teklif", "taslak"]);
  team.call("quotes.quote.send", { id });
  team.change("party.account", team.kaya, { name: "Kaya A.Ş." });
  const { number } = team.get("quotes.quote", id);
  // A sent one keeps its first name, as its paper does.
  expect(file("quote", id)).toEqual(["Kaya Makina", "Teklif", number]);
  const next = team.call<Row>("quotes.quote.newRevision", { id }).id;
  expect(file("quote", next)[2]).toBe("taslak sürüm 2");
  team.call("quotes.quote.send", { id: next });
  // Not saved over the one before.
  expect(file("quote", next)[2]).toMatch(/^TKL2026\d+ sürüm 2$/u);
  team.call("quotes.quote.decide", { id: next, accepted: true });
  expect(file("order-summary", next)[2]).toMatch(/^SIP2026/u);
  expect(file("account-card", team.kaya)).toEqual([
    "Kaya A.Ş.",
    "Müşteri özeti",
    "2026-12-22",
  ]);
  expect(file("agenda", "2026-12-22")).toEqual([null, "Ajanda", "2026-12-22"]);
  expect(
    file("agenda", "2026-12-22", { to: "2026-12-28", owner: team.ayse })
  ).toEqual(["Ayşe Demir", "Ajanda", "2026-12-22 2026-12-28"]);
});

it("tells the customer where to pay, on the quote and the order only, once the company has an account", () => {
  const team = createPrinted();
  const papers = (id: string): string[] =>
    (["quote", "order-summary"] as const).map(
      (output) => team.print(output, id).html
    );
  const accepted = (): string => {
    const id = team.quote(
      team.opportunity(team.kaya, team.ayse, { name: "İş" }),
      [{ unitPrice: 1_000_000 }]
    );
    team.call("quotes.quote.send", { id });
    team.call("quotes.quote.decide", { id, accepted: true });
    return id;
  };
  const before = accepted();
  for (const html of papers(before)) expect(html).not.toContain("ÖDEME İÇİN");
  team.call("core.settings.save", {
    key: "company.bank_accounts",
    value: [
      { bank: "Ziraat", iban: "TR330006100519786457841326", isShown: true },
    ],
  });
  for (const html of papers(accepted())) {
    expect(html).toContain("ÖDEME İÇİN");
    expect(html.replace(/<[^>]+>|\s/gu, "")).toContain(
      "TR330006100519786457841326"
    );
  }
  // What was printed before stays as it was, and an inner paper asks for no money.
  for (const html of [
    ...papers(before),
    team.print("account-card", team.kaya).html,
    team.print("agenda", "2026-12-22").html,
  ])
    expect(html).not.toContain("ÖDEME İÇİN");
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
  // The VAT stands under the lines only.
  expect(/<thead>.*?<\/thead>/su.exec(html)?.[0]).not.toContain(">KDV<");
  expect(cells(/<tr><td>1<\/td>.*?<\/tr>/u).at(-1)).toBe("301.760,00 TL");
  expect(cells(/<tr><td>Toplam \(KDV hariç\).*?<\/tr>/u).at(-1)).toBe(
    "301.760,00 TL"
  );
  expect(cells(/<tr><td>KDV %20<\/td>.*?<\/tr>/u).at(-1)).toBe("60.352,00 TL");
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

it("prints what is late apart from the days the paper is about", () => {
  const team = createPrinted();
  const plan = (subject: string, due_at: string) =>
    team.save("activities.activity", {
      kind: "task",
      subject,
      due_at,
      account: team.kaya,
      owner: team.ayse,
    });
  plan("Bugünkü iş", "2026-12-22T14:00");
  const week = { to: "2026-12-27" };
  expect(team.print("agenda", "2026-12-22", week).html).not.toContain(
    "GECİKEN"
  );
  plan("Eski iş", "2026-12-21T10:00");
  const parts = team
    .print("agenda", "2026-12-22", week)
    .html.split(/GECİKEN|BU HAFTA/u);
  expect(parts).toHaveLength(3);
  expect(parts[1]).toContain("Eski iş");
  expect(parts[1]).not.toContain("Bugünkü iş");
  expect(parts[2]).toContain("Bugünkü iş");
  expect(parts[2]).not.toContain("Eski iş");
  expect(team.print("agenda", "2026-12-22").html).toContain("GÜNÜN İŞLERİ");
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

it("shows every discount, so that a line and the paper add up for who reads them", () => {
  const team = createPrinted();
  // Rates that leave odd kuruş, a line without one, a whole one and a part of a unit.
  const id = team.quote(team.deal, [
    { quantity: 30_000, unitPrice: 3_333_333, discount: 1250 },
    { quantity: 12_500, unitPrice: 1_999_900, discount: 333 },
    { quantity: 20_000, unitPrice: 5_000_000 },
    { quantity: 10_000, unitPrice: 1_000_000, discount: 10_000 },
  ]);
  team.call("quotes.quote.send", { id, reason: "Deneme" });
  const { html } = team.print("quote", id);
  /** "1.234,56 TL" or "3 adet" as a number. */
  const number = (text = ""): number =>
    Number(
      (/[\d.]+(?:,\d+)?/u.exec(text)?.[0] ?? "0")
        .replaceAll(".", "")
        .replace(",", ".")
    );
  const cells = (row: string): string[] =>
    [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gu)].map(([, text = ""]) => text);
  const rows = [...html.matchAll(/<tr><td>\d+<\/td>.*?<\/tr>/gu)].map(([row]) =>
    cells(row)
  );
  expect(rows).toHaveLength(4);
  let gross = 0;
  let net = 0;
  for (const [, , quantity, price, discount = "", amount] of rows) {
    const whole = Math.round(number(quantity) * number(price) * 100) / 100;
    const off = discount.includes("<br>")
      ? number(discount.split("<br>")[1])
      : 0;
    expect(whole - off).toBeCloseTo(number(amount), 2);
    gross += whole;
    net += number(amount);
  }
  const total = (name: string): number =>
    number(
      cells(
        new RegExp(
          `<tr><td>${name.replace(/[()]/gu, "\\$&")}</td>.*?</tr>`,
          "u"
        ).exec(html)?.[0] ?? ""
      )[1]
    );
  expect(total("Mal / hizmet toplamı")).toBeCloseTo(gross, 2);
  expect(total("Mal / hizmet toplamı") - total("İskonto")).toBeCloseTo(net, 2);
  expect(total("Toplam (KDV hariç)")).toBeCloseTo(net, 2);
  expect(total("Toplam (KDV hariç)") + total("KDV %20")).toBeCloseTo(
    total("Genel toplam"),
    2
  );
});

it("takes a discount as a line's rate alone, never as an amount or under the lines", () => {
  const team = createPrinted();
  const id = team.quote(team.deal, [{ unitPrice: 1_000_000 }]);
  const opened = team.write(
    id,
    [{ unitPrice: 1_000_000, discountAmount: 500 } as never],
    { documentDiscount: { amount: 500 } }
  );
  expect(opened["totals"]).toMatchObject({ discount: 0, subtotal: 10_000 });
});

it("names every paper on its letterhead and keeps every amount on the right", () => {
  const team = createPrinted();
  const id = team.quote(team.deal, [{ unitPrice: 1_000_000 }]);
  team.call("quotes.quote.send", { id });
  team.call("quotes.quote.decide", { id, accepted: true });
  team.opportunity(team.kaya, team.ayse, { name: "İkinci iş", amount: 5000 });
  for (const [output, record, title] of [
    ["quote", id, "TEKLİF"],
    ["order-summary", id, "SİPARİŞ ÖZETİ"],
    ["account-card", team.kaya, "MÜŞTERİ ÖZETİ"],
    ["agenda", "2026-12-22", "AJANDA"],
  ] as const) {
    const { html } = team.print(output, record);
    expect(html).toContain(`<div class="hd-letterhead__title">${title}</div>`);
    for (const [cell] of html.matchAll(/<td[^>]*>[^<]* TL<\/td>/gu))
      expect(cell).toContain('class="num"');
  }
});

it("prints a lead's own phone in the agenda, with room to write beside it", () => {
  const team = createPrinted();
  const { id } = team.save("leads.lead", {
    company_name: "Kristal Buz",
    phone: "0555 000 40 01",
    source: team.named("leads.source", "Fuar"),
    owner: team.ayse,
  });
  team.save("activities.activity", {
    kind: "call",
    subject: "İlk arama",
    lead: id,
    owner: team.ayse,
    due_at: "2026-12-22T15:00",
  });
  const { html } = team.print("agenda", "2026-12-22");
  expect(html).toMatch(/Kristal Buz<\/td><td>0555 000 40 01/u);
  expect(html).toContain('<th style="width: 24%">Not</th>');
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
