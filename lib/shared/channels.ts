import {
  ENGINE_KIT_INTERNAL_CHANNELS,
  ENGINE_KIT_OPERATIONS,
  engineChannels,
} from "@handijitcom/engine-kit";
import type { ChannelAccess } from "@handijitcom/engine-kit";

import { RECORDS, SERVICE_RECORDS } from "./records";

/** The outputs main asks the data process for, never a page. */
const CRM_OUTPUT_CHANNELS = Object.freeze([
  "outputs.render",
  "outputs.merge",
  "outputs.excel",
] as const);

/** The hand-written operations (engine document section 5.2), each with its access. */
const CRM_OPERATIONS: Readonly<Record<string, ChannelAccess>> = Object.freeze({
  "activities.activity.cancel": "write",
  "activities.activity.complete": "write",
  "activities.activity.move": "write",
  "activities.activity.reopen": "write",
  "activities.agenda": "read",
  "core.document.choices": "read",
  "core.document.choices.save": "write",
  "core.undo": "write",
  "core.undo.peek": "read",
  "dashboard.today": "read",
  "followups.contract-term.renew": "write",
  "followups.followup.dismiss": "write",
  "followups.followup.done": "write",
  "followups.scan": "write",
  "goals.progress": "read",
  "leads.lead.convert": "write",
  "leads.lead.disqualify": "write",
  "leads.lead.logContact": "write",
  "leads.lead.qualify": "write",
  "leads.lead.reopen": "write",
  "party.caller.lookup": "read",
  "party.account.kept": "read",
  "party.duplicates.find": "read",
  "party.duplicates.merge": "write",
  "party.duplicates.merged": "read",
  "party.duplicates.unmerge": "write",
  "outputs.keep": "write",
  "quotes.quote.decide": "write",
  "quotes.quote.decide.reverse": "write",
  "dashboard.bar": "read",
  "quotes.quote.diff": "read",
  "quotes.quote.newRevision": "write",
  "quotes.quote.open": "read",
  "quotes.quote.send": "write",
  "quotes.quote.start": "write",
  "quotes.quote.startOf": "read",
  "quotes.quote.write": "write",
  "quotes.quote.discount": "write",
  "sales.board": "read",
  "sales.forecast": "read",
  "sales.opportunity.defer": "write",
  "sales.opportunity.lose": "write",
  "sales.opportunity.move": "write",
  "sales.opportunity.reopen": "write",
  "sales.opportunity.win": "write",
  "shell.day.start": "write",
  "staff.leave": "write",
  "staff.openWork": "read",
  "staff.return": "write",
  "dashboard.report.list": "read",
  "dashboard.report.get": "read",
  "dashboard.report.page": "read",
});

/** The one channel of the attachments' page service: main answers it, the files are there. */
const ATTACHMENTS_CHANNEL = "attachments:call";

/** What main alone asks the data process for: the attachments' records. */
const CRM_MAIN_CHANNELS = Object.freeze(["attachment-records"] as const);

/** The engine's channels: the records', the shared operations and its own. */
const CRM_CHANNELS = engineChannels({
  records: [...RECORDS, ...SERVICE_RECORDS],
  operations: {
    ...ENGINE_KIT_OPERATIONS,
    ...CRM_OPERATIONS,
  },
  internal: [
    ...ENGINE_KIT_INTERNAL_CHANNELS,
    ...CRM_OUTPUT_CHANNELS,
    ...CRM_MAIN_CHANNELS,
  ],
});

export {
  ATTACHMENTS_CHANNEL,
  CRM_MAIN_CHANNELS,
  CRM_CHANNELS,
  CRM_OPERATIONS,
  CRM_OUTPUT_CHANNELS,
};
