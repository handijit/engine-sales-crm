import { createStore } from "@handijitcom/data/sqlite";
import type { Staff, StaffId } from "@handijitcom/domain-employee";
import type { Account, AccountId, ContactId } from "@handijitcom/domain-party";
import {
  contactPersonRecordService,
  contactRecordService,
  PARTY_TABLES,
  tagRecordService,
} from "@handijitcom/domain-party/sqlite";
import type { ContactRecordService } from "@handijitcom/domain-party/sqlite";
import type { RecordService } from "@handijitcom/engine-kit";
import {
  columnReader,
  inClause,
  operation,
  operationTable,
  rangeClause,
  tableView,
  withColumns,
  workText,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  ACCOUNT,
  CONTACT_PERSON,
  crmError,
  LAST_CONTACT_SQL,
  TAG,
} from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { id } from "../input";
import { CRM_TABLE } from "../schema";
import { whyKept } from "../services";
import { MERGE_TAKEN_BACK } from "../tasks";
import type { CrmWorld } from "../world";

/** The customer's open opportunities; `a` is their account. */
const OPEN_OPPORTUNITIES = `(SELECT count(*) FROM casefile_file f
  JOIN opportunity_opportunity o ON o.file_id = f.id AND o.deleted_at IS NULL
  WHERE f.party_type = 'party.account' AND f.party_id = a.id AND f.deleted_at IS NULL
    AND f.state IN ('open', 'on_hold'))`;

/** What the list says of each customer of a page beside the card: money open, last quote, person. */
const MORE_SQL = `SELECT a.id AS id,
    (SELECT NULLIF(sum(o.expected_amount), 0) FROM casefile_file f
      JOIN opportunity_opportunity o ON o.file_id = f.id AND o.deleted_at IS NULL
      WHERE f.party_type = 'party.account' AND f.party_id = a.id AND f.deleted_at IS NULL
        AND f.state IN ('open', 'on_hold')) AS open_amount,
    (SELECT json_group_array(x.description ORDER BY x.position) FROM commercialdocument_line x
      WHERE x.deleted_at IS NULL AND x.document_id = (SELECT q.id FROM commercialdocument_document q
        WHERE q.account_id = a.id AND q.type = 'quote' AND q.deleted_at IS NULL
        ORDER BY q.date DESC, q.id DESC LIMIT 1)) AS last_quote,
    (SELECT p.name FROM party_contact_person p WHERE p.contact_id = a.contact_id
      AND p.deleted_at IS NULL AND p.ends_on IS NULL ORDER BY p.created_at, p.id LIMIT 1) AS person
  FROM party_account a WHERE a.id IN (SELECT value FROM json_each(?1))`;

/** The customer's card: domain-party's, with who is responsible and what they are in. */
const accountRecord = ({
  clock,
  data,
  services: { employee, party },
}: CrmWorld): ContactRecordService => {
  const profiles = createStore(data, CRM_TABLE.account_profile);
  return contactRecordService(party, {
    context: data,
    today: clock.today,
    keyedBy: "account",
    kinds: {
      company: { entity: "company", accountKind: "corporate" },
      person: { entity: "person", accountKind: "person" },
    },
    extension: {
      from: `LEFT JOIN crm_account_profile s ON s.account_id = a.id AND s.deleted_at IS NULL
        LEFT JOIN employee_staff r ON r.contact_id = a.responsible_id AND r.deleted_at IS NULL`,
      select: `NULLIF(s.sector, '') AS sector, r.id AS owner, r.name AS owner_name,
        ${OPEN_OPPORTUNITIES} AS open_opportunities, ${LAST_CONTACT_SQL} AS last_contact`,
      search: "CASE WHEN s.sector <> '' THEN crm_search(s.sector) ELSE '' END",
      save: ({ accountId }, { values }) => {
        if (Object.hasOwn(values, "sector")) {
          const sector = values["sector"] ?? "";
          const [kept] = profiles.list({
            where: "account_id = ?",
            params: [accountId],
          });
          if (kept !== undefined)
            profiles.update(kept["id"] as string, kept["version"] as number, {
              sector,
            });
          else if (sector !== "")
            profiles.insert({ account_id: accountId, sector });
        }
        if (Object.hasOwn(values, "owner")) {
          const account = party.accounts.get(accountId as AccountId) as Account;
          const owner = values["owner"] as StaffId | null;
          party.accounts.save({
            id: account.id,
            version: account.version,
            contactId: account.contactId,
            responsibleId:
              owner === null
                ? null
                : (employee.staff.get(owner) as Staff).contactId,
          } as Parameters<typeof party.accounts.save>[0]);
        }
      },
      filters: {
        owner: (value) => inClause("r.id", value),
        "last-contact": (value) => rangeClause(LAST_CONTACT_SQL, value),
      },
    },
  });
};

/** A customer's people, with what each is in a purchase. */
const personRecord = (
  { data, services: { party } }: CrmWorld,
  contacts: ContactRecordService
): RecordService => {
  const roles = createStore(data, CRM_TABLE.person_profile);
  const people = contactPersonRecordService(party, {
    context: data,
    contacts,
  });
  const view = tableView(data, {
    table: PARTY_TABLES.person,
    joins: `JOIN party_contact c ON c.id = t.contact_id AND c.deleted_at IS NULL
      JOIN party_account a ON a.id = (SELECT x.id FROM party_account x WHERE x.contact_id = c.id
        AND x.deleted_at IS NULL ORDER BY x.created_at, x.id LIMIT 1)
      LEFT JOIN crm_person_profile r ON r.person_id = t.id AND r.deleted_at IS NULL`,
    select: `a.id AS account, c.name AS account_name, t.name AS name,
      NULLIF(t.title, '') AS title, r.role AS role, NULLIF(t.phone_e164, '') AS phone,
      NULLIF(t.email, '') AS email, t.starts_on AS starts_on, t.ends_on AS ends_on`,
    filters: { account: "a.id", role: "r.role" },
    name: "t.name",
    search: "(t.search || ' ' || c.search)",
  });
  return {
    ...view,
    save: (save, previous) => {
      const personId = people.save(save, previous);
      if (Object.hasOwn(save.values, "role")) {
        const role = save.values["role"];
        const [kept] = roles.list({
          where: "person_id = ?",
          params: [personId],
        });
        if (kept !== undefined)
          if (role === null)
            roles.remove(kept["id"] as string, kept["version"] as number);
          else
            roles.update(kept["id"] as string, kept["version"] as number, {
              role,
            });
        else if (role !== null) roles.insert({ person_id: personId, role });
      }
      return personId;
    },
    remove: people.remove,
    restore: (item) => {
      people.restore(item);
      return view.get(item.id) as NonNullable<ReturnType<typeof view.get>>;
    },
  };
};

/** `party`: the customers, their people and tags, one customer made of two. */
const partyModule = (world: CrmWorld): OperationTable => {
  const { bridge, data, operations, services } = world;
  const { party } = services;
  const accounts = withColumns(accountRecord(world), {
    columns: ["open_amount", "last_quote", "person"],
    read: columnReader(data, MORE_SQL, ({ last_quote }) => ({
      last_quote: workText(last_quote as string) || null,
    })),
  });
  const need = (accountId: string) => {
    const row = accounts.get(accountId);
    if (row === null)
      throw crmError(
        "NOT_FOUND",
        "Müşteri bulunamadı; silinmiş olabilir.",
        "account"
      );
    return row;
  };
  const versionOf = (contactId: ContactId): number =>
    (party.contacts.get(contactId) as { version: number }).version;

  return {
    ...bridge(TAG, tagRecordService(party, { context: data })),
    ...bridge(ACCOUNT, accounts),
    ...bridge(CONTACT_PERSON, personRecord(world, accounts)),
    ...operationTable(operations, "party", {
      /** Asked before "Sil" is: why the customer cannot go, or null. */
      "party.account.kept": operation({
        input: z.object({ account: id }),
        run: ({ account }) => {
          need(account);
          return { reason: whyKept(data, accounts.contactOf(account)) };
        },
      }),
      "party.duplicates.find": operation({
        input: z.object({
          name: z.string().nullish(),
          taxNumber: z.string().nullish(),
          phone: z.string().nullish(),
          email: z.string().nullish(),
          exclude: id.nullish(),
        }),
        run: ({ email, exclude, name, phone, taxNumber }) =>
          party.contacts
            .suggestDuplicates({
              order: "priority",
              ...(name ? { name } : {}),
              ...(phone ? { phone } : {}),
              ...(email ? { email } : {}),
              ...(taxNumber ? { taxNumber } : {}),
              ...(exclude ? { excludeId: accounts.contactOf(exclude) } : {}),
            })
            .flatMap(({ contact, reasons }) => {
              const accountId = accounts.idOf(contact.id);
              if (accountId === null) return [];
              const row = need(accountId);
              return [
                {
                  id: row.id,
                  version: row.version,
                  name: row["name"],
                  phone: row["phone"],
                  open_opportunities: row["open_opportunities"],
                  last_contact: row["last_contact"],
                  reasons,
                },
              ];
            }),
      }),
      "party.duplicates.merge": operation({
        input: z.object({ keep: id, merge: id, version: z.number().int() }),
        write: true,
        run: ({ keep, merge, version }) => {
          if (keep === merge)
            throw crmError("INVALID", "İki ayrı müşteri seçin.", "merge");
          need(keep);
          if (need(merge).version !== version)
            throw crmError(
              "CONFLICT",
              "Birleştirilecek müşteri bu arada değişti; sayfayı yenileyip yeniden deneyin."
            );
          const going = accounts.contactOf(merge);
          party.contacts.merge({
            keepId: accounts.contactOf(keep),
            mergeId: going,
            mergeVersion: versionOf(going),
          });
          return need(keep);
        },
      }),
      /** The last customer merged into this one, who can still come back. */
      "party.duplicates.merged": operation({
        input: z.object({ account: id }),
        run: ({ account }) => {
          need(account);
          return party.contacts.lastMerged(accounts.contactOf(account));
        },
      }),
      /** Birleştirmeyi geri al: `merge` is the card `merged` named. */
      "party.duplicates.unmerge": operation({
        input: z.object({ merge: id }),
        write: true,
        run: ({ merge }) => {
          const { contact } = party.contacts.unmerge({
            mergeId: merge as ContactId,
            reason: MERGE_TAKEN_BACK,
          });
          return need(accounts.idOf(contact.id) as string);
        },
      }),
      "party.caller.lookup": operation({
        input: z.object({ phone: z.string().trim().min(3).max(30) }),
        run: ({ phone }) => {
          const digits = phone.replace(/\D/gu, "").replace(/^(?:90|0)/u, "");
          if (digits.length < 7) return [];
          return (
            data.db
              .prepare(
                `SELECT a.id AS account, c.name AS account_name, NULL AS person
                   FROM party_contact c JOIN party_account a ON a.contact_id = c.id
                     AND a.deleted_at IS NULL
                   WHERE c.deleted_at IS NULL AND c.phone_e164 LIKE '%' || ?1
                 UNION ALL
                 SELECT a.id, c.name, p.name FROM party_contact_person p
                   JOIN party_contact c ON c.id = p.contact_id AND c.deleted_at IS NULL
                   JOIN party_account a ON a.contact_id = c.id AND a.deleted_at IS NULL
                   WHERE p.deleted_at IS NULL AND p.phone_e164 LIKE '%' || ?1
                 LIMIT 20`
              )
              .all(digits) as {
              account: string;
              account_name: string;
              person: string | null;
            }[]
          ).map((hit) => {
            const row = need(hit.account);
            return {
              ...hit,
              open_opportunities: row["open_opportunities"],
              last_contact: row["last_contact"],
            };
          });
        },
      }),
    }),
  };
};

export { partyModule };
