import type { DocumentChoiceRules } from "@handijitcom/doc-template";

type OutputCode = "account-card" | "agenda" | "order-summary" | "quote";

/** Each output's name, on screen and as a file, by the code a page asks for it with. */
const OUTPUT_NAMES: Readonly<
  Record<OutputCode, string> & Record<string, string>
> = Object.freeze({
  quote: "Teklif",
  "order-summary": "Sipariş özeti",
  "account-card": "Müşteri özeti",
  agenda: "Ajanda",
});

/**
 * What each paper does with the company's document choices (Ayarlar, ORTAK section 15); unsaid, the
 * logo, the phone and the note are the company's to choose and the rest is always printed. The VAT
 * stands in the totals only: nothing to choose.
 */
const DOCUMENT_RULES: Readonly<
  Partial<Record<OutputCode, DocumentChoiceRules>>
> = Object.freeze({
  quote: { signs: "on" },
  "order-summary": {},
});

export type { OutputCode };
export { DOCUMENT_RULES, OUTPUT_NAMES };
