import {
  ACTIVITY_STATUSES,
  FOLLOWUP_STATUSES,
  labelOf,
  LEAD_STATUSES,
  QUOTE_STATES,
} from "@handijitcom/engine-sales-crm";
import type { StatusTone } from "@handijitcom/ui";

import type {
  ActivityRow,
  FollowupRow,
  LeadRow,
  OpportunityRow,
  QuoteRow,
} from "./answers";
import type { State } from "./kit";

// The colours of the states (program-docs `ux/sales-crm.md` section 2).

const LEAD_TONES: Readonly<Record<LeadRow["status"], StatusTone>> = {
  new: "warning",
  contacted: "info",
  qualified: "info",
  converted: "success",
  disqualified: "neutral",
};
const leadState = ({
  is_late,
  status,
}: Pick<LeadRow, "is_late" | "status">): State =>
  is_late
    ? { label: "İlk temas gecikti", tone: "danger" }
    : { label: labelOf(LEAD_STATUSES, status), tone: LEAD_TONES[status] };

const opportunityState = ({
  is_overdue,
  probability,
  stage_name,
  state,
}: Pick<
  OpportunityRow,
  "is_overdue" | "probability" | "stage_name" | "state"
>): State => {
  if (state === "done") return { label: stage_name, tone: "success" };
  if (state === "cancelled") return { label: stage_name, tone: "neutral" };
  if (is_overdue)
    return { label: `${stage_name}, tarihi geçti`, tone: "danger" };
  return {
    label: stage_name,
    // Before anybody has spoken the opportunity waits, as one put off does.
    tone: state === "on_hold" || probability <= 1000 ? "warning" : "info",
  };
};

const QUOTE_TONES: Readonly<Record<QuoteRow["state"], StatusTone>> = {
  draft: "neutral",
  sent: "info",
  expired: "danger",
  accepted: "success",
  rejected: "neutral",
  superseded: "neutral",
};
const quoteState = (state: QuoteRow["state"]): State => ({
  label: labelOf(QUOTE_STATES, state),
  tone: QUOTE_TONES[state],
});

const ACTIVITY_TONES: Readonly<Record<ActivityRow["status"], StatusTone>> = {
  planned: "warning",
  done: "success",
  missed: "danger",
  cancelled: "neutral",
};
const activityState = ({
  is_late,
  status,
}: Pick<ActivityRow, "is_late" | "status">): State =>
  is_late
    ? { label: "Gecikti", tone: "danger" }
    : {
        label: labelOf(ACTIVITY_STATUSES, status),
        tone: ACTIVITY_TONES[status],
      };

const FOLLOWUP_TONES: Readonly<Record<FollowupRow["status"], StatusTone>> = {
  open: "warning",
  done: "success",
  dismissed: "neutral",
};
const followupState = ({
  is_late,
  status,
}: Pick<FollowupRow, "is_late" | "status">): State =>
  is_late
    ? { label: "Tarihi geçti", tone: "danger" }
    : {
        label: labelOf(FOLLOWUP_STATUSES, status),
        tone: FOLLOWUP_TONES[status],
      };

export {
  activityState,
  followupState,
  leadState,
  opportunityState,
  quoteState,
};
