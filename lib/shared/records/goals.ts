import { defineRecord } from "@handijitcom/engine-kit";

import { GROUP_REF } from "./sales";

const GOAL_PERIODS = Object.freeze([
  { value: "month", label: "Ay" },
  { value: "quarter", label: "Çeyrek" },
  { value: "year", label: "Yıl" },
] as const);
type GoalPeriod = (typeof GOAL_PERIODS)[number]["value"];

/** Hedef (`goals.goal`): a person's, or the team's, won amount for a month, a quarter or a year. */
const GOAL = defineRecord({
  id: "goal",
  module: "goals",
  class: "main",
  channel: "goals.goal",
  terms: { one: "goal", many: "goal.plural" },
  fields: {
    period: {
      kind: "choice",
      label: "Dönem",
      required: true,
      default: "month",
      options: GOAL_PERIODS,
    },
    starts_on: {
      kind: "date",
      label: "Dönemin içinden bir gün",
      required: true,
      help: "Ay, çeyrek ya da yıl bu günün içinde olduğu dönemdir.",
    },
    staff: {
      kind: "ref",
      label: "Kimin hedefi",
      record: "employee",
      display: "name",
      table: "employee_staff",
      help: "Boşsa bütün ekibin.",
    },
    product_group: { ...GROUP_REF, help: "Boşsa bütün ürünler." },
    amount: {
      kind: "number",
      label: "Hedef tutar (KDV hariç)",
      required: true,
      scale: "kurus",
      min: 1,
    },
    period_name: { kind: "text", label: "Dönem", readOnly: true },
    who: { kind: "text", label: "Kim", readOnly: true, search: true },
    achieved: {
      kind: "number",
      label: "Gerçekleşen",
      scale: "kurus",
      readOnly: true,
    },
    rate: {
      kind: "number",
      label: "Oran",
      scale: "pct2",
      readOnly: true,
    },
  },
  title: "period_name",
  list: {
    columns: [
      { field: "period_name", sortable: false },
      { field: "who", sortable: false },
      { field: "product_group", sortable: false, priority: 1 },
      { field: "amount", sortable: false },
      { field: "achieved", sortable: false },
      { field: "rate", sortable: false },
    ],
    defaultSort: { field: "starts_on", direction: "desc" },
    filters: [
      { id: "period", label: "Dönem", field: "period", kind: "choice" },
      { id: "staff", label: "Kimin hedefi", field: "staff", kind: "ref" },
    ],
  },
  import: false,
  export: false,
  print: false,
});

export type { GoalPeriod };
export { GOAL, GOAL_PERIODS };
