import { expect, it } from "vitest";

import { quoteNo, quoteTitle } from "../../lib/react/parts/quote-name";

it("names a quote in its page's title as in the lists", () => {
  for (const revision of [1, 2]) {
    const quote = { number: "TKL2026000000004", revision };
    expect(quoteTitle(quote)).toBe(`Teklif ${quoteNo(quote)}`);
  }
  expect(quoteNo({ number: "TKL2026000000004", revision: 2 })).toBe(
    "TKL2026000000004, sürüm 2"
  );
  const draft = { number: null, revision: 1 };
  expect([quoteNo(draft), quoteTitle(draft)]).toEqual([
    "Taslak",
    "Taslak teklif",
  ]);
});
