// S12: whatever a sales team does and undoes, the rules of section 3.4 hold.
import { checkWorlds, runWorld } from "@handijitcom/engine-kit/testing";
import type { Invariant, WorldStep } from "@handijitcom/engine-kit/testing";
import type { CrmWorld } from "@handijitcom/engine-sales-crm/sqlite";
import { QUOTE_STATE_SQL } from "../../lib/shared/sql";
import { createTestWorld } from "@handijitcom/engine-sales-crm/testing";
import type { TestWorld } from "@handijitcom/engine-sales-crm/testing";
import { describe, expect, it } from "vitest";

type World = {
  readonly host: TestWorld;
  readonly engine: CrmWorld;
  readonly clock: { now: number };
  /** What a sent quote and a converted lead were when first seen: neither changes again. */
  readonly seen: Map<string, string>;
};
type Id = { readonly id: string };
type Draw = () => number;

const DAY_MS = 86_400_000;
const REASON = "Rastgele dünya";
const PHONES = ["+905320000001", "+905320000002", "+905320000003"];

const pick = <T>(rows: readonly T[], draw: number): T =>
  rows[Math.floor(draw * rows.length)] as T;

const setup = (): World => {
  const clock = { now: Date.parse("2026-02-20T09:00:00+03:00") };
  let engine: CrmWorld | undefined;
  const host = createTestWorld({
    now: () => clock.now++,
    sector: {
      operations: (opened) => {
        engine = opened;
        return {};
      },
    },
  });
  const staff = ["Ayşe", "Veli", "Ece"].map(
    (name) => host.call<Id>("staff.employee:save", { name }).id
  );
  host.call("leads.rule:save", { name: "Hepsi", source: null, people: staff });
  PHONES.forEach((phone, index) =>
    host.call("party.account:save", {
      kind: "company",
      name: `Müşteri ${String(index)}`,
      phone,
      owner: staff[index],
    })
  );
  return {
    host,
    engine: engine as CrmWorld,
    clock,
    seen: new Map(),
  };
};

/** What succeeded at least once: a world that only refuses proves nothing. */
const done = new Set<string>();
const ask = ({ host }: World, channel: string, input?: unknown): unknown => {
  const answer = host.answer<{ ok: boolean; code?: string }>(channel, input);
  if (answer.ok) done.add(channel);
  return answer.ok ? "ok" : answer.code;
};
const all = <R>(
  { engine }: World,
  sql: string,
  ...params: (string | number)[]
): R[] => engine.data.db.prepare(sql).all(...params) as R[];
/** A row of a table that lives, or one that is not there. */
const one = (
  world: World,
  table: string,
  draw: number,
  where = "1 = 1"
): { readonly id: string; readonly version: number } =>
  pick(
    all<{ id: string; version: number }>(
      world,
      `SELECT id, version FROM ${table} WHERE deleted_at IS NULL AND ${where} ORDER BY id`
    ),
    draw
  ) ?? { id: "yok", version: 1 };
const today = ({ engine }: World): string => engine.clock.today();
const ahead = (world: World, draw: number): string =>
  new Date(Date.parse(today(world)) + Math.ceil(draw * 40) * DAY_MS)
    .toISOString()
    .slice(0, 10);
const moment = (world: World, draw: number): string =>
  `${ahead(world, draw)}T10:00`;
const opportunity = (world: World, draw: number): string =>
  one(world, "opportunity_opportunity", draw).id;
const quote = (world: World, draw: number): string =>
  one(world, "commercialdocument_document", draw, "type = 'quote'").id;
const activity = (world: World, draw: number): string =>
  one(world, "crm_activity", draw).id;

const STEPS: readonly {
  readonly name: string;
  readonly run: (world: World, draw: Draw) => unknown;
}[] = [
  {
    name: "days go by",
    run: (world, draw) => {
      world.clock.now += Math.ceil(draw() * 25) * DAY_MS;
      return ask(world, "shell.day.start");
    },
  },
  {
    name: "a lead",
    run: (world, draw) =>
      ask(world, "leads.lead:save", {
        company_name: `Aday ${String(Math.floor(draw() * 100))}`,
        person_name: "Can",
        source: one(world, "crm_lead_source", draw()).id,
      }),
  },
  {
    name: "a lead spoken with",
    run: (world, draw) =>
      ask(world, "leads.lead.logContact", {
        lead: one(world, "crm_lead", draw()).id,
        kind: pick(["call", "visit", "email"], draw()),
        outcome: REASON,
      }),
  },
  {
    name: "a lead let go",
    run: (world, draw) =>
      ask(world, "leads.lead.disqualify", {
        lead: one(world, "crm_lead", draw()).id,
        reason: REASON,
      }),
  },
  {
    name: "a lead converted",
    run: (world, draw) => {
      const isNew = draw() < 0.5;
      return ask(world, "leads.lead.convert", {
        lead: one(world, "crm_lead", draw()).id,
        ...(isNew
          ? { newAccount: { kind: "company", name: "Yeni müşteri" } }
          : { account: one(world, "party_account", draw()).id }),
        opportunity: {
          name: "Adaydan",
          owner: one(world, "employee_staff", draw()).id,
          stage: one(world, "crm_stage", draw()).id,
          amount: Math.floor(draw() * 1e9),
          decision_date: ahead(world, draw()),
        },
      });
    },
  },
  {
    name: "an opportunity",
    run: (world, draw) =>
      ask(world, "sales.opportunity:save", {
        name: "Fırsat",
        account: one(world, "party_account", draw()).id,
        owner: one(world, "employee_staff", draw()).id,
        stage: one(world, "crm_stage", draw(), "state = 'open'").id,
        amount: Math.floor(draw() * 1e9),
        decision_date: ahead(world, draw()),
      }),
  },
  {
    name: "a stage",
    run: (world, draw) =>
      ask(world, "sales.opportunity.move", {
        id: opportunity(world, draw()),
        stage: one(world, "crm_stage", draw()).id,
      }),
  },
  {
    name: "won",
    run: (world, draw) =>
      ask(world, "sales.opportunity.win", { id: opportunity(world, draw()) }),
  },
  {
    name: "lost",
    run: (world, draw) =>
      ask(world, "sales.opportunity.lose", {
        id: opportunity(world, draw()),
        reason: one(world, "opportunity_lost_reason", draw()).id,
        recontactOn: draw() < 0.5 ? ahead(world, draw()) : null,
      }),
  },
  {
    name: "put off",
    run: (world, draw) =>
      ask(world, "sales.opportunity.defer", {
        id: opportunity(world, draw()),
        reopenOn: ahead(world, draw()),
      }),
  },
  {
    name: "opened again",
    run: (world, draw) =>
      ask(world, "sales.opportunity.reopen", {
        id: opportunity(world, draw()),
      }),
  },
  {
    name: "a quote",
    run: (world, draw) =>
      ask(world, "quotes.quote:save", {
        opportunity: opportunity(world, draw()),
      }),
  },
  {
    name: "a quote from the customer alone",
    run: (world, draw) =>
      ask(world, "quotes.quote.start", {
        account: one(world, "party_account", draw()).id,
        owner: one(world, "employee_staff", draw()).id,
      }),
  },
  {
    name: "a quote's lines",
    run: (world, draw) => {
      const { id, version } = one(
        world,
        "commercialdocument_document",
        draw(),
        "type = 'quote' AND finalized_at IS NULL"
      );
      return ask(world, "quotes.quote.write", {
        id,
        version,
        validUntil: ahead(world, draw()),
        lines: Array.from({ length: 1 + Math.floor(draw() * 3) }, () => ({
          description: "Satır",
          quantity: 1 + Math.floor(draw() * 90_000),
          unitPrice: Math.floor(draw() * 1e8),
          discount: Math.floor(draw() * 3000),
          vatRate: 2000,
        })),
      });
    },
  },
  {
    name: "a quote sent",
    run: (world, draw) =>
      ask(world, "quotes.quote.send", {
        id: one(
          world,
          "commercialdocument_document",
          draw(),
          "type = 'quote' AND finalized_at IS NULL"
        ).id,
        reason: draw() < 0.5 ? REASON : null,
      }),
  },
  {
    name: "a quote's next version",
    run: (world, draw) =>
      ask(world, "quotes.quote.newRevision", { id: quote(world, draw()) }),
  },
  {
    name: "a quote answered",
    run: (world, draw) =>
      ask(world, "quotes.quote.decide", {
        id: quote(world, draw()),
        accepted: draw() < 0.6,
        reason: REASON,
      }),
  },
  {
    name: "an activity",
    run: (world, draw) =>
      ask(world, "activities.activity:save", {
        kind: pick(["call", "meeting", "visit", "task"], draw()),
        subject: "Konu",
        account: one(world, "party_account", draw()).id,
        owner: one(world, "employee_staff", draw()).id,
        due_at: moment(world, draw()),
      }),
  },
  {
    name: "an activity done",
    run: (world, draw) =>
      ask(world, "activities.activity.complete", {
        id: activity(world, draw()),
        outcome: REASON,
      }),
  },
  {
    name: "an activity open again",
    run: (world, draw) =>
      ask(world, "activities.activity.reopen", {
        id: activity(world, draw()),
      }),
  },
  {
    name: "a visit plan",
    run: (world, draw) =>
      ask(world, "activities.visit-plan:save", {
        account: one(world, "party_account", draw()).id,
        owner: one(world, "employee_staff", draw()).id,
        frequency: pick(["weekly", "biweekly", "monthly", "quarterly"], draw()),
        starts_on: ahead(world, draw()),
      }),
  },
  {
    name: "a contract",
    run: (world, draw) =>
      ask(world, "followups.contract-term:save", {
        account: one(world, "party_account", draw()).id,
        title: "Bakım",
        starts_on: "2026-01-01",
        ends_on: ahead(world, draw()),
      }),
  },
  {
    name: "a follow-up done",
    run: (world, draw) =>
      ask(world, "followups.followup.done", {
        id: one(world, "crm_followup", draw()).id,
        outcome: REASON,
      }),
  },
  {
    name: "two customers made one",
    run: (world, draw) => {
      if (draw() < 0.7) return "stays";
      const gone = one(world, "party_account", draw()).id;
      const row = world.host.answer<{ row?: { version: number } }>(
        "party.account:get",
        gone
      );
      return ask(world, "party.duplicates.merge", {
        keep: one(world, "party_account", draw()).id,
        merge: gone,
        version: row.row?.version ?? 1,
      });
    },
  },
  {
    name: "the two customers parted again",
    run: (world, draw) => {
      const merged = world.host.answer<{ value?: { id: string } | null }>(
        "party.duplicates.merged",
        { account: one(world, "party_account", draw()).id }
      ).value;
      return merged === null || merged === undefined
        ? "none merged"
        : ask(world, "party.duplicates.unmerge", { merge: merged.id });
    },
  },
  {
    name: "undo",
    run: (world) =>
      ask(world, "core.undo", {
        step:
          world.host.call<{ step: number } | null>("core.undo.peek")?.step ?? 0,
      }),
  },
];

/** The rows a query finds are what is wrong. */
const none = (name: string, sql: string): Invariant<World> => ({
  name,
  check: (world) =>
    all<Record<string, unknown>>(world, sql).map((row) => JSON.stringify(row)),
});

const INVARIANTS: Invariant<World>[] = [
  none(
    "an opportunity has one quote that waits (3.4.1)",
    `SELECT t.origin_id FROM commercialdocument_document t WHERE t.type = 'quote'
       AND t.deleted_at IS NULL AND ${QUOTE_STATE_SQL} IN ('sent', 'expired')
     GROUP BY t.origin_id HAVING count(*) > 1`
  ),
  {
    name: "a sent quote is what it was (3.4.1)",
    check: (world) => {
      const sent = all<{ id: string; text: string }>(
        world,
        `SELECT d.id AS id, d.number || '|' || d.grand_total || '|' || d.valid_until || '|' ||
           (SELECT group_concat(l.description || l.quantity || l.unit_price, ';')
             FROM commercialdocument_line l WHERE l.document_id = d.id AND l.deleted_at IS NULL)
           AS text
         FROM commercialdocument_document d WHERE d.type = 'quote' AND d.deleted_at IS NULL
           AND d.finalized_at IS NOT NULL`
      );
      const changed = sent.filter(
        ({ id, text }) => (world.seen.get(id) ?? text) !== text
      );
      // One whose sending was undone is a draft again: what it was is forgotten.
      world.seen.clear();
      for (const { id, text } of sent) world.seen.set(id, text);
      return changed.map(({ id }) => id);
    },
  },
  none(
    "a discount over the limit was explained (3.4.2)",
    `SELECT d.id FROM commercialdocument_document d WHERE d.type = 'quote'
       AND d.finalized_at IS NOT NULL AND d.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM commercialdocument_line l WHERE l.document_id = d.id
         AND l.deleted_at IS NULL AND l.discount1_rate > 1500)
       AND NOT EXISTS (SELECT 1 FROM crm_discount_reason x WHERE x.document_id = d.id
         AND x.deleted_at IS NULL)`
  ),
  none(
    "a lost one says why (3.4.3)",
    `SELECT o.id FROM opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
     WHERE f.state = 'cancelled' AND o.lost_reason_id IS NULL AND o.deleted_at IS NULL`
  ),
  {
    name: "the forecast is what the board holds (3.4.4)",
    check: (world) => {
      const forecast = world.host.call<{ amount: number; weighted: number }>(
        "sales.forecast"
      );
      const [sum] = all<{ amount: number; weighted: number }>(
        world,
        `SELECT coalesce(sum(o.expected_amount), 0) AS amount,
           coalesce(sum((o.expected_amount * g.probability + 5000) / 10000), 0) AS weighted
         FROM opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
         JOIN crm_stage g ON g.stage_key = f.stage AND g.deleted_at IS NULL
         WHERE f.state = 'open' AND o.deleted_at IS NULL`
      );
      return sum?.amount === forecast.amount &&
        sum.weighted === forecast.weighted
        ? []
        : [JSON.stringify([sum, forecast.amount, forecast.weighted])];
    },
  },
  none(
    "a converted lead has its customer (3.4.5)",
    `SELECT id FROM crm_lead WHERE deleted_at IS NULL
       AND (status = 'converted') <> (account_id IS NOT NULL)`
  ),
  none(
    "a scan writes a reason once (3.4.6)",
    `SELECT account_id, reason, due_on FROM crm_followup WHERE deleted_at IS NULL
     GROUP BY account_id, reason, due_on, source_id HAVING count(*) > 1`
  ),
  none(
    "a won one is worth its accepted quote (3.4.7)",
    `SELECT o.id FROM opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
     JOIN commercialdocument_document t ON t.origin_id = o.id AND t.type = 'quote'
       AND t.deleted_at IS NULL AND ${QUOTE_STATE_SQL} = 'accepted'
     WHERE f.state = 'done' AND o.deleted_at IS NULL GROUP BY o.id
     HAVING sum(o.won_amount IN (t.subtotal, coalesce(o.expected_amount, 0))) = 0`
  ),
  {
    name: "one put off is back by its day (3.4.8)",
    check: (world) => {
      world.host.call("shell.day.start");
      return all<Id>(
        world,
        `SELECT o.id FROM opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
         WHERE f.state = 'on_hold' AND o.reopen_date <= ? AND o.deleted_at IS NULL`,
        today(world)
      ).map(({ id }) => id);
    },
  },
  {
    name: "the journal is whole",
    check: ({ engine }) =>
      engine.data.journal.verify().ok ? [] : ["the journal is broken"],
  },
];

const run = (steps: readonly WorldStep[], log?: (line: string) => void) =>
  runWorld<World>({
    steps,
    setup,
    exec: (world, { draws, op }) => {
      let next = 0;
      return STEPS.find(({ name }) => name === op)?.run(
        world,
        () => draws[next++ % draws.length] as number
      );
    },
    invariants: INVARIANTS,
    teardown: ({ host }) => {
      host.close();
    },
    ...(log === undefined ? {} : { log }),
  });

describe("random worlds (engine document section 3.4)", () => {
  it("hold in 200 of them", () => {
    expect(
      checkWorlds({
        seeds: Array.from({ length: 200 }, (_, index) => index + 1),
        length: 30,
        draws: 24,
        ops: [
          ...STEPS.map(({ name }) => name),
          "an opportunity",
          "a quote",
          "a quote's lines",
          "a quote sent",
          "a quote answered",
          "an activity done",
          "an activity open again",
        ],
        run,
      })
    ).toEqual([]);
    expect([...done].sort()).toEqual([
      "activities.activity.complete",
      "activities.activity.reopen",
      "activities.activity:save",
      "activities.visit-plan:save",
      "core.undo",
      "followups.contract-term:save",
      "followups.followup.done",
      "leads.lead.convert",
      "leads.lead.disqualify",
      "leads.lead.logContact",
      "leads.lead:save",
      "party.duplicates.merge",
      "party.duplicates.unmerge",
      "quotes.quote.decide",
      "quotes.quote.newRevision",
      "quotes.quote.send",
      "quotes.quote.start",
      "quotes.quote.write",
      "quotes.quote:save",
      "sales.opportunity.defer",
      "sales.opportunity.lose",
      "sales.opportunity.move",
      "sales.opportunity.reopen",
      "sales.opportunity.win",
      "sales.opportunity:save",
      "shell.day.start",
    ]);
  }, 600_000);
});
