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

/** Every live row of the file as it stands, what a write only stamps left out. */
const rowsOf = ({ engine }: ReturnType<typeof createTeam>) => {
  const { db } = engine.data;
  const tables = db
    .prepare(
      `SELECT m.name AS name FROM sqlite_schema m WHERE m.type = 'table'
         AND m.name NOT IN ('data_journal', 'data_merge_map')
         AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) WHERE name = 'deleted_at')
         ORDER BY m.name`
    )
    .all() as { name: string }[];
  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      (
        db
          .prepare(`SELECT * FROM ${name} WHERE deleted_at IS NULL ORDER BY id`)
          .all() as Record<string, unknown>[]
      ).map((row) => ({ ...row, version: 0, updated_at: "" })),
    ])
  );
};

/** Two cards of one customer, each with a row in every table that names a customer. */
const createTwins = () => {
  const team = createTeam();
  const ayse = team.person("Ayşe");
  const tag = team.save("party.tag", { name: "Bayi" }).id;
  const [keep, gone] = ["Kaya Makina", "Kaya Mak."].map((name) => {
    const account = team.customer(name, {
      owner: ayse,
      sector: "Makina",
      phone: "+905321234567",
      tags: [tag],
    });
    team.save("party.contact-person", { account, name: `${name} yetkilisi` });
    const deal = team.opportunity(account, ayse, { name });
    team.quote(deal, [{ unitPrice: 100_000 }]);
    for (const kind of ["call", "task", "note"])
      team.save("activities.activity", {
        kind,
        subject: name,
        account,
        owner: ayse,
        due_at: "2026-12-23T10:00",
      });
    // Of one person and one frequency: the merge keeps one of the two.
    team.save("activities.visit-plan", {
      account,
      owner: ayse,
      frequency: "monthly",
      starts_on: "2026-12-28",
    });
    team.save("followups.contract-term", {
      account,
      title: "Bakım",
      starts_on: "2026-01-20",
      ends_on: "2027-01-20",
    });
    for (const [type, id] of [
      ["party.account", account],
      ["opportunity.opportunity", deal],
    ] as const)
      team.engine.services.attachments.createDocument({
        entity: { type, id },
        title: "Şartname",
      });
    return account;
  }) as [string, string];
  team.startDay();
  const merge = () =>
    team.call("party.duplicates.merge", {
      keep,
      merge: gone,
      version: team.get("party.account", gone).version,
    });
  const merged = () =>
    team.call<{ id: string; name: string } | null>("party.duplicates.merged", {
      account: keep,
    });
  return { ...team, ayse, keep, gone, merge, merged };
};

it("takes a merge back: every row of both customers is as it was", () => {
  const team = createTwins();
  const before = rowsOf(team);
  for (const table of [
    "attachment_document",
    "casefile_file",
    "commercialdocument_document",
    "crm_account_profile",
    "crm_activity",
    "crm_contract_term",
    "crm_visit_plan",
    "opportunity_opportunity",
    "party_contact_person",
  ])
    expect(before[table]?.length, table).toBeGreaterThan(1);
  expect(team.merged()).toBeNull();
  team.merge();
  expect(rowsOf(team)).not.toEqual(before);
  expect(team.list("sales.opportunity", { account: [team.keep] })).toHaveLength(
    2
  );
  expect(team.merged()).toMatchObject({ name: "Kaya Mak." });
  expect(
    team.call("party.duplicates.unmerge", { merge: team.merged()?.id })
  ).toMatchObject({ id: team.gone, name: "Kaya Mak." });
  expect(rowsOf(team)).toEqual(before);
  expect(team.merged()).toBeNull();
  expect(team.engine.data.journal.verify().ok).toBe(true);
});

it("does not take a merge back once something was written for the one that stayed", () => {
  const team = createTwins();
  team.merge();
  team.opportunity(team.keep, team.ayse, { name: "Yeni iş" });
  const after = rowsOf(team);
  expect(
    team.refusal("party.duplicates.unmerge", { merge: team.merged()?.id })
  ).toBe("BLOCKED");
  expect(rowsOf(team)).toEqual(after);
});

/** The twins with something for every scan to find in the weeks ahead. */
const createWaitingTwins = () => {
  const team = createTwins();
  for (const [account, name] of [
    [team.keep, "Kaya Makina"],
    [team.gone, "Kaya Mak."],
  ] as const) {
    const call = team.save("activities.activity", {
      kind: "call",
      subject: `${name} tanışma`,
      account,
      owner: team.ayse,
      due_at: "2026-12-22T10:00",
    });
    team.call("activities.activity.complete", { id: call.id, outcome: "İyi" });
    // Spoken with on different days: together they are silent since the later one.
    team.pass(3);
    const deal = team.opportunity(account, team.ayse, { name: `${name} dip` });
    const offer = team.quote(deal, [{ unitPrice: 50_000 }]);
    team.call("quotes.quote.send", {
      id: offer,
      version: team.get("quotes.quote", offer).version,
    });
    const later = team.opportunity(account, team.ayse, {
      name: `${name} sonra`,
    });
    team.call("sales.opportunity.defer", { id: later, reopenOn: "2027-01-20" });
  }
  team.call("core.settings.save", {
    key: "followups.inactiveDays",
    value: 30,
  });
  team.pass(34);
  // What the program opened by itself, by whom it is for; a task told again is of the day it is told on.
  const opened = () => {
    const rows = (sql: string) =>
      team.engine.data.db.prepare(sql).all() as Record<string, unknown>[];
    return {
      tasks: rows(
        `SELECT c.name, t.kind, t.subject, t.status,
           CASE t.kind WHEN 'visit' THEN t.due_at END AS visit_at FROM crm_activity t
         JOIN party_account a ON a.id = t.account_id JOIN party_contact c ON c.id = a.contact_id
         WHERE t.origin_key IS NOT NULL AND t.deleted_at IS NULL ORDER BY 1, 3, 5, 4`
      ),
      followups: rows(
        `SELECT c.name, t.reason, t.due_on, t.status, v.subject FROM crm_followup t
         JOIN party_account a ON a.id = t.account_id JOIN party_contact c ON c.id = a.contact_id
         LEFT JOIN crm_activity v ON v.id = t.activity_id AND v.deleted_at IS NULL
           AND v.status = 'planned'
         WHERE t.deleted_at IS NULL ORDER BY 1, 2, 3, 4`
      ),
    };
  };
  /** Birleştirmeyi geri al; why not, when it is refused. */
  const part = () =>
    team.refusal("party.duplicates.unmerge", { merge: team.merged()?.id });
  return { ...team, opened, part };
};

it.each(["before", "after"])(
  "gives both customers their own reminders back, first scanned %s the merge",
  (first) => {
    const apart = createWaitingTwins();
    apart.startDay();
    if (first === "before") apart.pass(1);
    apart.startDay();
    const team = createWaitingTwins();
    if (first === "before") {
      team.startDay();
      team.pass(1);
    }
    team.merge();
    team.startDay();
    expect(team.opened()).not.toEqual(apart.opened());
    expect(team.part()).toBeUndefined();
    const { followups, tasks } = team.opened();
    for (const told of [
      "Süresi dolan teklif",
      "Ertelenen fırsat",
      "Yapılmayan ziyaret",
      "Uzun süredir",
    ])
      expect(
        new Set(
          tasks
            .filter(({ subject }) => String(subject).startsWith(told))
            .map(({ name }) => name)
        ).size,
        told
      ).toBe(2);
    expect({ followups, tasks }).toEqual(apart.opened());
    // Nothing is told twice the next time, and the two may be merged and parted again.
    team.call("followups.scan");
    expect(team.opened()).toEqual({ followups, tasks });
    team.merge();
    team.call("followups.scan");
    expect(team.part()).toBeUndefined();
    expect(team.opened()).toEqual({ followups, tasks });
    expect(team.engine.data.journal.verify().ok).toBe(true);
  }
);

it("stays merged once a reminder the program opened was answered", () => {
  const team = createWaitingTwins();
  team.merge();
  team.startDay();
  const [waiting] = team.list("followups.followup", { status: ["open"] });
  team.call("followups.followup.done", { id: waiting?.id, outcome: "Aradım" });
  expect(team.part()).toBe("BLOCKED");
});

it("does not tell of a missed visit that was removed since", () => {
  const team = createWaitingTwins();
  team.merge();
  team.startDay();
  const [missed] = team.list("activities.activity", {
    kind: ["visit"],
    status: ["missed"],
    account: [team.keep],
  });
  const told = () =>
    team
      .opened()
      .tasks.filter(({ subject }) =>
        String(subject).startsWith("Yapılmayan ziyaret")
      ).length;
  const before = told();
  team.remove("activities.activity", missed?.id as string);
  expect(team.part()).toBeUndefined();
  expect(told()).toBe(before - 1);
});
