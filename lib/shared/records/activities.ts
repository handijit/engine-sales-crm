import { defineRecord } from "@handijitcom/engine-kit";

import { ACTIVITY_KINDS, ACTIVITY_STATUSES, VISIT_FREQUENCIES } from "../lists";
import {
  ACCOUNT_FILTER,
  ACCOUNT_REF,
  OWNER,
  OWNER_FILTER,
  PERSON_REF,
} from "./common";

/** The kinds that are about somebody: a customer or a lead must be named. */
const ABOUT_SOMEBODY: ReadonlySet<unknown> = new Set([
  "call",
  "meeting",
  "visit",
  "email",
]);

/** Aktivite (`activities.activity`): a call, a meeting, a visit, an e-mail, a task or a note. */
const ACTIVITY = defineRecord({
  id: "activity",
  module: "activities",
  class: "main",
  channel: "activities.activity",
  terms: { one: "activity", many: "activity.plural" },
  fields: {
    kind: {
      kind: "choice",
      label: "Tür",
      required: true,
      default: "call",
      options: ACTIVITY_KINDS,
    },
    subject: {
      kind: "text",
      label: "Konu",
      required: true,
      maxLength: 200,
      search: true,
    },
    account: ACCOUNT_REF,
    lead: {
      kind: "ref",
      label: { term: "lead" },
      record: "lead",
      display: "name",
      table: "crm_lead",
    },
    contact: PERSON_REF,
    opportunity: {
      kind: "ref",
      label: { term: "opportunity" },
      record: "opportunity",
      display: "name",
      table: "opportunity_opportunity",
    },
    quote: { kind: "text", label: "Teklif", readOnly: true },
    owner: { ...OWNER, required: true },
    due_at: { kind: "wall-time", label: "Tarih ve saat" },
    due_on: { kind: "date", label: "Gün", readOnly: true },
    done_at: { kind: "wall-time", label: "Yapıldı", readOnly: true },
    outcome: {
      kind: "text",
      label: "Sonuç",
      multiline: true,
      maxLength: 2000,
      search: true,
    },
    status: {
      kind: "choice",
      label: "Durum",
      options: ACTIVITY_STATUSES,
      readOnly: true,
    },
    is_late: { kind: "boolean", label: "Gecikti", readOnly: true },
  },
  title: "subject",
  rules: ({ account, due_at, kind, lead }) => [
    ...(ABOUT_SOMEBODY.has(kind) && account === null && lead === null
      ? [{ field: "account", message: "Müşteriyi ya da adayı seçin." }]
      : []),
    ...(kind !== "note" && due_at === null
      ? [{ field: "due_at", message: "Tarih ve saati yazın." }]
      : []),
  ],
  list: {
    columns: [
      { field: "due_at" },
      { field: "kind", sortable: false },
      { field: "subject", sortable: false },
      { field: "account", sortable: false },
      { field: "owner", sortable: false, priority: 1 },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "due_at", direction: "asc" },
    filters: [
      { id: "kind", label: "Tür", field: "kind", kind: "choice" },
      { id: "status", label: "Durum", field: "status", kind: "choice" },
      OWNER_FILTER,
      ACCOUNT_FILTER,
      {
        id: "lead",
        label: { term: "lead" },
        field: "lead",
        kind: "ref",
      },
      {
        id: "opportunity",
        label: { term: "opportunity" },
        field: "opportunity",
        kind: "ref",
      },
      { id: "due", label: "Gün", field: "due_on", kind: "date-range" },
      { id: "late", label: "Geciken", field: "is_late", kind: "boolean" },
    ],
  },
  import: false,
  export: {
    columns: [
      "due_at",
      "kind",
      "subject",
      "account",
      "owner",
      "status",
      "done_at",
      "outcome",
    ],
  },
  print: false,
});

/** Ziyaret planı (`activities.visit-plan`): how often a customer is visited, and by whom. */
const VISIT_PLAN = defineRecord({
  id: "visit_plan",
  module: "activities",
  class: "main",
  channel: "activities.visit-plan",
  terms: { one: "visitPlan", many: "visitPlan.plural" },
  fields: {
    account: { ...ACCOUNT_REF, required: true },
    owner: { ...OWNER, required: true },
    frequency: {
      kind: "choice",
      label: "Sıklık",
      required: true,
      default: "monthly",
      options: VISIT_FREQUENCIES,
    },
    starts_on: { kind: "date", label: "İlk ziyaret", required: true },
    next_due_on: { kind: "date", label: "Sonraki ziyaret", readOnly: true },
    active: { kind: "boolean", label: "Uygulanıyor", default: true },
    label: { kind: "text", label: "Plan", readOnly: true, search: true },
  },
  title: "label",
  unique: [["account", "owner"]],
  list: {
    columns: [
      { field: "account", sortable: false },
      { field: "owner", sortable: false },
      { field: "frequency", sortable: false },
      { field: "next_due_on" },
      { field: "active", sortable: false },
    ],
    defaultSort: { field: "next_due_on", direction: "asc" },
    filters: [OWNER_FILTER, ACCOUNT_FILTER],
  },
  import: {
    headers: {
      account: ["müşteri", "firma"],
      owner: ["sorumlu", "satışçı"],
      frequency: ["sıklık"],
      starts_on: ["ilk ziyaret", "başlangıç"],
    },
  },
  export: {
    columns: [
      "account",
      "owner",
      "frequency",
      "starts_on",
      "next_due_on",
      "active",
    ],
  },
  print: false,
});

export { ACTIVITY, VISIT_PLAN };
