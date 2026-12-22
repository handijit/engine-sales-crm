// The agenda (engine document section 3.2): what is planned, done, moved, missed and called off.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const ACTIVITY = "activities.activity";
const PLAN = "activities.visit-plan";

const createAgenda = () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const kaya = team.customer("Kaya", { owner: ayse });
  const plan = (kind: string, more: object = {}): string =>
    team.save(ACTIVITY, {
      kind,
      subject: "Konu",
      account: kaya,
      owner: ayse,
      due_at: "2026-12-23T10:00",
      ...more,
    }).id;
  return { ...team, ayse, kaya, plan };
};

it("asks for whom and when it is", () => {
  const team = createAgenda();
  const bare = { kind: "call", subject: "Arama", owner: team.ayse };
  expect(
    team.refusal(`${ACTIVITY}:save`, { ...bare, due_at: "2026-12-23T10:00" })
  ).toBe("INVALID");
  expect(
    team.refusal(`${ACTIVITY}:save`, { ...bare, account: team.kaya })
  ).toBe("INVALID");
  const other = team.customer("Demir");
  const can = team.save("party.contact-person", {
    account: other,
    name: "Can",
  }).id;
  expect(
    team.refusal(`${ACTIVITY}:save`, {
      ...bare,
      account: team.kaya,
      contact: can,
      due_at: "2026-12-23T10:00",
    })
  ).toBe("INVALID");
  expect(team.refusal(`${ACTIVITY}.cancel`, { id: "yok" })).toBe("NOT_FOUND");
});

it("keeps what was done, and takes it back only when it is said so", () => {
  const team = createAgenda();
  const id = team.plan("call");
  expect(team.refusal(`${ACTIVITY}.reopen`, { id })).toBe("WRONG_STATUS");
  expect(team.refusal(`${ACTIVITY}.complete`, { id })).toBe("INVALID");
  const { next } = team.call<{ next: string }>(`${ACTIVITY}.complete`, {
    id,
    outcome: "Teklif istiyor",
    next: { kind: "task", subject: "Teklif", dueAt: "2026-12-24T09:00" },
  });
  expect(team.get(ACTIVITY, next)).toMatchObject({
    account: team.kaya,
    owner: team.ayse,
    status: "planned",
  });
  for (const [act, more] of [
    ["complete", { outcome: "yine" }],
    ["cancel", {}],
    ["move", { dueAt: "2026-12-25T10:00" }],
  ] as const)
    expect(team.refusal(`${ACTIVITY}.${act}`, { id, ...more })).toBe(
      "WRONG_STATUS"
    );
  expect(
    team.refusal(`${ACTIVITY}:save`, {
      id,
      version: team.get(ACTIVITY, id).version,
      subject: "Başka",
    })
  ).toBe("WRONG_STATUS");
  team.call(`${ACTIVITY}.reopen`, { id });
  expect(team.get(ACTIVITY, id)).toMatchObject({
    status: "planned",
    due_at: "2026-12-23T10:00",
  });
  // A task needs no result.
  team.call(`${ACTIVITY}.complete`, { id: next });
  expect(team.get(ACTIVITY, next)["status"]).toBe("done");
});

it("moves, calls off and lists the days of one person or of everybody", () => {
  const team = createAgenda();
  const veli = team.person("Veli");
  const moved = team.plan("meeting");
  const off = team.plan("email");
  team.plan("task", { owner: veli, due_at: "2026-12-21T10:00" });
  team.call(`${ACTIVITY}.move`, { id: moved, dueAt: "2026-12-24T15:00" });
  team.call(`${ACTIVITY}.cancel`, { id: off });
  const days = { from: "2026-12-22", to: "2026-12-24" };
  const agenda = (more: object = {}) =>
    team
      .call<{ id: string; is_late: boolean }[]>("activities.agenda", {
        ...days,
        ...more,
      })
      .map((row) => row.is_late);
  expect(agenda()).toEqual([false]);
  expect(agenda({ late: true })).toEqual([true, false]);
  expect(agenda({ late: true, owner: team.ayse })).toEqual([false]);
  expect(team.list(ACTIVITY, { late: true })).toHaveLength(1);
  expect(team.list(ACTIVITY, { late: false })).toHaveLength(3);
  expect(
    team.list(ACTIVITY, { due: { from: "2026-12-24", to: null } })
  ).toHaveLength(1);
});

it("writes a note as done, and lets a missed one be planned again", () => {
  const team = createAgenda();
  const note = team.plan("note", { due_at: null });
  expect(team.get(ACTIVITY, note)).toMatchObject({
    status: "done",
    done_at: "2026-12-22T11:00",
  });
  expect(team.refusal(`${ACTIVITY}.reopen`, { id: note })).toBe("WRONG_STATUS");

  const visit = team.plan("visit");
  team.pass(3);
  team.startDay();
  expect(team.get(ACTIVITY, visit)["status"]).toBe("missed");
  const reminders = () =>
    team
      .list(ACTIVITY, { kind: ["task"], status: ["planned"] })
      .filter(({ subject }) => String(subject).startsWith("Yapılmayan"));
  expect(reminders()).toHaveLength(1);
  // Only its words change: it stays missed.
  team.change(ACTIVITY, visit, { subject: "Keşif" });
  expect(team.get(ACTIVITY, visit)["status"]).toBe("missed");
  team.change(ACTIVITY, visit, { due_at: "2026-12-28T10:00" });
  expect(team.get(ACTIVITY, visit)["status"]).toBe("planned");
  team.call(`${ACTIVITY}.complete`, { id: visit, outcome: "Gidildi" });
  expect(reminders()).toHaveLength(0);
});

it("follows a visit plan that changes, rests and goes", () => {
  const team = createAgenda();
  const visits = () =>
    team
      .list(ACTIVITY, { kind: ["visit"], status: ["planned"] })
      .map(({ due_on }) => due_on);
  const plan = team.save(PLAN, {
    account: team.kaya,
    owner: team.ayse,
    frequency: "weekly",
    starts_on: "2026-12-15",
  }).id;
  expect(team.get(PLAN, plan)).toMatchObject({
    next_due_on: "2026-12-22",
    active: true,
  });
  const weekly = visits();
  expect(weekly.length).toBeGreaterThan(1);
  expect(
    team.refusal(`${PLAN}:save`, {
      account: team.kaya,
      owner: team.ayse,
      frequency: "monthly",
      starts_on: "2026-12-24",
    })
  ).toBe("CONFLICT");
  team.change(PLAN, plan, { frequency: "quarterly", starts_on: "2026-12-29" });
  expect(visits()).toEqual(["2026-12-29"]);
  team.change(PLAN, plan, { active: false });
  expect(visits()).toEqual([]);
  team.change(PLAN, plan, { active: true });
  team.remove(PLAN, plan);
  expect(visits()).toEqual([]);
});

it("plans on past the last year whose holidays are known", () => {
  const team = createTeam("2040-01-10T08:00:00Z");
  const plan = team.save(PLAN, {
    account: team.customer("Kaya"),
    owner: team.person("Ayşe"),
    frequency: "weekly",
    starts_on: "2040-01-12",
  });
  expect(plan["next_due_on"]).toBe("2040-01-12");
  expect(team.list(ACTIVITY, { kind: ["visit"] }).length).toBeGreaterThan(1);
});
