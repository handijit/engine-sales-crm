import type { QuoteRow } from "../answers";

type Quote = Pick<QuoteRow, "number" | "revision">;

const revised = (name: string, revision: number): string =>
  revision > 1 ? `${name}, sürüm ${String(revision)}` : name;

/** A quote's number as every list writes it; its page's title holds the same words. */
const quoteNo = ({ number, revision }: Quote): string =>
  number === null ? "Taslak" : revised(number, revision);

const quoteTitle = ({ number, revision }: Quote): string =>
  revised(number === null ? "Taslak teklif" : `Teklif ${number}`, revision);

export { quoteNo, quoteTitle };
