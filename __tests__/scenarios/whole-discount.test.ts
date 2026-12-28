import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const QUOTE = "quotes.quote";

/** Three machines of 1.000,00 TL offered to a customer; the prices are kept with four decimals. */
const createOffer = () => {
  const team = createTeam();
  const kaya = team.customer("Kaya", { phone: "0532 111 22 33" });
  const person = team.save("party.contact-person", {
    account: kaya,
    name: "Can Kaya",
  });
  const deal = team.opportunity(kaya, team.person("Ayşe"));
  const id = team.quote(deal, [
    { description: "Kompresör", quantity: 30_000, unitPrice: 10_000_000 },
  ]);
  return {
    ...team,
    kaya,
    person,
    deal,
    id,
    off: (discount: object | null) =>
      team.call(`${QUOTE}.discount`, { id, discount }),
    page: () => team.call<Record<string, unknown>>(`${QUOTE}.open`, { id }),
    print: (output: string) =>
      team.call<{ html: string }>("outputs.render", { output, record: id })
        .html,
  };
};

it("tells the offer and the customer without either being opened", () => {
  const team = createOffer();
  expect(team.list(QUOTE)).toMatchObject([
    {
      account_name: "Kaya",
      account_phone: "+905321112233",
      work: "Kompresör",
      discount: null,
      grand_total: 360_000,
    },
  ]);
  expect(team.list("party.account")).toMatchObject([
    {
      last_quote: "Kompresör",
      open_amount: 10_000_000,
      open_opportunities: 1,
      person: "Can Kaya",
    },
  ]);
  const other = team.customer("Demir");
  expect(team.get("party.account", other)).toMatchObject({
    last_quote: null,
    open_amount: null,
    person: null,
  });
  expect(team.list("sales.opportunity")).toMatchObject([
    { account_phone: "+905321112233" },
  ]);
});

it("takes a rate off the whole quote, counted anew as its lines change", () => {
  const team = createOffer();
  expect(team.off({ rate: 1000 })).toMatchObject({
    discount: 30_000,
    discount_rate: 1000,
    grand_total: 324_000,
  });
  team.write(team.id, [
    { description: "Kompresör", quantity: 60_000, unitPrice: 10_000_000 },
  ]);
  expect(team.page()).toMatchObject({
    wholeDiscount: { rate: 1000 },
    // The line has its own amount; the discount stands under the lines.
    lines: [{ amount: 600_000 }],
    totals: {
      lines: 600_000,
      discount: 0,
      wholeDiscount: 60_000,
      subtotal: 540_000,
      vat: 108_000,
    },
  });
  team.undo();
  team.undo();
  expect(team.page()).toMatchObject({ wholeDiscount: null });
});

it("keeps an amount as it is, never over what the lines come to", () => {
  const team = createOffer();
  expect(() => team.off({ amount: 300_001 })).toThrow(
    /İskonto teklifin tutarını \(3\.000,00 TL\) aşamaz/u
  );
  expect(team.page()).toMatchObject({ wholeDiscount: null });
  for (const bad of [{ amount: -5 }, { rate: 0 }, { rate: 10_001 }])
    expect(
      team.refusal(`${QUOTE}.discount`, { id: team.id, discount: bad })
    ).toBeDefined();
  team.off({ amount: 30_000 });
  expect(() => team.write(team.id, [{ unitPrice: 1_000_000 }])).toThrow(
    /aşamaz/u
  );
  expect(
    team.write(team.id, [{ unitPrice: 20_000_000 }], { discount: null })
  ).toMatchObject({ wholeDiscount: null, totals: { subtotal: 200_000 } });
});

it("counts with a line's own discount for the limit that asks why", () => {
  const team = createOffer();
  team.write(team.id, [{ unitPrice: 10_000_000, discount: 1000 }], {
    discount: { rate: 1000 },
  });
  expect(team.page()).toMatchObject({
    discount: { whole: 1000, highest: 1900 },
    totals: { discount: 10_000, wholeDiscount: 9000, subtotal: 81_000 },
  });
  expect(team.refusal(`${QUOTE}.send`, { id: team.id })).toBe("INVALID");
  team.off({ amount: 9000 });
  expect(team.page()).toMatchObject({ discount: { whole: 1000 } });
});

it("prints what was taken off on the quote and on its order summary", () => {
  const team = createOffer();
  expect(team.print("quote")).not.toContain("İskonto");
  team.off({ rate: 1000 });
  team.call(`${QUOTE}.send`, { id: team.id });
  expect(
    team.refusal(`${QUOTE}.discount`, { id: team.id, discount: null })
  ).toBe("WRONG_STATUS");
  team.call(`${QUOTE}.decide`, { id: team.id, accepted: true });
  for (const output of ["quote", "order-summary"]) {
    const html = team.print(output);
    for (const text of [
      "Ara toplam",
      "İskonto (%10)",
      "300,00 TL",
      "2.700,00 TL",
    ])
      expect(html).toContain(text);
    // Nothing is known of them, so no box stands empty.
    for (const text of ["VERGİ NO", "ADRES", "Satır iskontoları"])
      expect(html).not.toContain(text);
  }
});
