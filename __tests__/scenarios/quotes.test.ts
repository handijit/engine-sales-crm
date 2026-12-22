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
