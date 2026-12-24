import { defineRecord } from "@handijitcom/engine-kit";

import { LEAD_STATUSES } from "../lists";
import { OWNER, OWNER_FILTER } from "./common";

const SOURCE_REF = {
  kind: "ref",
  label: "Nereden geldi",
  record: "lead_source",
  display: "name",
  table: "crm_lead_source",
} as const;

/** Geliş yolu (`leads.source`). */
const LEAD_SOURCE = defineRecord({
  id: "lead_source",
  module: "leads",
  class: "main",
  channel: "leads.source",
  terms: { one: "leadSource", many: "leadSource.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      search: true,
      maxLength: 80,
    },
    active: {
      kind: "boolean",
      label: "Kullanımda",
      default: true,
      help: "Kapalıysa yeni adayda sunulmaz.",
    },
    lead_count: { kind: "integer", label: "Aday", readOnly: true },
  },
  title: "name",
  unique: [["name"]],
  list: {
    columns: [
      { field: "name" },
      { field: "lead_count", sortable: false },
      { field: "active", sortable: false },
    ],
    defaultSort: { field: "name", direction: "asc" },
    filters: [
      { id: "active", label: "Kullanımda", field: "active", kind: "boolean" },
    ],
  },
  import: false,
  export: false,
  print: false,
});

/** Aday (`leads.lead`). */
const LEAD = defineRecord({
  id: "lead",
  module: "leads",
  class: "main",
  channel: "leads.lead",
  terms: { one: "lead", many: "lead.plural" },
  fields: {
    code: { kind: "text", label: "No", readOnly: true, search: true },
    name: { kind: "text", label: "Ad", readOnly: true },
    company_name: {
      kind: "text",
      label: "Firma",
      maxLength: 200,
      search: true,
    },
    person_name: {
      kind: "text",
      label: "Kişi",
      maxLength: 200,
      search: true,
    },
    phone: { kind: "phone", label: "Telefon", search: true },
    email: { kind: "email", label: "E-posta", search: true },
    source: { ...SOURCE_REF, required: true },
    interest: {
      kind: "text",
      label: "İlgilendiği konu",
      multiline: true,
      maxLength: 1000,
    },
    owner: {
      ...OWNER,
      help: "Boş bırakırsanız atama kuralı sıradaki kişiye verir.",
    },
    received_at: { kind: "instant", label: "Alındı", readOnly: true },
    first_contact_due_at: {
      kind: "instant",
      label: "İlk temas için son zaman",
      readOnly: true,
    },
    first_contact_at: { kind: "instant", label: "İlk temas", readOnly: true },
    is_late: { kind: "boolean", label: "Süresi geçti", readOnly: true },
    is_unowned: { kind: "boolean", label: "Sorumlusuz", readOnly: true },
    status: {
      kind: "choice",
      label: "Durum",
      options: LEAD_STATUSES,
      readOnly: true,
    },
    disqualify_reason: {
      kind: "text",
      label: "Elenme nedeni",
      readOnly: true,
    },
    account_id: { kind: "text", label: "Müşterisi", readOnly: true },
    opportunity_id: { kind: "text", label: "Fırsatı", readOnly: true },
  },
  title: "name",
  rules: ({ company_name, person_name }) =>
    (company_name ?? "") === "" && (person_name ?? "") === ""
      ? [{ field: "company_name", message: "Firma ya da kişi adını yazın." }]
      : [],
  list: {
    columns: [
      { field: "code" },
      { field: "name", sortable: false },
      { field: "source", sortable: false, priority: 2 },
      { field: "owner", sortable: false },
      { field: "received_at", priority: 1 },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "received_at", direction: "desc" },
    filters: [
      { id: "status", label: "Durum", field: "status", kind: "choice" },
      { id: "source", label: "Nereden geldi", field: "source", kind: "ref" },
      OWNER_FILTER,
      { id: "late", label: "Süresi geçen", field: "is_late", kind: "boolean" },
      {
        id: "unowned",
        label: "Sorumlusuz",
        field: "is_unowned",
        kind: "boolean",
      },
    ],
  },
  import: {
    duplicates: ["phone", "email"],
    headers: {
      company_name: ["firma", "firma adı", "şirket"],
      person_name: ["kişi", "ad soyad", "yetkili", "ad"],
      phone: ["telefon", "cep", "tel"],
      email: ["e-posta", "eposta", "mail"],
      source: ["kaynak", "nereden geldi"],
      interest: ["ilgilendiği konu", "konu", "not"],
      owner: ["sorumlu", "satışçı"],
    },
  },
  export: {
    columns: [
      "code",
      "company_name",
      "person_name",
      "phone",
      "email",
      "source",
      "interest",
      "owner",
      "received_at",
      "first_contact_at",
      "status",
      "disqualify_reason",
    ],
  },
  print: false,
});

/** Atama kuralı (`leads.rule`): whose turn it is for a new lead of a source. */
const ASSIGNMENT_RULE = defineRecord({
  id: "assignment_rule",
  module: "leads",
  class: "main",
  channel: "leads.rule",
  terms: { one: "assignmentRule", many: "assignmentRule.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      search: true,
      maxLength: 120,
    },
    source: { ...SOURCE_REF, help: "Boşsa nereden gelirse gelsin." },
    people: {
      kind: "ref-list",
      label: "Sırayla verilecek kişiler",
      record: "employee",
      display: "name",
      table: "employee_staff",
      required: true,
    },
    sort_order: {
      kind: "integer",
      label: "Kural sırası",
      min: 1,
      max: 999,
      default: 1,
      help: "Bir adaya uyan ilk kural uygulanır.",
    },
    active: { kind: "boolean", label: "Kullanımda", default: true },
  },
  title: "name",
  list: {
    columns: [
      { field: "sort_order" },
      { field: "name", sortable: false },
      { field: "source", sortable: false },
      { field: "people", sortable: false },
      { field: "active", sortable: false },
    ],
    defaultSort: { field: "sort_order", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

export { ASSIGNMENT_RULE, LEAD, LEAD_SOURCE };
