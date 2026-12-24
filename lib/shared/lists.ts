/** How long an opportunity is given when nobody has said a day. */
const DECISION_DAYS = 30;

/** What can be done with a customer or a lead (`crm_activity.kind`). */
const ACTIVITY_KINDS = Object.freeze([
  { value: "call", label: "Arama" },
  { value: "meeting", label: "Toplantı" },
  { value: "visit", label: "Ziyaret" },
  { value: "email", label: "E-posta" },
  { value: "task", label: "Görev" },
  { value: "note", label: "Not" },
] as const);
type ActivityKind = (typeof ACTIVITY_KINDS)[number]["value"];

const ACTIVITY_STATUSES = Object.freeze([
  { value: "planned", label: "Planlı" },
  { value: "done", label: "Yapıldı" },
  { value: "missed", label: "Atlandı" },
  { value: "cancelled", label: "İptal" },
] as const);
type ActivityStatus = (typeof ACTIVITY_STATUSES)[number]["value"];

const LEAD_STATUSES = Object.freeze([
  { value: "new", label: "Yeni" },
  { value: "contacted", label: "Temas kuruldu" },
  { value: "qualified", label: "Uygun" },
  { value: "converted", label: "Dönüştürüldü" },
  { value: "disqualified", label: "Elendi" },
] as const);
type LeadStatus = (typeof LEAD_STATUSES)[number]["value"];

/** domain-case-file's four states, in the words of a sale. */
const STAGE_STATES = Object.freeze([
  { value: "open", label: "Açık" },
  { value: "on_hold", label: "Ertelenen" },
  { value: "done", label: "Kazanılan" },
  { value: "cancelled", label: "Kaybedilen" },
] as const);
type StageState = (typeof STAGE_STATES)[number]["value"];

const VISIT_FREQUENCIES = Object.freeze([
  { value: "weekly", label: "Haftada bir" },
  { value: "biweekly", label: "İki haftada bir" },
  { value: "monthly", label: "Ayda bir" },
  { value: "quarterly", label: "Üç ayda bir" },
] as const);
type VisitFrequency = (typeof VISIT_FREQUENCIES)[number]["value"];

const FOLLOWUP_REASONS = Object.freeze([
  { value: "renewal", label: "Yenileme" },
  { value: "order_rhythm", label: "Sipariş ritmi" },
  { value: "inactive", label: "Hareketsiz müşteri" },
] as const);
type FollowupReason = (typeof FOLLOWUP_REASONS)[number]["value"];

const FOLLOWUP_STATUSES = Object.freeze([
  { value: "open", label: "Açık" },
  { value: "done", label: "Yapıldı" },
  { value: "dismissed", label: "Vazgeçildi" },
] as const);
type FollowupStatus = (typeof FOLLOWUP_STATUSES)[number]["value"];

/** What a contact person is in a purchase (`party_contact_person.title` is their job). */
const CONTACT_ROLES = Object.freeze([
  { value: "decision_maker", label: "Karar verici" },
  { value: "influencer", label: "Etkileyici" },
  { value: "user", label: "Kullanıcı" },
  { value: "buyer", label: "Satın alma" },
] as const);
type ContactRole = (typeof CONTACT_ROLES)[number]["value"];

/** GİB's unit code of the units a product card is counted in; a unit without one is a piece. */
const UNIT_CODES: Readonly<Record<string, string>> = Object.freeze({
  adet: "C62",
  kg: "KGM",
  g: "GRM",
  m: "MTR",
  "m²": "MTK",
  lt: "LTR",
  kutu: "BX",
  paket: "PA",
  çift: "PR",
  takım: "SET",
  saat: "HUR",
  gün: "DAY",
  ay: "MON",
  yıl: "ANN",
});
const PIECE = "C62";

/** A product as a quote's line says it: "Kablo (koli)" for a unit GİB has no code of. */
const lineOfProduct = ({
  name,
  unit,
}: {
  readonly name: string;
  readonly unit: string;
}): { readonly description: string; readonly unitCode: string } => {
  const unitCode = UNIT_CODES[unit];
  return {
    description: unitCode === undefined ? `${name} (${unit})` : name,
    unitCode: unitCode ?? PIECE,
  };
};

/** The records an activity may be about, beside the customer. */
const RELATED_TYPES = Object.freeze({
  lead: "crm.lead",
  opportunity: "opportunity.opportunity",
  quote: "commercialdocument.document",
} as const);

/** A value's label in one of the lists above. */
const labelOf = (
  list: readonly { readonly value: string; readonly label: string }[],
  value: string
): string => list.find((item) => item.value === value)?.label ?? value;

export type {
  ActivityKind,
  ActivityStatus,
  ContactRole,
  FollowupReason,
  FollowupStatus,
  LeadStatus,
  StageState,
  VisitFrequency,
};
export {
  DECISION_DAYS,
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  CONTACT_ROLES,
  FOLLOWUP_REASONS,
  FOLLOWUP_STATUSES,
  labelOf,
  LEAD_STATUSES,
  lineOfProduct,
  PIECE,
  RELATED_TYPES,
  STAGE_STATES,
  VISIT_FREQUENCIES,
};
