import { packJournal } from "@handijitcom/data/sqlite";
import type { CrmWorld } from "@handijitcom/engine-sales-crm/sqlite";
import { createTestWorld } from "@handijitcom/engine-sales-crm/testing";
import type { TestWorld } from "@handijitcom/engine-sales-crm/testing";
import { onTestFinished } from "vitest";

type Row = Record<string, unknown> & {
  readonly id: string;
  readonly version: number;
};

/** A Tuesday, 11:00 in Istanbul. */
const START = "2026-12-22T08:00:00Z";
const DAY = 86_400_000;

type Line = {
  readonly description?: string;
  readonly quantity?: number;
  readonly unit?: string;
  readonly unitPrice: number;
  readonly discount?: number;
};

/** A sales team at work for a test: its clock, its people and the steps every scenario takes. */
const createTeam = (start = START, { isWatched = true } = {}) => {
  let moment = Date.parse(start);
  let opened: CrmWorld | undefined;
  const world: TestWorld = createTestWorld({
    isWatched,
    now: () => moment,
    sector: {
      operations: (engine) => {
        opened = engine;
        return {};
      },
    },
  });
  onTestFinished(world.close);
  const { call, refusal } = world;

  const save = (channel: string, values: object): Row =>
    call<Row>(`${channel}:save`, values);
  const get = (channel: string, id: string): Row =>
    call<Row>(`${channel}:get`, id);
  const change = (channel: string, id: string, values: object): Row =>
    save(channel, { id, version: get(channel, id).version, ...values });
  const remove = (channel: string, id: string): Row =>
    call<Row>(`${channel}:remove`, { id, version: get(channel, id).version });
  /** Removes a row and brings it back, as "Geri al" on the notice does. */
  const comesBack = (channel: string, id: string): Row => {
    const { version } = remove(channel, id);
    return call<Row>(`${channel}:restore`, { id, version });
  };
  /** What the refusal of a removal is. */
  const keeps = (channel: string, id: string): string | undefined =>
    refusal(`${channel}:remove`, { id, version: get(channel, id).version });
  const list = (
    channel: string,
    filters: object = {},
    search = ""
  ): readonly Row[] =>
    call<{ rows: Row[] }>(`${channel}:list`, {
      search,
      filters,
      limit: 100,
    }).rows;
  const named = (channel: string, name: string): string =>
    (list(channel).find((row) => row["name"] === name) as Row).id;

  const person = (name: string): string => save("staff.employee", { name }).id;
  const customer = (name: string, more: object = {}): string =>
    save("party.account", { kind: "company", name, ...more }).id;
  const opportunity = (
    account: string,
    owner: string,
    more: object = {}
  ): string =>
    save("sales.opportunity", {
      name: "Yıllık bakım",
      account,
      owner,
      stage: named("sales.stage", "Yeni"),
      amount: 10_000_000,
      decision_date: "2027-01-15",
      ...more,
    }).id;
  const write = (quote: string, lines: readonly Line[], more: object = {}) => {
    const page = call<{ version: number; validUntil: string }>(
      "quotes.quote.open",
      { id: quote }
    );
    return call<Row>("quotes.quote.write", {
      id: quote,
      version: page.version,
      validUntil: page.validUntil,
      lines: lines.map((line) => ({
        description: "Bakım",
        quantity: 10_000,
        vatRate: 2000,
        ...line,
      })),
      ...more,
    });
  };
  /** A quote of an opportunity, its lines written. */
  const quote = (opportunityId: string, lines: readonly Line[]): string => {
    const { id } = save("quotes.quote", { opportunity: opportunityId });
    write(id, lines);
    return id;
  };

  return {
    ...world,
    call,
    refusal,
    engine: opened as CrmWorld,
    save,
    get,
    change,
    remove,
    keeps,
    comesBack,
    list,
    named,
    person,
    customer,
    opportunity,
    quote,
    write,
    /** Takes the last step back, as "Geri al" does while its message is the last. */
    undo: () =>
      call<{ label: string }>("core.undo", {
        step: call<{ step: number }>("core.undo.peek").step,
      }).label,
    now: () => moment,
    startDay: () => call("shell.day.start"),
    /** The clock moves on by days, at the same hour. */
    pass: (days: number): void => {
      moment += days * DAY;
    },
    /** What the program does at rest with a journal older than 90 days: its rows are packed away. */
    pack: (): void => {
      const { data } = opened as CrmWorld;
      moment += 100 * DAY;
      data.transaction(() => {
        for (let count = 0; count < 2500; count += 1)
          data.journal.event({
            type: "test.filler",
            table: "crm_setting",
            rowId: "filler",
          });
      });
      moment += 100 * DAY;
      if (
        packJournal(data.db, data.transaction, {
          before: data.now(),
          limit: 100,
        }) === 0
      )
        throw new Error("Nothing was packed");
    },
    passMinutes: (minutes: number): void => {
      moment += minutes * 60_000;
    },
  };
};

type Team = ReturnType<typeof createTeam>;

export type { Row, Team };
export { createTeam };
