/**
 * The engine's modules (engine document section 2) in their order. A program has a module or it
 * does not, fixed when it is built; nothing in the program switches one.
 */
const MODULE_LIST = [
  "core",
  "party",
  "catalog",
  "staff",
  "activities",
  "leads",
  "sales",
  "quotes",
  "followups",
  "goals",
  "messaging",
  "attachments",
  "outputs",
  "dashboard",
  "transfer",
  "sample",
  "shell",
] as const;

type CrmModule = (typeof MODULE_LIST)[number];

/** The module a module needs: a program that has the first must have the second. */
const MODULE_NEEDS: Readonly<Record<string, string>> = Object.freeze({
  staff: "party",
  activities: "staff",
  leads: "activities",
  sales: "activities",
  quotes: "sales",
  followups: "activities",
  goals: "sales",
  dashboard: "core",
});

export type { CrmModule };
export { MODULE_LIST, MODULE_NEEDS };
