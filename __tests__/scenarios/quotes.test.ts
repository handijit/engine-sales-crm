// The quotes beside the document's own scenarios.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const QUOTE = "quotes.quote";

const createQuotes = () => {
  const team = createTeam();
  const kaya = team.customer("Kaya");
  const deal = team.opportunity(kaya, team.person("Ayşe"));
  return { ...team, kaya, deal };
};

it("is written on its own page until it is sent", () => {
  const team = createQuotes();
  expect(team.refusal(`${QUOTE}:save`, { opportunity: "yok" })).toBeDefined();
  const id = team.save(QUOTE, { opportunity: team.deal }).id;
  expect(team.refusal(`${QUOTE}:save`, { opportunity: team.deal })).toBe(
    "CONFLICT"
  );
  expect(
    team.refusal(`${QUOTE}:save`, { id, version: 1, opportunity: team.deal })
  ).toBe("WRONG_STATUS");
  expect(team.refusal(`${QUOTE}.open`, { id: "yok" })).toBe("NOT_FOUND");
  expect(team.refusal(`${QUOTE}.send`, { id })).toBe("INVALID");
  expect(team.refusal(`${QUOTE}.decide`, { id, accepted: true })).toBe(
    "WRONG_STATUS"
  );
  expect(() =>
    team.write(id, [{ unitPrice: 10_000 }], { validUntil: "2026-12-01" })
  ).toThrow(/Geçerlilik günü teklif gününden/u);

  const page = team.write(id, [{ unitPrice: 10_000 }]) as unknown as {
    readonly lines: readonly { readonly id: string }[];
  };
  // A line written again is the same line.
  const again = team.write(id, [
    { ...page.lines[0], unitPrice: 20_000 },
    { unitPrice: 5000 },
  ]) as unknown as typeof page;
  expect(again.lines).toHaveLength(2);
  expect(again.lines[0]?.id).toBe(page.lines[0]?.id);

  team.comesBack(QUOTE, id);
  expect(team.list(QUOTE, { state: ["draft"] })).toHaveLength(1);
  expect(team.list(QUOTE, { state: ["sent", "expired"] })).toEqual([]);

  team.pass(60);
  expect(team.refusal(`${QUOTE}.send`, { id })).toBe("INVALID");
});

it("stays as it was sent, and a version begun falls with the answer", () => {
  const team = createQuotes();
  const id = team.quote(team.deal, [{ unitPrice: 100_000 }]);
  team.call(`${QUOTE}.send`, { id });
  expect(team.keeps(QUOTE, id)).toBe("WRONG_STATUS");
  expect(team.refusal(`${QUOTE}:save`, { opportunity: team.deal })).toBe(
    "CONFLICT"
  );
  team.pass(30);
  expect(team.call(`${QUOTE}.open`, { id })).toMatchObject({
    state: "expired",
  });
  // Its reminder is about the quote, whatever is changed in it.
  team.startDay();
  const [task] = team.list("activities.activity", { kind: ["task"] });
  const reminder = team.change("activities.activity", task?.id as string, {
    subject: "Teklifi sor",
  });
  expect(reminder).toMatchObject({ account: team.kaya, quote_id: id });
  const next = team.call<{ id: string }>(`${QUOTE}.newRevision`, { id }).id;
  team.call(`${QUOTE}.decide`, { id, accepted: false, reason: "Pahalı" });
  expect(team.refusal(`${QUOTE}.open`, { id: next })).toBe("NOT_FOUND");
  expect(team.refusal(`${QUOTE}.newRevision`, { id })).toBe("WRONG_STATUS");
  team.call("sales.opportunity.win", { id: team.deal });
  expect(team.refusal(`${QUOTE}:save`, { opportunity: team.deal })).toBe(
    "WRONG_STATUS"
  );
});

it("is started from the customer alone, its opportunity opened in the same act", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya", { owner: ayse });
  const start = (input: object): string =>
    team.call<{ id: string }>(`${QUOTE}.start`, input).id;
  const first = start({ account: kaya });
  const [deal] = team.list("sales.opportunity");
  expect(deal).toMatchObject({
    name: "22.12.2026 teklifi",
    account: kaya,
    owner: ayse,
    decision_date: "2027-01-21",
    state: "open",
  });
  expect(team.get(QUOTE, first)["opportunity"]).toBe(deal?.id);

  const open = team.opportunity(kaya, ayse);
  const other = team.opportunity(kaya, ayse, { name: "Yedek parça" });
  const second = start({ account: kaya, opportunity: open });
  expect(team.get(QUOTE, second)["opportunity"]).toBe(open);
  expect(team.list("sales.opportunity")).toHaveLength(3);
  expect(team.call(`${QUOTE}.startOf`, { account: kaya })).toEqual({
    owner: ayse,
    opportunities: expect.arrayContaining([
      expect.objectContaining({ id: open, quote: second }),
      expect.objectContaining({ id: other, quote: null }),
    ]) as unknown,
  });
});

it("is not started for another customer's job, nor half", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya");
  const deniz = team.customer("Deniz");
  const deal = team.opportunity(kaya, ayse);
  const start = `${QUOTE}.start`;
  expect(team.refusal(start, { account: deniz, opportunity: deal })).toBe(
    "INVALID"
  );
  // The only one who works here is whose job it is; with two the user says it.
  expect(team.call(`${QUOTE}.startOf`, { account: deniz })).toMatchObject({
    owner: ayse,
  });
  const berk = team.person("Berk");
  expect(team.refusal(start, { account: deniz })).toBe("INVALID");
  // A quote that cannot be opened leaves no opportunity behind.
  const [series] = team.list("sales.opportunity");
  const { raw } = team.engine.db;
  raw.exec(
    `CREATE TEMP TRIGGER cut BEFORE INSERT ON main.commercialdocument_document
     BEGIN SELECT RAISE(ABORT, 'cut off'); END`
  );
  expect(() => team.call(start, { account: deniz, owner: berk })).toThrow(
    "cut off"
  );
  raw.exec("DROP TRIGGER cut");
  expect(team.list("sales.opportunity").map(({ id }) => id)).toEqual([
    series?.id,
  ]);
  team.call(start, { account: deniz, owner: berk });
  expect(team.list("sales.opportunity")).toHaveLength(2);
});

const createStarted = () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya", { owner: ayse });
  const quote = team.call<{ id: string }>(`${QUOTE}.start`, {
    account: kaya,
  }).id;
  const deal = team.get(QUOTE, quote)["opportunity"] as string;
  const deals = () => team.list("sales.opportunity").map(({ id }) => id);
  const goes = () =>
    team.call<{ opportunity: { goesWithDraft: boolean } }>(`${QUOTE}.open`, {
      id: quote,
    }).opportunity.goesWithDraft;
  return { ...team, ayse, kaya, quote, deal, deals, goes };
};
type Started = ReturnType<typeof createStarted>;

it("takes the opportunity opened behind it along when its draft is deleted, and back", () => {
  const team = createStarted();
  const { deal, deals, quote } = team;
  team.write(quote, [{ unitPrice: 100_000 }]);
  const { subtotal } = team.get(QUOTE, quote);
  expect(subtotal).toBeGreaterThan(0);
  expect(team.goes()).toBe(true);
  // Taken back by the notice's step and by the record's own restore, and deleted again after each.
  team.remove(QUOTE, quote);
  expect([deals(), team.list(QUOTE)]).toEqual([[], []]);
  team.undo();
  expect(deals()).toEqual([deal]);
  expect(team.get(QUOTE, quote)["subtotal"]).toBe(subtotal);
  expect(team.comesBack(QUOTE, quote)["opportunity"]).toBe(deal);
  expect(deals()).toEqual([deal]);
  expect(team.goes()).toBe(true);
  team.remove(QUOTE, quote);
  expect(deals()).toEqual([]);
});

it("knows an opportunity worked on after the journal of that time is packed", () => {
  const untouched = createStarted();
  untouched.pack();
  expect(untouched.goes()).toBe(true);
  const team = createStarted();
  team.change("sales.opportunity", team.deal, { name: "Büyük iş" });
  expect(team.goes()).toBe(false);
  team.pack();
  expect(team.goes()).toBe(false);
  team.remove(QUOTE, team.quote);
  expect(team.deals()).toEqual([team.deal]);
});

it("keeps the opportunity of a file that no longer says when its quote was made", () => {
  const team = createStarted();
  expect(team.goes()).toBe(true);
  team.engine.data.db.exec("DELETE FROM data_journal");
  expect(team.goes()).toBe(false);
  team.remove(QUOTE, team.quote);
  expect(team.deals()).toEqual([team.deal]);
});

it("deletes neither the draft nor its opportunity when one of them cannot be", () => {
  const team = createStarted();
  const { version } = team.get(QUOTE, team.quote);
  const { raw } = team.engine.db;
  raw.exec(
    `CREATE TEMP TRIGGER cut BEFORE UPDATE OF deleted_at ON main.casefile_file
     BEGIN SELECT RAISE(ABORT, 'cut off'); END`
  );
  expect(() =>
    team.call(`${QUOTE}:remove`, { id: team.quote, version })
  ).toThrow();
  raw.exec("DROP TRIGGER cut");
  expect(team.deals()).toEqual([team.deal]);
  expect(team.list(QUOTE)).toHaveLength(1);
});

const activity = (team: Started, more: object): unknown =>
  team.save("activities.activity", {
    account: team.kaya,
    opportunity: team.deal,
    owner: team.ayse,
    subject: "Fiyat",
    due_at: "2027-01-04T10:00",
    ...more,
  });

it.each<[string, (team: Started) => unknown]>([
  ["a task", (team) => activity(team, { kind: "task" })],
  ["a talk", (team) => activity(team, { kind: "call" })],
  ["a note", (team) => activity(team, { kind: "note" })],
  [
    "a file",
    ({ deal, engine }) =>
      engine.db.raw.exec(
        `INSERT INTO attachment_document (id, created_at, updated_at, entity_type, entity_id, title, file_name)
         VALUES ('${"a".repeat(36)}', '2026-12-22', '2026-12-22', 'opportunity.opportunity',
           '${deal}', 'Şartname', 'sartname.pdf')`
      ),
  ],
  [
    "a new name",
    ({ change, deal }) =>
      change("sales.opportunity", deal, { name: "Dolum hattı" }),
  ],
  [
    "an amount",
    ({ change, deal }) => change("sales.opportunity", deal, { amount: 5_000 }),
  ],
  [
    "another stage",
    ({ call, deal, named }) =>
      call("sales.opportunity.move", {
        id: deal,
        stage: named("sales.stage", "Görüşüldü"),
      }),
  ],
])("leaves the opportunity open when it has %s", (_what, put) => {
  const team = createStarted();
  put(team);
  expect(team.goes()).toBe(false);
  team.remove(QUOTE, team.quote);
  expect(team.deals()).toEqual([team.deal]);
});

it("leaves an opportunity the user opened, and one with another quote", () => {
  const { call, deal, get, kaya, list, remove, write } = createQuotes();
  remove(
    QUOTE,
    call<{ id: string }>(`${QUOTE}.start`, { account: kaya, opportunity: deal })
      .id
  );
  expect(list("sales.opportunity")).toHaveLength(1);

  const first = call<{ id: string }>(`${QUOTE}.start`, { account: kaya }).id;
  write(first, [{ unitPrice: 100_000 }]);
  call(`${QUOTE}.send`, { id: first });
  const { id } = call<{ id: string }>(`${QUOTE}.newRevision`, { id: first });
  remove(QUOTE, id);
  expect(get(QUOTE, first)["state"]).toBe("sent");
  expect(list("sales.opportunity")).toHaveLength(2);
});
