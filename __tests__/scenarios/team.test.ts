// The staff, their goals, the product groups and taking the last step back.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const STAFF = "staff.employee";
const GOAL = "goals.goal";

it("lets nobody go whose name is on something", () => {
  const team = createTeam();
  const [ayse, veli] = [team.person("Ayşe"), team.person("Veli")];
  team.change(STAFF, veli, { email: "veli@example.com" });
  expect(team.get(STAFF, veli)["email"]).toBe("veli@example.com");
  team.change(STAFF, veli, { title: "Satış" });
  team.change(STAFF, veli, { email: null });
  expect(team.get(STAFF, veli)).toMatchObject({ email: null, title: "Satış" });
  team.opportunity(team.customer("Kaya"), ayse);
  expect(team.call("staff.openWork", { staff: ayse })).toMatchObject({
    opportunities: 1,
  });
  expect(team.keeps(STAFF, ayse)).toBe("BLOCKED");
  team.remove(STAFF, veli);
  team.undo();
  expect(team.get(STAFF, veli)["name"]).toBe("Veli");
});

it("leaves on a day that has come, and may come back", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const act = (what: string, more: object = {}) =>
    team.refusal(`staff.${what}`, { staff: ayse, ...more });
  expect(act("return")).toBe("WRONG_STATUS");
  expect(act("leave", { leftOn: "2026-12-23" })).toBe("INVALID");
  expect(act("return", { staff: "yok" })).toBe("NOT_FOUND");
  team.call("staff.leave", { staff: ayse, leftOn: "2026-12-22" });
  expect(act("leave", { leftOn: "2026-12-22" })).toBe("WRONG_STATUS");
  team.call("staff.return", { staff: ayse });
  expect(team.get(STAFF, ayse)).toMatchObject({ active: true, left_on: null });
});

it("sets a goal for a month, a quarter or a year", () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const group = team.save("catalog.group", { name: "Bakım" }).id;
  const goal = team.save(GOAL, {
    period: "month",
    starts_on: "2026-12-15",
    staff: ayse,
    product_group: group,
    amount: 10_000_000,
  }).id;
  team.save(GOAL, {
    period: "month",
    starts_on: "2026-12-01",
    amount: 20_000_000,
  });
  team.change(GOAL, goal, { amount: 15_000_000 });
  expect(team.get(GOAL, goal)).toMatchObject({
    period_name: "Aralık 2026",
    amount: 15_000_000,
  });
  const rows = (more: object = {}) =>
    team.call<{ rows: object[] }>("goals.progress", {
      period: "month",
      ...more,
    }).rows.length;
  expect([rows(), rows({ staff: ayse }), rows({ on: "2026-11-05" })]).toEqual([
    2, 1, 0,
  ]);
  expect(team.keeps("catalog.group", group)).toBe("BLOCKED");
  expect(team.comesBack(GOAL, goal)["amount"]).toBe(15_000_000);
  expect(team.list(GOAL)).toHaveLength(2);
});

it("has each product group once", () => {
  const team = createTeam();
  const group = team.save("catalog.group", { name: "Bakım" }).id;
  expect(team.refusal("catalog.group:save", { name: "BAKIM" })).toBe(
    "CONFLICT"
  );
  expect(team.list("catalog.group", {}, "bakım")).toHaveLength(1);
  team.change("catalog.group", group, { name: "Bakım ve onarım" });
  team.remove("catalog.group", group);
  expect(team.list("catalog.group")).toEqual([]);
});

it("takes the last step back, and says when there is none", () => {
  const team = createTeam();
  expect(team.call("core.undo.peek")).toBeNull();
  expect(team.refusal("core.undo", { step: 1 })).toBe("WRONG_STATUS");
  const ayse = team.person("Ayşe");
  team.call("staff.leave", { staff: ayse, leftOn: "2026-12-22" });
  expect(team.call("core.undo.peek")).toMatchObject({
    label: "Personel ayrıldı",
  });
  expect(team.undo()).toBe("Personel ayrıldı");
  expect(team.get(STAFF, ayse)["active"]).toBe(true);
});
