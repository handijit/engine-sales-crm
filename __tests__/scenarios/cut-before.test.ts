// Up to 1.0.2 sending and accepting a quote were written step by step, so a power cut could leave a part
// of either in the file. Every such part is made here the old way and opened with today's engine: the
// quote opens, prints and goes on to its order summary.
import type * as EngineKit from "@handijitcom/engine-kit/sqlite";
import { defineCrmProgram } from "@handijitcom/engine-sales-crm";
import { createCrmDataHost } from "@handijitcom/engine-sales-crm/sqlite";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";

import { createTeam } from "../support/sales";

type Specs = Readonly<Record<string, EngineKit.AnyOperationSpec>>;
type Answer = {
  readonly ok?: boolean;
  readonly message?: string;
  readonly row?: unknown;
  readonly value?: unknown;
};

const { old } = vi.hoisted(() => ({ old: { isOn: false } }));
vi.mock("@handijitcom/engine-kit/sqlite", async (load) => {
  const kit = await load<typeof EngineKit>();
  const STEPS = [
    "quotes.quote.send",
    "quotes.quote.decide",
    "sales.opportunity.win",
  ];
  return {
    ...kit,
    operationTable: (
      world: EngineKit.OperationWorld,
      module: string,
      specs: Specs
    ) =>
      kit.operationTable(
        world,
        module,
        Object.fromEntries(
          Object.entries(specs).map(([channel, spec]) => [
            channel,
            old.isOn && STEPS.includes(channel)
              ? { ...spec, write: false }
              : spec,
          ])
        )
      ),
  };
});

/** Today's engine over a folder as a power cut left it. */
const reopen = (folder: string) => {
  const host = createCrmDataHost({
    program: defineCrmProgram({
      id: "test",
      name: "Test",
      glyph: "program-frame",
    }),
    stylesheet: "",
    now: () => Date.parse("2026-12-24T08:00:00Z"),
  });
  let isOpen = true;
  const close = (): void => {
    if (isOpen) host.close();
    isOpen = false;
  };
  onTestFinished(() => {
    close();
    rmSync(folder, { recursive: true, force: true });
  });
  host.answer(1, {
    type: "init",
    dataDirectory: folder,
    backupDirectory: join(folder, "backups"),
  });
  const call = (channel: string, input?: unknown): Record<string, unknown> => {
    const reply = host.answer(2, {
      type: "op",
      channel,
      input,
      actorId: null,
    });
    const given = (reply.ok ? reply.result : reply.error) as Answer;
    if (!reply.ok || given.ok === false)
      throw new Error(`${channel}: ${String(given.message)}`);
    return (given.row ?? given.value ?? given) as Record<string, unknown>;
  };
  return {
    call,
    close,
    print: (output: string, record: string) =>
      call("outputs.render", { output, record })["html"] as string,
  };
};

/** The rows of the journal: one more for each write on the disk. */
const writesIn = (folder: string): unknown => {
  const db = new DatabaseSync(join(folder, "data.sqlite"));
  const row = db.prepare("SELECT count(*) AS n FROM data_journal").get();
  db.close();
  return row?.["n"];
};

/** A quote taken to `step` the old way; answers a copy of the disk at each point it could stop. */
const cutEverywhere = (step: "send" | "decide") => {
  old.isOn = true;
  // Written in pieces, as 1.0.2 did: what the watch refuses is what this test needs.
  const team = createTeam(undefined, { isWatched: false });
  old.isOn = false;
  const owner = team.person("Ayşe Demir");
  const deal = team.opportunity(team.customer("Kaya", { owner }), owner, {
    name: "Hava hattı",
  });
  const id = team.quote(deal, [{ unitPrice: 100_000, discount: 5000 }]);
  const send = { id, reason: "Yıl sonu" };
  if (step === "decide") team.call("quotes.quote.send", send);
  const folders = new Map<unknown, string>();
  const keep = (): number => {
    const folder = mkdtempSync(join(tmpdir(), "cut-"));
    cpSync(join(team.directory, "data"), folder, { recursive: true });
    const writes = writesIn(folder);
    if (folders.has(writes)) rmSync(folder, { recursive: true });
    else folders.set(writes, folder);
    return 1;
  };
  const { raw } = team.engine.db;
  raw.function("keep_disk", { directOnly: false }, keep);
  raw.exec(
    `CREATE TEMP TRIGGER keep BEFORE INSERT ON main.data_journal
     BEGIN SELECT keep_disk(); END`
  );
  team.call(
    `quotes.quote.${step}`,
    step === "send" ? send : { id, accepted: true }
  );
  return { id, deal, folders: [...folders.values()] };
};

const stateOf = (
  { call }: ReturnType<typeof reopen>,
  id: string
): Record<string, unknown> => call("quotes.quote.open", { id });

it("takes a quote whose sending was cut to its order summary", () => {
  const { deal, folders, id } = cutEverywhere("send");
  const seen = folders.map((folder) => {
    const program = reopen(folder);
    program.call("shell.day.start");
    const { state } = stateOf(program, id);
    expect(program.print("quote", id)).toContain("Hava hattı");
    if (state === "draft")
      program.call("quotes.quote.send", { id, reason: "Yeniden" });
    program.call("quotes.quote.decide", { id, accepted: true });
    expect(program.print("order-summary", id)).toContain("SIP2026");
    expect(program.call("sales.opportunity:get", deal)["state"]).toBe("done");
    return state;
  });
  // Before anything, after the discount's reason alone, and once numbered.
  expect(seen.slice(0, 3)).toEqual(["draft", "draft", "sent"]);
});

it("finishes a quote whose acceptance was cut, once", () => {
  const { deal, folders, id } = cutEverywhere("decide");
  const seen = folders.map((folder) => {
    const program = reopen(folder);
    const { order, state } = stateOf(program, id);
    program.call("shell.day.start");
    expect(program.print("quote", id)).toContain("Hava hattı");
    if (state === "sent")
      program.call("quotes.quote.decide", { id, accepted: true });
    const summary = program.print("order-summary", id);
    // The day it was accepted, not the day it was finished.
    expect(summary).toContain("SIP2026000000001");
    if (state === "accepted") expect(summary).not.toContain("24.12.2026");
    // The order alone kept, its opportunity is won by hand: it may as well have been reopened.
    const card = program.call("sales.opportunity:get", deal);
    if (card["state"] === "open")
      program.call("sales.opportunity.win", { id: deal });
    expect(program.call("sales.opportunity:get", deal)["state"]).toBe("done");
    return [
      state,
      order === null ? null : (order as { number: unknown }).number,
    ];
  });
  expect(seen.slice(0, 4)).toEqual([
    ["sent", null],
    ["accepted", null],
    ["accepted", null],
    ["accepted", "SIP2026000000001"],
  ]);
});

it("leaves an opportunity closed since as it is, and waits for a series that is closed", () => {
  const { deal, folders, id } = cutEverywhere("decide");
  const folder = folders[1] as string;
  const program = reopen(folder);
  program.call("sales.opportunity.win", { id: deal, amount: 5 });
  const turnSeries = ({ call }: typeof program, isActive: boolean): void => {
    const rows = call("quotes.series:list", {
      search: "",
      filters: {},
      limit: 50,
    })["rows"] as Record<string, unknown>[];
    const row = rows.find(({ prefix }) => prefix === "SIP");
    call("quotes.series:save", {
      id: row?.["id"],
      version: row?.["version"],
      is_active: isActive,
    });
  };
  turnSeries(program, false);
  program.call("shell.day.start");
  expect(stateOf(program, id)["order"]).toBeNull();
  turnSeries(program, true);
  program.close();
  const later = reopen(folder);
  later.call("shell.day.start");
  expect(later.print("order-summary", id)).toContain("SIP2026000000001");
  expect(later.call("sales.opportunity:get", deal)["won_amount"]).toBe(5);
});

it("takes back a yes that was cut before its order, or before the order had its number", () => {
  const { deal, folders, id } = cutEverywhere("decide");
  for (const folder of folders.slice(1, 4)) {
    const program = reopen(folder);
    expect(stateOf(program, id)["state"]).toBe("accepted");
    expect(program.call("quotes.quote.decide.reverse", { id })).toMatchObject({
      state: "sent",
      order: null,
    });
    expect(program.call("sales.opportunity:get", deal)["state"]).toBe("open");
    program.call("quotes.quote.decide", { id, accepted: true });
    expect(program.print("order-summary", id)).toContain("SIP2026");
  }
});
