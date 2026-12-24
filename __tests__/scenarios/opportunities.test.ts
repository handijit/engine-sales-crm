// The funnel beside the document's own scenarios: its stages, reasons, rivals and refusals.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const OPPORTUNITY = "sales.opportunity";
const STAGE = "sales.stage";
const REASON = "sales.lost-reason";

const createFunnel = () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya");
  return { ...team, ayse, kaya };
};

it("keeps an opportunity's people, group and stage as its form says", () => {
  const team = createFunnel();
  const [can, ece] = ["Can", "Ece"].map(
    (name, index) =>
      team.save("party.contact-person", {
        account: team.kaya,
        name,
        ...(index === 0 ? { role: "decision_maker" } : {}),
      }).id
  ) as [string, string];
  const group = team.save("catalog.group", { name: "Bakım" }).id;
  const id = team.opportunity(team.kaya, team.ayse, { people: [can] });
  team.change(OPPORTUNITY, id, {
    name: "Üç yıllık bakım",
    people: [can, ece],
    product_group: group,
    note: "Acele",
    stage: team.named(STAGE, "Görüşüldü"),
  });
  expect(team.get(OPPORTUNITY, id)).toMatchObject({
    name: "Üç yıllık bakım",
    people_names: ["Can", "Ece"],
    product_group_name: "Bakım",
    note: "Acele",
    stage_name: "Görüşüldü",
  });
  team.change(OPPORTUNITY, id, { people: [ece] });
  expect(team.get(OPPORTUNITY, id)["people_names"]).toEqual(["Ece"]);
  // A form that names one field changes that one.
  team.change(OPPORTUNITY, id, { amount: null });
  team.change(OPPORTUNITY, id, { people: null, note: null });
  expect(team.get(OPPORTUNITY, id)).toMatchObject({
    name: "Üç yıllık bakım",
    amount: null,
    people: [],
    product_group: group,
  });
  expect(team.keeps("catalog.group", group)).toBe("BLOCKED");
  team.call(`${OPPORTUNITY}.move`, {
    id,
    stage: team.named(STAGE, "Görüşüldü"),
  });
  team.call(`${OPPORTUNITY}.win`, { id });
  expect(team.get(OPPORTUNITY, id)["won_amount"]).toBe(0);
});

it("closes once, and opens again when it is said so", () => {
  const team = createFunnel();
  const id = team.opportunity(team.kaya, team.ayse);
  const price = team.named(REASON, "Fiyat");
  const refused = (act: string, more: object = {}) =>
    team.refusal(`${OPPORTUNITY}.${act}`, { id, ...more });
  expect(refused("reopen")).toBe("WRONG_STATUS");
  expect(refused("move", { stage: "yok" })).toBe("NOT_FOUND");
  expect(refused("move", { stage: team.named(STAGE, "Kazanıldı") })).toBe(
    "WRONG_STATUS"
  );
  expect(refused("lose", { reason: "yok" })).toBe("INVALID");
  expect(refused("lose", { reason: price, recontactOn: "2026-12-22" })).toBe(
    "INVALID"
  );
  expect(refused("defer", { reopenOn: "2026-12-22" })).toBe("INVALID");
  expect(team.refusal(`${OPPORTUNITY}.win`, { id: "yok", amount: null })).toBe(
    "NOT_FOUND"
  );

  team.call(`${OPPORTUNITY}.defer`, { id, reopenOn: "2027-02-01" });
  // Put off again for longer: it comes back to where it was.
  team.call(`${OPPORTUNITY}.defer`, { id, reopenOn: "2027-03-01" });
  expect(refused("move", { stage: team.named(STAGE, "Pazarlık") })).toBe(
    "WRONG_STATUS"
  );
  team.change(OPPORTUNITY, id, { note: "Bekliyor" });
  team.call(`${OPPORTUNITY}.lose`, { id, reason: price, note: "Pahalı" });
  expect(team.get(OPPORTUNITY, id)).toMatchObject({
    state: "cancelled",
    lost_note: "Pahalı",
    competitor: null,
  });
  expect(refused("win")).toBe("WRONG_STATUS");
  expect(
    team.refusal(`${OPPORTUNITY}:save`, {
      id,
      version: team.get(OPPORTUNITY, id).version,
      note: "x",
    })
  ).toBe("WRONG_STATUS");
  team.call(`${OPPORTUNITY}.reopen`, { id });
  expect(team.get(OPPORTUNITY, id)).toMatchObject({
    state: "open",
    stage_name: "Yeni",
  });
});

it("goes with nothing left behind, unless a quote was made of it", () => {
  const team = createFunnel();
  const id = team.opportunity(team.kaya, team.ayse);
  team.comesBack(OPPORTUNITY, id);
  expect(team.list(OPPORTUNITY)).toHaveLength(1);
  team.quote(id, [{ unitPrice: 100_000 }]);
  expect(team.keeps(OPPORTUNITY, id)).toBe("BLOCKED");
});

it("shows what each person has, by its day", () => {
  const team = createFunnel();
  const veli = team.person("Veli");
  team.opportunity(team.kaya, team.ayse, { decision_date: "2026-12-20" });
  team.opportunity(team.kaya, veli, { decision_date: "2027-03-01" });
  const forecast = (input: object) =>
    team.call<{ amount: number }>("sales.forecast", input).amount;
  expect(forecast({ owner: veli })).toBe(10_000_000);
  expect(forecast({ to: "2026-12-31" })).toBe(10_000_000);
  expect(forecast({ from: "2026-01-01" })).toBe(20_000_000);
  const cards = team.call<{ cards: { is_overdue: boolean }[] }[]>(
    "sales.board",
    { owner: team.ayse }
  );
  expect(cards[0]?.cards).toMatchObject([{ is_overdue: true }]);
  expect(team.list(OPPORTUNITY, { overdue: true })).toHaveLength(1);
  expect(team.list(OPPORTUNITY, { overdue: false })).toHaveLength(2);
  expect(
    team.list(OPPORTUNITY, { decision: { from: "2027-01-01", to: null } })
  ).toHaveLength(1);
});

it("has the stages the business says, one open at least", () => {
  const team = createFunnel();
  const won = team.named(STAGE, "Kazanıldı");
  expect(team.keeps(STAGE, won)).toBe("BLOCKED");
  team.change(STAGE, won, { name: "Kazandık" });
  expect(
    team.refusal(`${STAGE}:save`, {
      id: won,
      version: team.get(STAGE, won).version,
      probability: 10,
    })
  ).toBe("WRONG_STATUS");
  expect(team.get(STAGE, won)["probability"]).toBe(10_000);
  const used = team.named(STAGE, "Yeni");
  team.opportunity(team.kaya, team.ayse);
  expect(team.keeps(STAGE, used)).toBe("BLOCKED");
  const trial = team.save(STAGE, { name: "Deneme", probability: 3000 }).id;
  expect(team.comesBack(STAGE, trial)["name"]).toBe("Deneme");
  const id = team.opportunity(team.kaya, team.ayse, { stage: trial });
  team.call(`${OPPORTUNITY}.win`, { id });
  const [first] = team.list(OPPORTUNITY, { state: ["open"] });
  team.call(`${OPPORTUNITY}.win`, { id: first?.id, amount: 1 });
  const open = team
    .list(STAGE)
    .filter(({ state }) => state === "open")
    .map((stage) => stage.id);
  for (const each of open.slice(1)) team.remove(STAGE, each);
  expect(team.keeps(STAGE, open[0] as string)).toBe("BLOCKED");
});

it("has its own reasons and rivals, each name once", () => {
  const team = createFunnel();
  const price = team.named(REASON, "Fiyat");
  expect(team.refusal(`${REASON}:save`, { name: "fiyat" })).toBe("CONFLICT");
  const reason = team.save(REASON, { name: "Ödeme şartı" }).id;
  team.change(REASON, reason, { active: false });
  expect(team.get(REASON, reason)).toMatchObject({
    name: "Ödeme şartı",
    active: false,
  });
  team.change(REASON, reason, { name: "Vade" });
  expect(team.get(REASON, reason)["active"]).toBe(false);
  team.remove(REASON, reason);
  const [rival, other] = ["Rakip", "Öteki"].map(
    (name) => team.save("sales.competitor", { name }).id
  ) as [string, string];
  team.call(`${OPPORTUNITY}.lose`, {
    id: team.opportunity(team.kaya, team.ayse),
    reason: price,
    competitor: rival,
  });
  expect(team.keeps(REASON, price)).toBe("BLOCKED");
  expect(team.keeps("sales.competitor", rival)).toBe("BLOCKED");
  team.remove("sales.competitor", other);
  expect(team.list("sales.competitor")).toHaveLength(1);
});
