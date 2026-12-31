// The leads beside the document's own scenarios: what closes one, and what is refused.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const LEAD = "leads.lead";
const RULE = "leads.rule";

const createLeads = () => {
  const team = createTeam();
  const web = team.named("leads.source", "Web");
  const lead = (more: object = {}): string =>
    team.save(LEAD, { company_name: "Kaya", source: web, ...more }).id;
  return { ...team, web, lead };
};

it("asks for a name, and lets somebody go with a reason or without", () => {
  const team = createLeads();
  expect(team.refusal(`${LEAD}:save`, { source: team.web })).toBe("INVALID");
  const id = team.lead({ company_name: null, person_name: "Can" });
  expect(team.get(LEAD, id)["name"]).toBe("Can");
  expect(team.refusal(`${LEAD}.reopen`, { lead: id })).toBe("WRONG_STATUS");
  expect(team.refusal(`${LEAD}.qualify`, { lead: "yok" })).toBe("NOT_FOUND");
  team.change(LEAD, id, { interest: "Bakım" });
  team.call(`${LEAD}.disqualify`, { lead: id, reason: "Bölge dışı" });
  expect(team.refusal(`${LEAD}.qualify`, { lead: id })).toBe("WRONG_STATUS");
  team.call(`${LEAD}.reopen`, { lead: id });
  expect(team.get(LEAD, id)).toMatchObject({
    status: "new",
    disqualify_reason: null,
  });
  team.call(`${LEAD}.logContact`, {
    lead: id,
    kind: "call",
    outcome: "Aradı",
  });
  team.call(`${LEAD}.disqualify`, { lead: id, reason: "" });
  expect(team.get(LEAD, id)["disqualify_reason"]).toBe("Neden yazılmadı");
  team.call(`${LEAD}.reopen`, { lead: id });
  expect(team.get(LEAD, id)["status"]).toBe("contacted");
  team.remove(LEAD, id);
  expect(team.undo()).toBeTypeOf("string");
  expect(team.get(LEAD, id)["name"]).toBe("Can");
});

it("reminds once of a lead nobody called, until somebody does", () => {
  const team = createLeads();
  const [spoken, gone] = [team.lead(), team.lead({ company_name: "Demir" })];
  team.pass(2);
  team.startDay();
  expect(team.list(LEAD, { late: true })).toHaveLength(2);
  expect(team.list(LEAD, { late: false, unowned: true })).toHaveLength(2);
  const open = () =>
    team.list("activities.activity", { status: ["planned"] }).length;
  expect(open()).toBe(2);
  // Uygun, then spoken to: it stays "Uygun".
  team.call(`${LEAD}.qualify`, { lead: spoken });
  const visit = {
    kind: "visit",
    subject: "Keşif",
    lead: spoken,
    owner: team.person("Ayşe"),
    due_at: "2026-12-24T12:00",
  };
  const activity = team.save("activities.activity", visit).id;
  expect(open()).toBe(3);
  team.call("activities.activity.complete", { id: activity, outcome: "Oldu" });
  expect(open()).toBe(1);
  expect(team.get(LEAD, spoken)).toMatchObject({
    status: "qualified",
    is_late: false,
  });
  // The second contact says nothing new about the first.
  const first = team.get(LEAD, spoken)["first_contact_at"];
  team.passMinutes(30);
  team.call(`${LEAD}.logContact`, {
    lead: spoken,
    kind: "email",
    outcome: "Yazıldı",
  });
  expect(team.get(LEAD, spoken)["first_contact_at"]).toBe(first);
  team.call(`${LEAD}.disqualify`, { lead: gone, reason: "Kapanmış" });
  expect(open()).toBe(0);
});

it("becomes a customer already there, or a person of their own", () => {
  const team = createLeads();
  const kaya = team.customer("Kaya");
  const id = team.lead();
  expect(team.refusal(`${LEAD}.convert`, { lead: id })).toBe("INVALID");
  // What the customer's own form would refuse, the conversion refuses too.
  expect(
    team.refusal(`${LEAD}.convert`, {
      lead: id,
      newAccount: { kind: "company", name: "" },
    })
  ).toBe("INVALID");
  const planned = team.save("activities.activity", {
    kind: "call",
    subject: "Arama",
    lead: id,
    owner: team.person("Ayşe"),
    due_at: "2026-12-24T12:00",
  }).id;
  expect(team.call(`${LEAD}.convert`, { lead: id, account: kaya })).toEqual({
    account: kaya,
    opportunity: null,
  });
  expect(team.keeps(LEAD, id)).toBe("BLOCKED");
  // What was still planned with the lead is the customer's; it moves the lead no more.
  team.call("activities.activity.complete", { id: planned, outcome: "Oldu" });
  expect(team.get(LEAD, id)).toMatchObject({
    status: "converted",
    first_contact_at: null,
  });
  expect(team.get("activities.activity", planned)["account"]).toBe(kaya);

  const alone = team.lead({ company_name: null, person_name: "Can" });
  team.call(`${LEAD}.convert`, {
    lead: alone,
    newAccount: { kind: "person", name: "Can" },
  });
  expect(team.list("party.contact-person")).toEqual([]);
});

it("goes to whom the rule says, and a rule with nobody is none", () => {
  const team = createLeads();
  const [ayse, veli] = [team.person("Ayşe"), team.person("Veli")];
  expect(
    team.refusal(`${RULE}:save`, { name: "Boş", source: null, people: [] })
  ).toBe("INVALID");
  const rule = team.save(RULE, {
    name: "Hepsi",
    source: null,
    people: [ayse, veli],
    sort_order: 2,
    active: true,
  }).id;
  const owner = () => team.get(LEAD, team.lead())["owner"];
  expect([owner(), owner(), owner()]).toEqual([ayse, veli, ayse]);
  // The same people: the turn goes on; others: it starts again.
  team.change(RULE, rule, { name: "Herkes" });
  expect(owner()).toBe(veli);
  expect(owner()).toBe(ayse);
  team.change(RULE, rule, { people: [ayse] });
  expect(owner()).toBe(ayse);
  team.call("staff.leave", { staff: ayse, leftOn: "2026-12-22" });
  expect(owner()).toBeNull();
});

it("keeps a source that brought somebody", () => {
  const team = createLeads();
  team.lead();
  expect(team.keeps("leads.source", team.web)).toBe("BLOCKED");
  const fair = team.save("leads.source", { name: "Sergi", active: false }).id;
  team.remove("leads.source", fair);
  expect(team.list("leads.source", {}, "Sergi")).toEqual([]);
});
