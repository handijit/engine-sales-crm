import type { Contact } from "@handijitcom/domain-party";
import {
  auditPartyMerge,
  findPartyReferences,
} from "@handijitcom/domain-party/testing";
import type { CrmWorld } from "@handijitcom/engine-sales-crm/sqlite";
import { createTestWorld } from "@handijitcom/engine-sales-crm/testing";
import { describe, expect, it, onTestFinished } from "vitest";

import {
  createCardMove,
  moveReferences,
  referencesTo,
} from "../../lib/sqlite/merge";

/** The columns that hold no card's id, with what they hold instead. */
const EXEMPT = {
  "access_scope_assignment.value_id": "no program has users or scopes",
  "commercialdocument_document.origin_id": "the opportunity a quote is of",
  "commercialdocument_line.origin_id": "a quote's line has no origin",
  "crm_activity.related_id": "a lead, an opportunity or a quote",
  "crm_followup.source_id": "a contract term",
  "goal_target.subject_id": "a person of the staff or the company",
  "print_job.source_id": "a printed output",
  "workflow_transition.subject_id": "an opportunity's file",
};

type Card = Contact & { readonly account: string };

/** The open file's services. */
const open = (): CrmWorld => {
  let engine: CrmWorld | undefined;
  const world = createTestWorld({
    sector: {
      operations: (opened) => {
        engine = opened;
        return {};
      },
    },
  });
  onTestFinished(world.close);
  return engine as CrmWorld;
};

describe("a merge of two cards", () => {
  // Every table of the chain: a package without its face in `party.ts`, or a new column that
  // names a card, fails here. A column that never names one is exempt, with the reason (ORTAK
  // section 17).
  it("moves every column that names a card", () => {
    const { data, services } = open();
    const { party } = services;
    expect(auditPartyMerge({ data, party, exempt: EXEMPT }).problems).toEqual(
      []
    );
  });

  it("leaves one card with one account", () => {
    const { data, services } = open();
    const { party } = services;
    const [keep, gone] = ["Veli Can", "Veli C."].map((name) => {
      const card = party.contacts.save({ kind: "customer", name });
      return { ...card, account: party.accounts.ensure(card.id).id };
    }) as [Card, Card];
    party.contacts.merge({
      keepId: keep.id,
      mergeId: gone.id,
      mergeVersion: gone.version,
    });
    expect(party.contacts.get(keep.id)?.name).toBe("Veli Can");
    for (const id of [gone.id, gone.account])
      expect(findPartyReferences(data.db, id)).toEqual([]);
  }, 60_000); // grows with the engine: one merge for every column of every package

  it("calls the ledgers for an account, and every package for both", () => {
    const calls: string[] = [];
    const move = createCardMove(() => ({
      subjects: [
        {
          moveSubject: (type, from, to) => calls.push(`${type} ${from}>${to}`),
        },
      ],
      accounts: [
        { movePartyAccount: (from, to) => calls.push(`${from}>${to}`) },
      ],
    }));
    move("party.contact", "a", "b");
    move("party.account", "c", "d");
    expect(calls).toEqual(["party.contact a>b", "c>d", "party.account c>d"]);
  });

  it("moves the engine's own rows, each in the journal", () => {
    const { data, services } = open();
    const { party } = services;
    const [from, to] = ["Veli C.", "Veli Can"].map(
      (name) => party.contacts.save({ kind: "customer", name }).id
    ) as [string, string];
    data.db.exec(
      "CREATE TABLE crm_visit (id TEXT PRIMARY KEY, contact_id TEXT, note TEXT)"
    );
    data.db.prepare("INSERT INTO crm_visit VALUES ('1', ?, '')").run(from);
    const references = referencesTo(
      [
        {
          name: "crm_visit",
          columns: {
            contact_id: { type: "id", references: "party_contact" },
            note: { type: "text" },
          },
        } as never,
      ],
      "party_contact"
    );
    expect(references).toEqual([{ table: "crm_visit", column: "contact_id" }]);
    moveReferences(data, references, from, to);
    expect(findPartyReferences(data.db, to)).toContain("crm_visit.contact_id");
    expect(data.journal.verify().ok).toBe(true);
  });
});
