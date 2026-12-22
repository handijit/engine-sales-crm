// The customers, their people, and who is calling.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const ACCOUNT = "party.account";
const PERSON = "party.contact-person";

it("keeps a customer's sector and who is responsible", () => {
  const team = createTeam();
  const [ayse, veli] = [team.person("Ayşe"), team.person("Veli")];
  const kaya = team.customer("Kaya", { owner: ayse, sector: "Makine" });
  const demir = team.customer("Demir", { sector: null });
  expect(team.get(ACCOUNT, demir)).toMatchObject({ sector: null, owner: null });
  team.change(ACCOUNT, kaya, { sector: "Gıda", owner: veli });
  expect(team.get(ACCOUNT, kaya)).toMatchObject({
    sector: "Gıda",
    owner: veli,
  });
  expect(team.list(ACCOUNT, { owner: [veli] })).toHaveLength(1);
  team.change(ACCOUNT, kaya, { sector: null, owner: null });
  expect(team.get(ACCOUNT, kaya)).toMatchObject({ sector: null, owner: null });
  expect(
    team.list(ACCOUNT, { "last-contact": { from: "2026-01-01", to: null } })
  ).toEqual([]);
});

it("stays while something of theirs is kept, and comes back whole", () => {
  const team = createTeam();
  const kaya = team.customer("Kaya");
  const demir = team.customer("Demir");
  team.opportunity(kaya, team.person("Ayşe"));
  expect(team.keeps(ACCOUNT, kaya)).toBe("BLOCKED");
  team.remove(ACCOUNT, demir);
  team.undo();
  expect(team.get(ACCOUNT, demir)["name"]).toBe("Demir");
});

it("knows what each person is in a purchase", () => {
  const team = createTeam();
  const kaya = team.customer("Kaya");
  const can = team.save(PERSON, {
    account: kaya,
    name: "Can",
    role: "user",
    starts_on: "2026-01-01",
  }).id;
  expect(
    team.refusal(`${PERSON}:save`, {
      id: can,
      version: team.get(PERSON, can).version,
      ends_on: "2025-01-01",
    })
  ).toBe("INVALID");
  team.change(PERSON, can, { role: "buyer", ends_on: "2027-01-01" });
  expect(team.list(PERSON, { role: ["buyer"] })).toHaveLength(1);
  team.change(PERSON, can, { role: null });
  expect(team.get(PERSON, can)["role"]).toBeNull();
  team.change(PERSON, can, { role: null, title: "Usta", ends_on: null });
  expect(team.comesBack(PERSON, can)["title"]).toBe("Usta");
});

it("finds who is calling, and whom a new card may be", () => {
  const team = createTeam();
  const kaya = team.customer("Kaya", {
    phone: "+902241112233",
    email: "bilgi@example.com",
    tax_number: "1234567890",
  });
  team.save(PERSON, { account: kaya, name: "Can", phone: "+905321234567" });
  const caller = (phone: string) =>
    team.call<object[]>("party.caller.lookup", { phone });
  expect(caller("0532 123 45 67")).toMatchObject([
    { account: kaya, person: "Can", open_opportunities: 0 },
  ]);
  expect(caller("+90 224 111 22 33")).toMatchObject([{ person: null }]);
  expect(caller("532")).toEqual([]);

  const like = (what: object) =>
    team.call<object[]>("party.duplicates.find", what).length;
  expect(like({ name: "Kaya" })).toBe(1);
  expect(like({ email: "bilgi@example.com" })).toBe(1);
  expect(like({ taxNumber: "1234567890" })).toBe(1);
  // Somebody of the staff is no customer.
  team.save("staff.employee", { name: "Kaya Demirci", phone: "+905550001122" });
  expect(like({ phone: "+905550001122" })).toBe(0);
});

it("makes one of two only when they are two, as they were seen", () => {
  const team = createTeam();
  const [kaya, demir] = [team.customer("Kaya"), team.customer("Demir")];
  const merge = (input: object) =>
    team.refusal("party.duplicates.merge", {
      keep: kaya,
      version: 1,
      ...input,
    });
  expect(merge({ merge: kaya })).toBe("INVALID");
  expect(merge({ merge: demir, version: 99 })).toBe("CONFLICT");
  expect(merge({ merge: "yok" })).toBe("NOT_FOUND");
});
