export * from "./shared/rules/forecast";
export * from "./shared/rules/hours";
export * from "./shared/rules/periods";
export * from "./shared/rules/rhythm";
export * from "./shared/rules/vcard";
export * from "./shared/rules/visits";
export * from "./shared/bar";
export * from "./shared/errors";
export * from "./shared/print/templates";
export * from "./shared/sql";
export * from "./shared/starting-lists";
export * from "./shared/lists";
export * from "./shared/records/activities";
export * from "./shared/records/catalog";
export * from "./shared/records/followups";
export * from "./shared/records/goals";
export * from "./shared/records/leads";
export * from "./shared/records/party";
export * from "./shared/records/quotes";
export * from "./shared/records/sales";
export * from "./shared/records/staff";
export {
  ATTACHMENTS_CHANNEL,
  CRM_CHANNELS,
  CRM_MAIN_CHANNELS,
  CRM_OPERATIONS,
  CRM_OUTPUT_CHANNELS,
} from "./shared/channels";
export {
  DEFAULT_VAT_RATE,
  MESSAGE_TEXTS,
  SETTING_DEFAULTS,
} from "./shared/messages";
export { MODULE_LIST, MODULE_NEEDS } from "./shared/modules";
export type { CrmModule } from "./shared/modules";
export { DOCUMENT_RULES, OUTPUT_NAMES } from "./shared/outputs";
export type { OutputCode } from "./shared/outputs";
export { defineCrmProgram, MENU_ITEMS } from "./shared/program";
export type {
  MenuItemId,
  CrmProgramDefinition,
  CrmProgramSpec,
} from "./shared/program";
export {
  ALL_RECORDS,
  isExported,
  isImported,
  RECORDS,
  SERVICE_RECORDS,
} from "./shared/records";
export { REPORT_GROUPS, REPORTS } from "./shared/reports";
export { ENGINE_TERMS } from "./shared/terms";
