import { mergePermissions } from "@handijitcom/access";
import { createAttachmentStore } from "@handijitcom/domain-attachment/sqlite";
import {
  CASE_FILE_PERMISSIONS,
  CASE_FILE_TYPE,
  CASE_FILE_WORKFLOW,
} from "@handijitcom/domain-case-file";
import { createCaseFileService } from "@handijitcom/domain-case-file/sqlite";
import { createCommercialDocumentService } from "@handijitcom/domain-commercial-document/sqlite";
import type { CommercialDocumentService } from "@handijitcom/domain-commercial-document/sqlite";
import { createEmployeeService } from "@handijitcom/domain-employee/sqlite";
import { createGoalService } from "@handijitcom/domain-goal/sqlite";
import { createOpportunityService } from "@handijitcom/domain-opportunity/sqlite";
import type { Pct2 } from "@handijitcom/decimal";
import type { Account, AccountId, Contact } from "@handijitcom/domain-party";
import { createPartyStore } from "@handijitcom/domain-party/sqlite";
import type { PartyStore } from "@handijitcom/domain-party/sqlite";
import { createProductService } from "@handijitcom/domain-product/sqlite";
import type {
  CompanyClock,
  EngineContext,
} from "@handijitcom/engine-kit/sqlite";
import { WORKFLOW_PERMISSIONS } from "@handijitcom/workflow";
import { createWorkflowService } from "@handijitcom/workflow/sqlite";

import {
  createCardMove,
  dropDoubles,
  moveReferences,
  referencesTo,
} from "./merge";
import { CRM_TABLES } from "./schema";

/** Who a file's steps are written by: a program has no users, and the flow's ledger wants a name. */
const PROGRAM_ACTOR = "program";

/** The file type every opportunity is of: the program has one funnel. */
const FUNNEL = "sales";

/** The engine's own columns that name a contact or an account, by the record's type. */
const REFERENCES = {
  "party.contact": referencesTo(CRM_TABLES, "party_contact"),
  "party.account": referencesTo(CRM_TABLES, "party_account"),
} as const;

/** The domain packages' services of one open file. */
type CrmServices = {
  readonly party: PartyStore;
  readonly employee: ReturnType<typeof createEmployeeService>;
  readonly products: ReturnType<typeof createProductService>;
  readonly documents: CommercialDocumentService;
  readonly attachments: ReturnType<typeof createAttachmentStore>;
  readonly caseFiles: ReturnType<typeof createCaseFileService>;
  readonly opportunities: ReturnType<typeof createOpportunityService>;
  readonly goals: ReturnType<typeof createGoalService>;
};

/** Why a customer's card stays: what was written on it; null when it may go. */
const whyKept = (
  { db }: Pick<EngineContext["data"], "db">,
  contactId: string
): string | null =>
  db
    .prepare(
      `SELECT 1 FROM party_account a WHERE a.contact_id = ? AND (
         EXISTS (SELECT 1 FROM casefile_file f WHERE f.party_type = 'party.account'
           AND f.party_id = a.id AND f.deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM commercialdocument_document d WHERE d.account_id = a.id
           AND d.deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM crm_activity v WHERE v.account_id = a.id
           AND v.deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM crm_contract_term k WHERE k.account_id = a.id
           AND k.deleted_at IS NULL))`
    )
    .get(contactId) === undefined
    ? null
    : "Fırsatı, teklifi, aktivitesi ya da sözleşmesi olan müşteri silinmez.";

/** Makes the domain packages' services over the file, each told what the others need. */
const createServices = (
  { data, events }: EngineContext,
  clock: CompanyClock,
  companyRate: () => Pct2,
  onContactUnmerge: () => void
): CrmServices => {
  const onEvent = events.emit;
  // Whose moments are business facts (a file's stage, a won day): they read the company's moment,
  // which a sample moves to its past; every other row keeps the file's own stamp.
  const facts = { ...data, now: clock.now };

  const moveCard = createCardMove(() => ({
    subjects: [attachments, caseFiles, employee, opportunities, products],
    accounts: [documents],
  }));
  const mover =
    (type: keyof typeof REFERENCES) =>
    (from: string, to: string): void => {
      moveCard(type, from, to);
      if (type === "party.account") dropDoubles(data, from, to);
      moveReferences(data, REFERENCES[type], from, to);
    };
  const party = createPartyStore(data, {
    onEvent,
    isContactInUse: (contactId) => whyKept(data, contactId),
    onContactMerge: mover("party.contact"),
    onContactUnmerge,
    onAccountMerge: mover("party.account"),
  });

  /** Whom an account is of: an account has its contact as long as it lives. */
  const contactOf = (accountId: string): Contact =>
    party.contacts.get(
      (party.accounts.get(accountId as AccountId) as Account).contactId
    ) as Contact;

  const employee = createEmployeeService(data, {
    contacts: party.contacts,
    onEvent,
  });
  const products = createProductService(data, { companyRate, onEvent });
  const attachments = createAttachmentStore(data);
  const documents = createCommercialDocumentService(facts, {
    ledger: () => party.ledger,
    partyOf: (accountId) => {
      const contact = contactOf(accountId);
      return { ...contact, phone: contact.phoneE164 } as never;
    },
    onEvent,
  });
  // The two refer to each other: the files read their flow on every call.
  const caseFiles = createCaseFileService(facts, {
    workflow: () => workflow,
    attachments,
    actor: () => PROGRAM_ACTOR,
  });
  const workflow = createWorkflowService(facts, {
    workflows: [CASE_FILE_WORKFLOW],
    subjects: { [CASE_FILE_TYPE]: caseFiles.subject },
    // No program has users (ORTAK): whoever is at the computer may do every step.
    permissions: { has: () => true },
    permissionRegistry: mergePermissions(
      WORKFLOW_PERMISSIONS,
      CASE_FILE_PERMISSIONS
    ),
  });
  const opportunities = createOpportunityService(facts, { caseFiles });
  return {
    party,
    employee,
    products,
    documents,
    attachments,
    caseFiles,
    opportunities,
    goals: createGoalService(data),
  };
};

export type { CrmServices };
export { createServices, FUNNEL, whyKept };
