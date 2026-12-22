/** Who is responsible for a record: a person of the staff list (engine document section 0). */
const OWNER = {
  kind: "ref",
  label: "Sorumlu",
  record: "employee",
  display: "name",
  table: "employee_staff",
} as const;

const ACCOUNT_REF = {
  kind: "ref",
  label: { term: "account" },
  record: "account",
  display: "name",
  table: "party_account",
} as const;

const PERSON_REF = {
  kind: "ref",
  label: { term: "contactPerson" },
  record: "contact_person",
  display: "name",
  table: "party_contact_person",
} as const;

const OWNER_FILTER = {
  id: "owner",
  label: "Sorumlu",
  field: "owner",
  kind: "ref",
} as const;

const ACCOUNT_FILTER = {
  id: "account",
  label: { term: "account" },
  field: "account",
  kind: "ref",
} as const;

export { ACCOUNT_FILTER, ACCOUNT_REF, OWNER, OWNER_FILTER, PERSON_REF };
