import type { Call } from "../kit";
import type { LineInput } from "@handijitcom/domain-commercial-document";
import { PIECE, PRODUCT_TYPE } from "@handijitcom/engine-sales-crm";

import type { QuoteView } from "../answers";

/** What of a quote is written while it is a draft. */
type QuoteDraft = Pick<
  QuoteView,
  "deliveryTerms" | "note" | "paymentTerms" | "validUntil" | "version"
> & {
  /** The discount of the whole quote; null: none. */
  readonly discount: QuoteView["wholeDiscount"];
  readonly lines: readonly LineInput[];
};

const draftOf = (quote: QuoteView): QuoteDraft => ({
  version: quote.version,
  validUntil: quote.validUntil,
  paymentTerms: quote.paymentTerms,
  deliveryTerms: quote.deliveryTerms,
  note: quote.note,
  discount: quote.wholeDiscount,
  lines: quote.lines.map((line) => ({
    id: line.id,
    item:
      line.product === null ? null : { type: PRODUCT_TYPE, id: line.product },
    description: line.description,
    quantity: line.quantity as never,
    unitCode: line.unit,
    unitPrice: line.unitPrice as never,
    discountRates: line.discount === 0 ? [] : [line.discount as never],
    vatRate: line.vatRate as never,
  })),
});

/** Keeps a draft as a whole; the quote as it is then comes back with its next version. */
const writeDraft = (
  call: Call,
  id: string,
  { lines, ...draft }: QuoteDraft
): Promise<QuoteView> =>
  call<QuoteView>("quotes.quote.write", {
    id,
    ...draft,
    lines: lines.map((line) => ({
      id: line.id ?? null,
      product: line.item?.id ?? null,
      description: line.description ?? "",
      quantity: line.quantity,
      unit: line.unitCode ?? PIECE,
      unitPrice: line.unitPrice ?? 0,
      discount: line.discountRates?.[0] ?? 0,
      vatRate: line.vatRate ?? null,
    })),
  });

export type { QuoteDraft };
export { draftOf, writeDraft };
