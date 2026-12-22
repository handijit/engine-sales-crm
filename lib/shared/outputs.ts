type OutputCode = "account-card" | "agenda" | "order-summary" | "quote";

/** Each output's name, on screen and as a file, by the code a page asks for it with. */
const OUTPUT_NAMES: Readonly<
  Record<OutputCode, string> & Record<string, string>
> = Object.freeze({
  quote: "Teklif",
  "order-summary": "Sipariş özeti",
  "account-card": "Müşteri kartı",
  agenda: "Ajanda",
});

export type { OutputCode };
export { OUTPUT_NAMES };
