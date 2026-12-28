import { defineRecord } from "@handijitcom/engine-kit";

import { STAGE_STATES } from "../lists";
import { ACCOUNT_FILTER, ACCOUNT_REF, OWNER, OWNER_FILTER } from "./common";

const LOST_REASON_REF = {
  kind: "ref",
  label: "Kayıp nedeni",
  record: "lost_reason",
  display: "name",
  table: "opportunity_lost_reason",
} as const;

const COMPETITOR_REF = {
  kind: "ref",
  label: "Rakip",
  record: "competitor",
  display: "name",
  table: "crm_competitor",
} as const;

const GROUP_REF = {
  kind: "ref",
  label: { term: "productGroup" },
  record: "product_group",
  display: "name",
  table: "product_group",
} as const;

/** Fırsat (`sales.opportunity`): domain-opportunity's row, its file and the engine's detail. */
const OPPORTUNITY = defineRecord({
  id: "opportunity",
  module: "sales",
  class: "main",
  channel: "sales.opportunity",
  terms: { one: "opportunity", many: "opportunity.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Fırsat",
      required: true,
      maxLength: 200,
      search: true,
    },
    account: { ...ACCOUNT_REF, required: true },
    people: {
      kind: "ref-list",
      label: { term: "contactPerson.plural" },
      record: "contact_person",
      display: "name",
      table: "party_contact_person",
    },
    stage: {
      kind: "ref",
      label: "Aşama",
      record: "stage",
      display: "name",
      table: "crm_stage",
      help: "Boş bırakırsanız ilk aşamadan başlar.",
    },
    probability: {
      kind: "number",
      label: "Olasılık",
      scale: "pct2",
      readOnly: true,
    },
    amount: {
      kind: "number",
      label: "Beklenen tutar (KDV hariç)",
      scale: "kurus",
      min: 0,
    },
    decision_date: { kind: "date", label: "Karar tarihi", required: true },
    owner: OWNER,
    product_group: GROUP_REF,
    source: { kind: "text", label: "Nereden geldi", readOnly: true },
    note: {
      kind: "text",
      label: "Not",
      multiline: true,
      maxLength: 2000,
    },
    state: {
      kind: "choice",
      label: "Durum",
      options: STAGE_STATES,
      readOnly: true,
    },
    won_amount: {
      kind: "number",
      label: "Kazanılan tutar",
      scale: "kurus",
      readOnly: true,
    },
    closed_on: { kind: "date", label: "Kapanış", readOnly: true },
    lost_reason: { ...LOST_REASON_REF, readOnly: true },
    lost_note: { kind: "text", label: "Kayıp notu", readOnly: true },
    competitor: { ...COMPETITOR_REF, readOnly: true },
    recontact_on: {
      kind: "date",
      label: "Yeniden görüşme günü",
      readOnly: true,
    },
    reopen_date: {
      kind: "date",
      label: "Yeniden açılma günü",
      readOnly: true,
    },
    account_phone: { kind: "text", label: "Telefon", readOnly: true },
    last_activity: { kind: "date", label: "Son aktivite", readOnly: true },
    is_overdue: {
      kind: "boolean",
      label: "Karar tarihi geçti",
      readOnly: true,
    },
  },
  title: "name",
  list: {
    columns: [
      { field: "account", sortable: false },
      { field: "name" },
      { field: "amount" },
      { field: "stage", sortable: false },
      { field: "decision_date" },
      { field: "owner", sortable: false },
      { field: "account_phone", sortable: false },
      { field: "last_activity", sortable: false },
      { field: "probability", sortable: false },
      { field: "product_group", sortable: false },
      { field: "source", sortable: false },
    ],
    defaultSort: { field: "decision_date", direction: "asc" },
    filters: [
      { id: "state", label: "Durum", field: "state", kind: "choice" },
      { id: "stage", label: "Aşama", field: "stage", kind: "ref" },
      OWNER_FILTER,
      ACCOUNT_FILTER,
      {
        id: "decision",
        label: "Karar tarihi",
        field: "decision_date",
        kind: "date-range",
      },
      {
        id: "overdue",
        label: "Karar tarihi geçen",
        field: "is_overdue",
        kind: "boolean",
      },
      {
        id: "closed",
        label: "Kapanış",
        field: "closed_on",
        kind: "date-range",
      },
    ],
    totals: ["amount", "won_amount"],
  },
  import: {
    headers: {
      name: ["fırsat", "fırsat adı", "konu", "ad"],
      account: ["müşteri", "firma"],
      stage: ["aşama"],
      amount: ["tutar", "beklenen tutar"],
      decision_date: ["karar tarihi", "tarih"],
      owner: ["sorumlu", "satışçı"],
      product_group: ["ürün grubu", "grup"],
      note: ["not", "açıklama"],
    },
  },
  export: {
    columns: [
      "name",
      "account",
      "account_phone",
      "stage",
      "probability",
      "amount",
      "decision_date",
      "owner",
      "product_group",
      "source",
      "state",
      "won_amount",
      "closed_on",
      "lost_reason",
      "competitor",
      "note",
    ],
  },
  print: false,
});

/** Aşama (`sales.stage`): a column of the board and its chance of winning. */
const STAGE = defineRecord({
  id: "stage",
  module: "sales",
  class: "main",
  channel: "sales.stage",
  terms: { one: "stage", many: "stage.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      maxLength: 60,
      search: true,
    },
    probability: {
      kind: "number",
      label: "Olasılık",
      scale: "pct2",
      min: 0,
      max: 10_000,
      default: 5000,
      required: true,
      help: "Ağırlıklı tahmin, beklenen tutarı bu oranla çarpar.",
    },
    sort_order: {
      kind: "integer",
      label: "Sıra",
      min: 1,
      max: 99,
      default: 5,
    },
    needs_quote: {
      kind: "boolean",
      label: "Gönderilmiş teklif ister",
      help: "Açıksa teklifi gönderilmemiş fırsat bu aşamaya geçmez.",
    },
    state: {
      kind: "choice",
      label: "Tür",
      options: STAGE_STATES,
      readOnly: true,
    },
    open_count: { kind: "integer", label: "Fırsat", readOnly: true },
  },
  title: "name",
  unique: [["name"]],
  list: {
    columns: [
      { field: "sort_order" },
      { field: "name", sortable: false },
      { field: "state", sortable: false },
      { field: "probability", sortable: false },
      { field: "needs_quote", sortable: false, priority: 1 },
      { field: "open_count", sortable: false, priority: 1 },
    ],
    defaultSort: { field: "sort_order", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

/** Kayıp nedeni (`sales.lost-reason`): domain-opportunity's list. */
const LOST_REASON = defineRecord({
  id: "lost_reason",
  module: "sales",
  class: "main",
  channel: "sales.lost-reason",
  terms: { one: "lostReason", many: "lostReason.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      maxLength: 100,
      search: true,
    },
    active: {
      kind: "boolean",
      label: "Kullanımda",
      default: true,
      help: "Kapalıysa yeni kayıpta sunulmaz.",
    },
    lost_count: { kind: "integer", label: "Kaybedilen", readOnly: true },
  },
  title: "name",
  list: {
    columns: [
      { field: "name" },
      { field: "lost_count", sortable: false },
      { field: "active", sortable: false },
    ],
    defaultSort: { field: "name", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

/** Rakip (`sales.competitor`). */
const COMPETITOR = defineRecord({
  id: "competitor",
  module: "sales",
  class: "main",
  channel: "sales.competitor",
  terms: { one: "competitor", many: "competitor.plural" },
  fields: {
    name: {
      kind: "text",
      label: "Ad",
      required: true,
      maxLength: 120,
      search: true,
    },
    note: { kind: "text", label: "Not", multiline: true, maxLength: 1000 },
    lost_count: { kind: "integer", label: "Kaybedilen", readOnly: true },
  },
  title: "name",
  unique: [["name"]],
  list: {
    columns: [
      { field: "name" },
      { field: "lost_count", sortable: false },
      { field: "note", sortable: false, priority: 1 },
    ],
    defaultSort: { field: "name", direction: "asc" },
  },
  import: false,
  export: false,
  print: false,
});

export { COMPETITOR, GROUP_REF, LOST_REASON, OPPORTUNITY, STAGE };
