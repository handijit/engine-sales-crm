import { PRODUCT_FIELDS } from "@handijitcom/domain-product";
import { defineRecord } from "@handijitcom/engine-kit";

/** The units a service is sold in, beside those of domain-product's cards. */
const TIME_UNITS = Object.freeze([
  { value: "saat", label: "Saat" },
  { value: "gün", label: "Gün" },
  { value: "ay", label: "Ay" },
  { value: "yıl", label: "Yıl" },
] as const);

const PRODUCT_KINDS = Object.freeze([
  { value: "stock", label: "Ürün" },
  { value: "service", label: "Hizmet" },
] as const);

/** Ürün ve hizmet (`catalog.product`): what a quote's line is picked from, its price without VAT. */
const PRODUCT = defineRecord({
  id: "product",
  module: "catalog",
  class: "main",
  channel: "catalog.product",
  terms: { one: "product", many: "product.plural" },
  fields: {
    code: {
      ...PRODUCT_FIELDS.code,
      label: "Kod",
      help: "Boş bırakırsanız sıradaki kod verilir.",
    },
    name: PRODUCT_FIELDS.name,
    kind: {
      kind: "choice",
      label: "Tür",
      required: true,
      default: "stock",
      options: PRODUCT_KINDS,
    },
    group: { ...PRODUCT_FIELDS.group, record: "product_group" },
    unit: {
      ...PRODUCT_FIELDS.unit,
      options: [...PRODUCT_FIELDS.unit.options, ...TIME_UNITS],
    },
    sale_price: {
      ...PRODUCT_FIELDS.sale_price,
      label: "Liste fiyatı (KDV hariç)",
    },
    vat_rate: PRODUCT_FIELDS.vat_rate,
  },
  title: "name",
  list: {
    columns: [
      { field: "code" },
      { field: "name" },
      { field: "group", sortable: false, priority: 1 },
      { field: "sale_price", sortable: false },
      { field: "vat_rate", sortable: false, priority: 2 },
    ],
    defaultSort: { field: "name", direction: "asc" },
    filters: [
      { id: "kind", label: "Tür", field: "kind", kind: "choice" },
      { id: "group", label: "Grup", field: "group", kind: "ref" },
    ],
  },
  import: {
    key: "code",
    headers: {
      code: ["kod", "ürün kodu", "stok kodu"],
      name: ["ürün", "ürün adı", "hizmet", "ad"],
      kind: ["tür"],
      group: ["grup", "ürün grubu", "kategori"],
      unit: ["birim"],
      sale_price: ["fiyat", "liste fiyatı", "satış fiyatı", "birim fiyat"],
      vat_rate: ["kdv", "kdv oranı"],
    },
  },
  export: {
    columns: [
      "code",
      "name",
      "kind",
      "group",
      "unit",
      "sale_price",
      "vat_rate",
    ],
  },
  print: false,
});

/** Ürün grubu (`catalog.group`): what a goal and a report are split by. */
const PRODUCT_GROUP = defineRecord({
  id: "product_group",
  module: "catalog",
  class: "main",
  channel: "catalog.group",
  terms: { one: "productGroup", many: "productGroup.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      search: true,
      maxLength: 120,
    },
  },
  title: "name",
  list: {
    columns: [{ field: "name" }],
    defaultSort: { field: "name", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

export { PRODUCT, PRODUCT_GROUP, PRODUCT_KINDS, TIME_UNITS };
