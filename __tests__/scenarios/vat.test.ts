// The VAT of a quote's line: the card's rate, else its group's, else the company's (Ayarlar › Firma),
// read when the line is written.
import { VAT_RATE_SETTING } from "@handijitcom/app-kit";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

type Quote = {
  readonly version: number;
  readonly validUntil: string;
  readonly lines: readonly { readonly vatRate: number }[];
};

const createShop = () => {
  const team = createTeam();
  const customer = team.customer("Deniz");
  const seller = team.person("Ada");
  const card = (name: string, more: object = {}): string =>
    team.save("catalog.product", {
      name,
      kind: "stock",
      unit: "adet",
      sale_price: 1_000_000,
      ...more,
    }).id;
  const write = (
    quote: string,
    products: readonly (string | null)[]
  ): Quote => {
    const { validUntil, version } = team.call<Quote>("quotes.quote.open", {
      id: quote,
    });
    return team.call<Quote>("quotes.quote.write", {
      id: quote,
      version,
      validUntil,
      lines: products.map((product) => ({
        product,
        description: "Satır",
        quantity: 10_000,
        unitPrice: 1_000_000,
      })),
    });
  };
  const ratesOf = ({ lines }: Quote): number[] =>
    lines.map(({ vatRate }) => vatRate);
  const open = (): string =>
    team.save("quotes.quote", {
      opportunity: team.opportunity(customer, seller),
    }).id;
  return { card, open, ratesOf, team, write };
};

it("asks a card for no rate and gives its line the company's", () => {
  const { card, open, ratesOf, team, write } = createShop();
  const plain = card("Vana");
  expect(team.get("catalog.product", plain)).toMatchObject({
    vat_rate: null,
    vat: { sale: { rate: 2000, source: "company" } },
  });
  // 0 % is a rate of its own, not an empty one.
  const quote = open();
  const cards = [plain, card("Kitap", { vat_rate: 0 }), null];
  expect(ratesOf(write(quote, cards))).toEqual([2000, 0, 2000]);

  team.call("core.settings.save", {
    key: VAT_RATE_SETTING,
    value: 1000,
  });
  // What is written keeps its rate; a new line takes today's.
  expect(ratesOf(team.call<Quote>("quotes.quote.open", { id: quote }))).toEqual(
    [2000, 0, 2000]
  );
  expect(ratesOf(write(open(), cards))).toEqual([1000, 0, 1000]);
});

it("always has a rate for the company: neither an empty nor an impossible one is kept", () => {
  const { team } = createShop();
  for (const value of [null, -1, 10_001])
    expect(
      team.refusal("core.settings.save", { key: VAT_RATE_SETTING, value })
    ).toBe("INVALID");
});
