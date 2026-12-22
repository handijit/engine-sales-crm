import { defineRecord } from "@handijitcom/engine-kit";

import { FOLLOWUP_REASONS, FOLLOWUP_STATUSES } from "../lists";
import { ACCOUNT_FILTER, ACCOUNT_REF, OWNER, OWNER_FILTER } from "./common";

/** Sözleşme (`followups.contract-term`): when a customer's contract ends, and nothing else of it. */
const CONTRACT_TERM = defineRecord({
  id: "contract_term",
  module: "followups",
  class: "main",
  channel: "followups.contract-term",
  terms: { one: "contractTerm", many: "contractTerm.plural" },
  fields: {
    account: { ...ACCOUNT_REF, required: true },
    title: {
      kind: "text",
      label: "Sözleşme",
      required: true,
      maxLength: 200,
      search: true,
    },
    starts_on: { kind: "date", label: "Başlangıç", required: true },
    ends_on: { kind: "date", label: "Bitiş", required: true },
    amount: { kind: "number", label: "Tutar", scale: "kurus", min: 0 },
    notice_days: {
      kind: "integer",
      label: "Kaç gün önce hatırlatılsın",
      required: true,
      default: 60,
      min: 0,
      max: 3650,
    },
    days_left: { kind: "integer", label: "Kalan gün", readOnly: true },
  },
  title: "title",
  rules: ({ ends_on, starts_on }) =>
    typeof ends_on === "string" &&
    typeof starts_on === "string" &&
    ends_on < starts_on
      ? [{ field: "ends_on", message: "Bitiş başlangıçtan önce olamaz." }]
      : [],
  list: {
    columns: [
      { field: "account", sortable: false },
      { field: "title", sortable: false },
      { field: "ends_on" },
      { field: "days_left", sortable: false },
      { field: "amount", sortable: false, priority: 1 },
    ],
    defaultSort: { field: "ends_on", direction: "asc" },
    filters: [ACCOUNT_FILTER],
  },
  import: {
    headers: {
      account: ["müşteri", "firma"],
      title: ["sözleşme", "konu", "başlık"],
      starts_on: ["başlangıç"],
      ends_on: ["bitiş", "bitiş tarihi"],
      amount: ["tutar", "bedel"],
      notice_days: ["ihbar günü", "hatırlatma"],
    },
  },
  export: {
    columns: [
      "account",
      "title",
      "starts_on",
      "ends_on",
      "amount",
      "notice_days",
    ],
  },
  print: false,
});

/** Takip (`followups.followup`): a customer the scan says to call, with the reason. */
const FOLLOWUP = defineRecord({
  id: "followup",
  module: "followups",
  class: "main",
  channel: "followups.followup",
  terms: { one: "followup", many: "followup.plural" },
  fields: {
    account: { ...ACCOUNT_REF, readOnly: true },
    reason: {
      kind: "choice",
      label: "Neden",
      options: FOLLOWUP_REASONS,
      readOnly: true,
    },
    detail: { kind: "text", label: "Açıklama", readOnly: true },
    due_on: { kind: "date", label: "Tarih", readOnly: true },
    owner: { ...OWNER, readOnly: true },
    phone: { kind: "phone", label: "Telefon", readOnly: true },
    status: {
      kind: "choice",
      label: "Durum",
      options: FOLLOWUP_STATUSES,
      readOnly: true,
    },
    is_late: { kind: "boolean", label: "Tarihi geçti", readOnly: true },
  },
  title: "detail",
  list: {
    columns: [
      { field: "account", sortable: false },
      { field: "detail", sortable: false },
      { field: "due_on" },
      { field: "owner", sortable: false, priority: 1 },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "due_on", direction: "asc" },
    filters: [
      { id: "reason", label: "Neden", field: "reason", kind: "choice" },
      { id: "status", label: "Durum", field: "status", kind: "choice" },
      OWNER_FILTER,
      ACCOUNT_FILTER,
    ],
  },
  import: false,
  export: false,
  print: false,
});

export { CONTRACT_TERM, FOLLOWUP };
