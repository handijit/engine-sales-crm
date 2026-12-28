import { contactFields, contactFilters } from "@handijitcom/domain-party";
import { defineRecord } from "@handijitcom/engine-kit";
import type { FieldMap } from "@handijitcom/engine-kit";

import { CONTACT_ROLES } from "../lists";
import { ACCOUNT_FILTER, ACCOUNT_REF, OWNER, OWNER_FILTER } from "./common";

const ACCOUNT_KINDS = Object.freeze([
  { value: "company", label: "Firma" },
  { value: "person", label: "Kişi" },
] as const);

/** This program keeps no money (engine document, Kapsam). */
const MONEY: readonly string[] = ["balance", "overdue"];
// The card's fields are domain-party's.
const CARD = Object.fromEntries(
  Object.entries(
    contactFields({
      kinds: ACCOUNT_KINDS,
      opening: "none",
      parent: "account",
      tags: "tag",
    })
  ).filter(([field]) => !MONEY.includes(field))
) as FieldMap;

const ACCOUNT_FIELDS: FieldMap = {
  ...CARD,
  sector: { kind: "text", label: "Sektör", maxLength: 100 },
  owner: OWNER,
  open_opportunities: {
    kind: "integer",
    label: "Açık fırsat",
    readOnly: true,
  },
  last_contact: { kind: "date", label: "Son temas", readOnly: true },
  open_amount: {
    kind: "number",
    label: "Açık fırsat tutarı",
    scale: "kurus",
    readOnly: true,
  },
  last_quote: { kind: "text", label: "Son teklif", readOnly: true },
  person: { kind: "text", label: "Yetkili", readOnly: true },
};

/** Müşteri (`party.account`): domain-party's card and account; the record's id is the account's. */
const ACCOUNT = defineRecord({
  id: "account",
  module: "party",
  class: "main",
  channel: "party.account",
  terms: { one: "account", many: "account.plural" },
  fields: ACCOUNT_FIELDS,
  title: "name",
  list: {
    columns: [
      { field: "name" },
      { field: "last_quote", sortable: false },
      { field: "open_amount", sortable: false },
      { field: "open_opportunities", sortable: false },
      { field: "last_contact", sortable: false },
      { field: "phone", sortable: false },
      { field: "person", sortable: false },
      { field: "owner", sortable: false },
      { field: "city", sortable: false },
      { field: "sector", sortable: false },
      { field: "tags", sortable: false },
    ],
    defaultSort: { field: "name", direction: "asc" },
    filters: [
      OWNER_FILTER,
      ...contactFilters(["kind", "tag"]),
      {
        id: "last-contact",
        label: "Son temas",
        field: "last_contact",
        kind: "date-range",
      },
    ],
  },
  import: {
    duplicates: ["phone", "email", "tax_number"],
    headers: {
      name: ["müşteri", "müşteri adı", "firma", "firma adı", "ad", "unvan"],
      phone: ["telefon", "tel", "cep"],
      email: ["e-posta", "eposta", "mail"],
      tax_number: ["vergi no", "vkn", "tckn", "vergi numarası"],
      owner: ["sorumlu", "satışçı", "temsilci"],
      sector: ["sektör"],
      city: ["il", "şehir"],
      district: ["ilçe"],
    },
  },
  export: {
    columns: [
      "name",
      "kind",
      "owner",
      "phone",
      "email",
      "tax_number",
      "tax_office",
      "address",
      "district",
      "city",
      "sector",
      "source",
      "tags",
      "open_opportunities",
      "open_amount",
      "last_quote",
      "last_contact",
    ],
  },
  print: false,
});

/** Yetkili (`party.contact-person`): a person of a customer and what they are in a purchase. */
const CONTACT_PERSON = defineRecord({
  id: "contact_person",
  module: "party",
  class: "main",
  channel: "party.contact-person",
  terms: { one: "contactPerson", many: "contactPerson.plural" },
  fields: {
    account: { ...ACCOUNT_REF, required: true },
    name: {
      kind: "text",
      label: "Ad soyad",
      required: true,
      search: true,
      maxLength: 200,
    },
    title: { kind: "text", label: "Görev", maxLength: 100, search: true },
    role: {
      kind: "choice",
      label: "Satın almadaki rolü",
      options: CONTACT_ROLES,
    },
    phone: { kind: "phone", label: "Telefon", search: true },
    email: { kind: "email", label: "E-posta", search: true },
    starts_on: { kind: "date", label: "Başlangıç" },
    ends_on: {
      kind: "date",
      label: "Ayrılış",
      help: "Firmadan ayrıldıysa yazın; geçmişi kalır.",
    },
  },
  title: "name",
  rules: ({ starts_on, ends_on }) =>
    typeof starts_on === "string" &&
    typeof ends_on === "string" &&
    ends_on < starts_on
      ? [{ field: "ends_on", message: "Ayrılış başlangıçtan önce olamaz." }]
      : [],
  list: {
    columns: [
      { field: "name" },
      { field: "account", sortable: false },
      { field: "title", sortable: false, priority: 1 },
      { field: "role", sortable: false },
      { field: "phone", sortable: false },
    ],
    defaultSort: { field: "name", direction: "asc" },
    filters: [
      ACCOUNT_FILTER,
      {
        id: "role",
        label: "Satın almadaki rolü",
        field: "role",
        kind: "choice",
      },
    ],
  },
  import: {
    duplicates: ["phone", "email"],
    headers: {
      account: ["müşteri", "firma"],
      name: ["yetkili", "ad soyad", "ad", "isim"],
      title: ["görev", "unvan"],
      phone: ["telefon", "cep"],
      email: ["e-posta", "eposta", "mail"],
    },
  },
  export: {
    columns: [
      "name",
      "account",
      "title",
      "role",
      "phone",
      "email",
      "starts_on",
      "ends_on",
    ],
  },
  print: false,
});

const TAG_TONES = Object.freeze([
  { value: "neutral", label: "Gri" },
  { value: "ink", label: "Koyu" },
  { value: "danger", label: "Kırmızı" },
  { value: "info", label: "Mavi" },
] as const);

/** Etiket (`party.tag`): domain-party's tag of a card. */
const TAG = defineRecord({
  id: "tag",
  module: "party",
  class: "main",
  channel: "party.tag",
  terms: { one: "tag", many: "tag.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      search: true,
      maxLength: 60,
    },
    tone: {
      kind: "choice",
      label: "Renk",
      default: "neutral",
      options: TAG_TONES,
    },
  },
  title: "name",
  list: {
    columns: [{ field: "name" }, { field: "tone", sortable: false }],
    defaultSort: { field: "name", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

export { ACCOUNT, ACCOUNT_KINDS, CONTACT_PERSON, TAG, TAG_TONES };
