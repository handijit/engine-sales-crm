import type { DocumentDiscount } from "@handijitcom/domain-commercial-document";
// What the engine's operations answer, as the screens read it.
import type { ProductVat } from "@handijitcom/domain-product";
import type {
  ActivityKind,
  ActivityStatus,
  FollowupReason,
  FollowupStatus,
  LeadStatus,
  QuoteLine,
  QuoteState,
  StageState,
} from "@handijitcom/engine-sales-crm";

type Row = { readonly id: string; readonly version: number };

/** `activities.activity`; the agenda's rows have the same names. */
type ActivityRow = Row & {
  readonly kind: ActivityKind;
  readonly subject: string;
  readonly account: string | null;
  readonly account_name: string | null;
  readonly lead: string | null;
  readonly lead_name: string | null;
  readonly contact: string | null;
  readonly contact_name: string | null;
  readonly opportunity: string | null;
  readonly opportunity_name: string | null;
  readonly quote: string | null;
  readonly quote_id: string | null;
  readonly owner: string | null;
  readonly owner_name: string | null;
  readonly due_at: string | null;
  readonly done_at: string | null;
  readonly outcome: string | null;
  readonly status: ActivityStatus;
  readonly is_late: boolean;
};

/** A row of `activities.agenda`. */
type AgendaRow = Pick<
  ActivityRow,
  | "account"
  | "account_name"
  | "due_at"
  | "id"
  | "is_late"
  | "kind"
  | "lead_name"
  | "owner"
  | "owner_name"
  | "status"
  | "subject"
>;

/** `activities.visit-plan`. */
type VisitPlanRow = Row & {
  readonly account: string;
  readonly account_name: string;
  readonly owner: string;
  readonly owner_name: string;
  readonly frequency: string;
  readonly starts_on: string;
  readonly next_due_on: string | null;
  readonly active: boolean;
};

/** `leads.lead`. */
type LeadRow = Row & {
  readonly code: string;
  readonly name: string;
  readonly company_name: string | null;
  readonly person_name: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly source_name: string;
  readonly interest: string | null;
  readonly owner: string | null;
  readonly owner_name: string | null;
  readonly received_at: string;
  readonly first_contact_due_at: string | null;
  readonly first_contact_at: string | null;
  readonly is_late: boolean;
  readonly status: LeadStatus;
  readonly disqualify_reason: string | null;
  readonly account_id: string | null;
  readonly opportunity_id: string | null;
};

/** `party.account`. */
type AccountRow = Row & {
  readonly name: string;
  readonly kind: "company" | "person";
  readonly phone: string | null;
  readonly email: string | null;
  readonly tax_number: string | null;
  readonly tax_office: string | null;
  readonly address: string | null;
  readonly district: string | null;
  readonly city: string | null;
  readonly sector: string | null;
  readonly source: string | null;
  readonly owner: string | null;
  readonly owner_name: string | null;
  readonly tags: readonly string[];
  readonly open_opportunities: number;
  readonly open_amount: number | null;
  readonly last_quote: string | null;
  readonly person: string | null;
  readonly last_contact: string | null;
};

/** `party.contact-person`. */
type PersonRow = Row & {
  readonly name: string;
  readonly account: string;
  readonly account_name: string;
  readonly title: string | null;
  readonly role: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly ends_on: string | null;
};

/** A saved customer who may be the same (`party.duplicates.find`). */
type Twin = Row & {
  readonly name: string;
  readonly phone: string | null;
  readonly open_opportunities: number;
  readonly last_contact: string | null;
};

/** `sales.opportunity`. */
type OpportunityRow = Row & {
  readonly name: string;
  readonly account: string;
  readonly account_name: string;
  readonly account_phone: string | null;
  readonly people_names: readonly string[];
  readonly stage: string;
  readonly stage_name: string;
  readonly probability: number;
  readonly amount: number | null;
  readonly decision_date: string;
  readonly owner: string | null;
  readonly owner_name: string | null;
  readonly product_group_name: string | null;
  readonly source: string | null;
  readonly note: string | null;
  readonly state: StageState;
  readonly won_amount: number | null;
  readonly closed_on: string | null;
  readonly lost_reason_name: string | null;
  readonly lost_note: string | null;
  readonly competitor_name: string | null;
  readonly recontact_on: string | null;
  readonly reopen_date: string | null;
  readonly last_activity: string | null;
  readonly is_overdue: boolean;
};

/** `sales.stage`. */
type StageRow = Row & {
  readonly name: string;
  readonly probability: number;
  readonly sort_order: number;
  readonly needs_quote: boolean;
  readonly state: StageState;
  readonly open_count: number;
};

/** A column of `sales.board`. */
type BoardStage = {
  readonly id: string;
  readonly name: string;
  readonly state: StageState;
  readonly probability: number;
  readonly count: number;
  readonly amount: number;
  readonly cards: readonly (Row & {
    readonly name: string;
    readonly account_name: string;
    readonly amount: number | null;
    readonly decision_date: string;
    readonly owner_name: string | null;
    readonly reopen_date: string | null;
    readonly is_overdue: boolean;
  })[];
};

/** `quotes.quote` in a list. */
type QuoteRow = Row & {
  readonly number: string | null;
  readonly revision: number;
  readonly opportunity: string;
  readonly opportunity_name: string;
  readonly account: string;
  readonly account_name: string;
  readonly owner_name: string | null;
  readonly account_phone: string | null;
  readonly work: string | null;
  readonly discount: number | null;
  readonly discount_rate: number | null;
  readonly date: string;
  readonly valid_until: string;
  readonly subtotal: number;
  readonly grand_total: number;
  readonly state: QuoteState;
};

/** `quotes.quote.open`: a quote with its lines, its limit and its versions. */
type QuoteView = Row & {
  readonly number: string | null;
  readonly revision: number;
  readonly date: string;
  readonly validUntil: string;
  readonly paymentTerms: string;
  readonly deliveryTerms: string;
  readonly note: string;
  readonly state: QuoteState;
  readonly rejectReason: string | null;
  readonly opportunity: {
    readonly id: string;
    readonly name: string;
    readonly state: StageState;
    /** Opened behind this draft with nothing else on it: deleted with it. */
    readonly goesWithDraft: boolean;
  };
  readonly customer: {
    readonly id: string;
    readonly name: string;
    readonly phone: string | null;
  };
  readonly person: string | null;
  readonly lines: readonly QuoteLine[];
  readonly wholeDiscount: DocumentDiscount | null;
  readonly totals: {
    /** Before any discount. */
    readonly lines: number;
    /** The lines' own discounts. */
    readonly discount: number;
    /** The discount of the whole quote. */
    readonly wholeDiscount: number;
    readonly subtotal: number;
    readonly vat: number;
    /** The VAT of each rate the lines have. */
    readonly vatRates: readonly {
      readonly rate: number;
      readonly amount: number;
    }[];
    readonly grand: number;
  };
  readonly discount: {
    readonly limit: number;
    /** What the discount of the whole quote is of it, in `Pct2`. */
    readonly whole: number;
    readonly highest: number;
    readonly reason: string | null;
  };
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly revisions: readonly {
    readonly id: string;
    readonly revision: number;
    readonly date: string;
    readonly grand: number;
    readonly state: QuoteState;
  }[];
};

/** `followups.followup`. */
type FollowupRow = Row & {
  readonly account: string;
  readonly account_name: string;
  readonly reason: FollowupReason;
  readonly detail: string;
  readonly due_on: string;
  readonly owner_name: string | null;
  readonly phone: string | null;
  readonly status: FollowupStatus;
  readonly is_late: boolean;
  readonly contract: string | null;
  readonly contract_ends_on: string | null;
};

/** `followups.contract-term`. */
type ContractRow = Row & {
  readonly account: string;
  readonly account_name: string;
  readonly title: string;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly amount: number | null;
  readonly days_left: number;
};

/** `catalog.product`. */
type ProductRow = Row & {
  readonly code: string;
  readonly name: string;
  readonly kind: "stock" | "service";
  readonly group: string | null;
  readonly unit: string;
  readonly sale_price: number | null;
  /** The card's own rate; null when it has none. */
  readonly vat_rate: number | null;
  /** The rate its next line takes, and where it comes from. */
  readonly vat: { readonly sale: ProductVat };
};

/** `staff.employee`. */
type StaffRow = Row & {
  readonly name: string;
  readonly title: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly hired_on: string | null;
  readonly left_on: string | null;
  readonly note: string | null;
  readonly active: boolean;
};

/** `goals.goal`. */
type GoalRow = Row & {
  readonly period_name: string;
  readonly who: string;
  readonly product_group_name: string | null;
  readonly amount: number;
  readonly achieved: number;
  readonly rate: number;
};

/** `dashboard.today`. */
type Today = {
  readonly day: string;
  readonly counts: {
    readonly today: number;
    readonly late: number;
    readonly lateLeads: number;
    readonly ownerlessLeads: number;
    readonly followups: number;
  };
  readonly forecast: {
    readonly name: string;
    readonly amount: number;
    readonly weighted: number;
  };
  readonly goal: {
    readonly amount: number;
    readonly achieved: number;
    readonly rate: number;
  } | null;
};

export type {
  AccountRow,
  ActivityRow,
  AgendaRow,
  BoardStage,
  ContractRow,
  FollowupRow,
  GoalRow,
  LeadRow,
  OpportunityRow,
  PersonRow,
  ProductRow,
  QuoteRow,
  QuoteView,
  StaffRow,
  StageRow,
  Today,
  Twin,
  VisitPlanRow,
};
