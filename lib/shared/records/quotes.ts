import { seriesFields } from "@handijitcom/domain-commercial-document";
import { defineRecord } from "@handijitcom/engine-kit";

import { ACCOUNT_FILTER, ACCOUNT_REF, OWNER, OWNER_FILTER } from "./common";

/** A quote's state on the screens, from domain-commercial-document's quote and today. */
const QUOTE_STATES = Object.freeze([
  { value: "draft", label: "Taslak" },
  { value: "sent", label: "Gönderildi" },
  { value: "expired", label: "Süresi doldu" },
  { value: "accepted", label: "Kabul edildi" },
  { value: "rejected", label: "Reddedildi" },
  { value: "superseded", label: "Yeni sürümü var" },
] as const);
type QuoteState = (typeof QUOTE_STATES)[number]["value"];

/**
 * Teklif (`quotes.quote`): a revision of domain-commercial-document's quote. Its lines are written
 * on its own page (`quotes.quote.write`), so the record is read by the list, the search and the
 * customer's page.
 */
const QUOTE = defineRecord({
  id: "quote",
  module: "quotes",
  class: "main",
  channel: "quotes.quote",
  terms: { one: "quote", many: "quote.plural" },
  fields: {
    number: { kind: "text", label: "No", readOnly: true, search: true },
    revision: { kind: "integer", label: "Sürüm", readOnly: true },
    opportunity: {
      kind: "ref",
      label: { term: "opportunity" },
      record: "opportunity",
      display: "name",
      table: "opportunity_opportunity",
      required: true,
    },
    account: { ...ACCOUNT_REF, readOnly: true },
    owner: { ...OWNER, readOnly: true },
    date: { kind: "date", label: "Tarih", readOnly: true },
    valid_until: { kind: "date", label: "Geçerlilik", readOnly: true },
    account_phone: { kind: "text", label: "Telefon", readOnly: true },
    work: { kind: "text", label: "Teklif edilen", readOnly: true },
    discount: {
      kind: "number",
      label: "İskonto",
      scale: "kurus",
      readOnly: true,
    },
    discount_rate: {
      kind: "number",
      label: "İskonto (%)",
      scale: "pct2",
      readOnly: true,
    },
    subtotal: {
      kind: "number",
      label: "Toplam (KDV hariç)",
      scale: "kurus",
      readOnly: true,
    },
    grand_total: {
      kind: "number",
      label: "Genel toplam",
      scale: "kurus",
      readOnly: true,
    },
    state: {
      kind: "choice",
      label: "Durum",
      options: QUOTE_STATES,
      readOnly: true,
    },
  },
  title: "number",
  list: {
    columns: [
      { field: "account", sortable: false },
      { field: "work", sortable: false },
      { field: "grand_total", sortable: false },
      { field: "discount", sortable: false },
      { field: "state", sortable: false },
      { field: "number", sortable: false },
      { field: "opportunity", sortable: false },
      { field: "date" },
      { field: "valid_until" },
      { field: "account_phone", sortable: false },
      { field: "owner", sortable: false },
    ],
    defaultSort: { field: "date", direction: "desc" },
    filters: [
      { id: "state", label: "Durum", field: "state", kind: "choice" },
      OWNER_FILTER,
      ACCOUNT_FILTER,
      {
        id: "opportunity",
        label: { term: "opportunity" },
        field: "opportunity",
        kind: "ref",
      },
    ],
  },
  import: false,
  export: {
    columns: [
      "number",
      "revision",
      "account",
      "account_phone",
      "opportunity",
      "work",
      "owner",
      "date",
      "valid_until",
      "discount",
      "discount_rate",
      "subtotal",
      "grand_total",
      "state",
    ],
  },
  print: false,
});

/** The documents a series numbers. */
const NUMBERED_DOCUMENTS = Object.freeze([
  { value: "quote", label: "Teklif" },
  { value: "sales_order", label: "Sipariş özeti" },
] as const);

/** Belge serileri (`quotes.series`): the letters each kind of document is numbered under. */
const NUMBER_SERIES = defineRecord({
  id: "series",
  module: "quotes",
  class: "main",
  channel: "quotes.series",
  terms: { one: "series", many: "series.plural" },
  fields: seriesFields({ types: NUMBERED_DOCUMENTS }),
  title: "name",
  list: {
    columns: [
      { field: "prefix" },
      { field: "name" },
      { field: "document_type", sortable: false },
      { field: "is_default", sortable: false },
    ],
    defaultSort: { field: "prefix", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

/** What a line's catalog card is, as the document refers to it. */
const PRODUCT_TYPE = "product.product";

/** A quote's line as its page shows and changes it; prices and amounts are without VAT. */
type QuoteLine = {
  readonly id: string;
  readonly product: string | null;
  readonly description: string;
  /** `Qty4`. */
  readonly quantity: number;
  /** GİB's unit code. */
  readonly unit: string;
  /** `Price4`. */
  readonly unitPrice: number;
  /** `Pct2`. */
  readonly discount: number;
  readonly vatRate: number;
  /** After its own discount, in kuruş; the discount of the whole quote stands in the totals. */
  readonly amount: number;
};

const WHOLE = 10_000;
/** What a line's own discount and the whole quote's come to together, in `Pct2`. */
const discountTogether = (line: number, whole: number): number =>
  line + Math.round(((WHOLE - line) * whole) / WHOLE);

export type { QuoteLine, QuoteState };
export {
  discountTogether,
  NUMBER_SERIES,
  NUMBERED_DOCUMENTS,
  PRODUCT_TYPE,
  QUOTE,
  QUOTE_STATES,
};
