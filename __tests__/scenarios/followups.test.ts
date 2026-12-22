// Whom to call: what closes a follow-up, and what a contract's change does to it.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Row } from "../support/sales";

const CONTRACT = "followups.contract-term";
const FOLLOWUP = "followups.followup";
const ACTIVITY = "activities.activity";

const createContracts = () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya", { owner: ayse });
  const contract = team.save(CONTRACT, {
    account: kaya,
    title: "Bakım",
    starts_on: "2026-01-20",
    ends_on: "2027-01-20",
    amount: 5_000_000,
  }).id;
  const open = (): readonly Row[] => team.list(FOLLOWUP, { status: ["open"] });
  const tasks = () => team.list(ACTIVITY, { status: ["planned"] }).length;
  return { ...team, ayse, kaya, contract, open, tasks };
};

it("is written when the contract is, and let go when it is said so", () => {
  const team = createContracts();
  expect(team.get(CONTRACT, team.contract)["notice_days"]).toBe(60);
  expect(
    team.refusal(`${CONTRACT}:save`, {
      account: team.kaya,
      title: "Ters",
      starts_on: "2026-02-01",
      ends_on: "2026-01-01",
    })
  ).toBe("INVALID");
  const [row] = team.open() as [Row];
  expect(team.tasks()).toBe(1);
  expect(team.keeps(FOLLOWUP, row.id)).toBe("WRONG_STATUS");
  expect(team.refusal(`${FOLLOWUP}.dismiss`, { id: "yok" })).toBe("NOT_FOUND");
  team.call(`${FOLLOWUP}.dismiss`, { id: row.id });
  expect(team.refusal(`${FOLLOWUP}.dismiss`, { id: row.id })).toBe(
    "WRONG_STATUS"
  );
  expect([team.open().length, team.tasks()]).toEqual([0, 0]);
  team.startDay();
  expect(team.open()).toEqual([]);
});

it("follows its contract: moved, renewed, gone", () => {
  const team = createContracts();
  // Only its amount changed: the same follow-up.
  const [before] = team.open() as [Row];
  team.change(CONTRACT, team.contract, { amount: 6_000_000 });
  expect(team.open()[0]?.id).toBe(before.id);
  team.change(CONTRACT, team.contract, { ends_on: "2027-12-01" });
  expect([team.open().length, team.tasks()]).toEqual([0, 0]);
  team.change(CONTRACT, team.contract, { ends_on: "2027-01-25" });
  expect([team.open().length, team.tasks()]).toEqual([1, 1]);

  const renew = { id: team.contract, endsOn: "2028-01-25" };
  expect(
    team.refusal(`${CONTRACT}.renew`, { ...renew, endsOn: "2027-01-25" })
  ).toBe("INVALID");
  team.call(`${CONTRACT}.renew`, renew);
  expect(team.get(CONTRACT, team.contract)).toMatchObject({
    starts_on: "2027-01-26",
    ends_on: "2028-01-25",
    amount: 6_000_000,
  });
  expect([team.open().length, team.tasks()]).toEqual([0, 0]);
  team.call(`${CONTRACT}.renew`, {
    ...renew,
    endsOn: "2029-01-25",
    amount: 7_000_000,
  });
  expect(team.get(CONTRACT, team.contract)["amount"]).toBe(7_000_000);
  team.change(CONTRACT, team.contract, {
    starts_on: "2026-02-10",
    ends_on: "2027-02-10",
  });
  team.remove(CONTRACT, team.contract);
  expect([team.open().length, team.tasks()]).toEqual([0, 0]);
});

it("closes with its own task, and opens with it again", () => {
  const team = createContracts();
  const [{ activity }] = team.open() as [Row];
  team.call(`${ACTIVITY}.complete`, { id: activity });
  expect(team.open()).toEqual([]);
  team.call(`${ACTIVITY}.reopen`, { id: activity });
  expect(team.open()).toHaveLength(1);
  // Its task called off by hand, the row is still there to be closed.
  team.call(`${ACTIVITY}.cancel`, { id: activity });
  team.call(`${FOLLOWUP}.dismiss`, { id: team.open()[0]?.id });
  expect(team.open()).toEqual([]);
});

it("goes without a task somebody took off the agenda", () => {
  const team = createContracts();
  const [{ activity }] = team.open() as [Row];
  team.call(`${ACTIVITY}.cancel`, { id: activity });
  team.change(CONTRACT, team.contract, { ends_on: "2027-12-01" });
  team.change(CONTRACT, team.contract, { ends_on: "2027-01-20" });
  const [again] = team.open() as [Row];
  expect(again["activity"]).toBeNull();
  team.call(`${FOLLOWUP}.dismiss`, { id: again.id });
  expect(team.open()).toEqual([]);
  team.remove(CONTRACT, team.contract);
  expect(
    team.refusal(`${CONTRACT}.renew`, {
      id: team.contract,
      endsOn: "2028-01-01",
    })
  ).toBe("NOT_FOUND");
});

it("ends a silence with any talk, not with a task or a note", () => {
  const team = createContracts();
  team.remove(CONTRACT, team.contract);
  const talk = (kind: string): string =>
    team.save(ACTIVITY, {
      kind,
      subject: "Konu",
      account: team.kaya,
      owner: team.ayse,
      ...(kind === "note" ? {} : { due_at: "2026-12-22T11:00" }),
    }).id;
  team.call(`${ACTIVITY}.complete`, { id: talk("call"), outcome: "Olumlu" });
  team.pass(120);
  team.startDay();
  expect(team.open()).toMatchObject([{ reason: "inactive" }]);
  talk("note");
  team.call(`${ACTIVITY}.complete`, { id: talk("task") });
  expect(team.open()).toHaveLength(1);
  team.call(`${ACTIVITY}.complete`, { id: talk("meeting") });
  expect([team.open().length, team.tasks()]).toEqual([0, 0]);
});

it("closes by itself when its reason is over", () => {
  const team = createContracts();
  team.remove(CONTRACT, team.contract);
  const call = team.save(ACTIVITY, {
    kind: "call",
    subject: "Arama",
    account: team.kaya,
    owner: team.ayse,
    due_at: "2026-12-22T11:00",
  }).id;
  team.call(`${ACTIVITY}.complete`, { id: call, outcome: "Olumlu" });
  team.pass(100);
  team.startDay();
  expect(team.open()).toHaveLength(1);
  // The rule waits longer now.
  team.call("core.settings.save", {
    key: "followups.inactiveDays",
    value: 200,
  });
  team.call("followups.scan");
  expect([team.open().length, team.tasks()]).toEqual([0, 0]);
});
