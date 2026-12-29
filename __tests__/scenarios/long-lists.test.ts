// A list longer than a screen draws says so, leads on to the rest and has what matters first: more
// rows than any fixed limit are written and each of them is reached.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

type Rows = {
  readonly rows: readonly { readonly id: string }[];
  readonly total: number;
  readonly nextCursor: string | null;
};
const TODAY = "2026-12-22";

const createBusy = () => {
  const team = createTeam(undefined, { isWatched: false });
  const owner = team.person("Ayşe");
  const account = team.customer("Kaya", { owner });
  /** Every row of a record, a page of 100 at a time as a card's list reads them. */
  const all = (record: string, query: object): readonly { id: string }[] => {
    const rows: { id: string }[] = [];
    let cursor: string | null = null;
    do {
      const page: Rows = team.call<Rows>(`${record}:list`, {
        ...query,
        limit: 100,
        ...(cursor === null ? {} : { cursor }),
      });
      rows.push(...page.rows);
      ({ nextCursor: cursor } = page);
      expect(page.total).toBeGreaterThanOrEqual(rows.length);
    } while (cursor !== null);
    return rows;
  };
  return { ...team, account, all, owner };
};

it("reads a customer's activities, opportunities and quotes to the last", () => {
  const { account, all, opportunity, owner, quote, save } = createBusy();
  for (let index = 0; index < 230; index += 1)
    save("activities.activity", {
      kind: "call",
      subject: `Arama ${String(index)}`,
      account,
      owner,
      // Many at one moment: a page's edge falls between equals.
      due_at: `2026-0${String(1 + (index % 3))}-05T10:00`,
    });
  const deals = Array.from({ length: 105 }, () => opportunity(account, owner));
  for (const deal of deals) quote(deal, [{ unitPrice: 100_000 }]);
  const filters = { account: [account] };
  const activities = all("activities.activity", {
    filters,
    sort: { field: "due_at", direction: "desc" },
  });
  expect(new Set(activities.map(({ id }) => id)).size).toBe(230);
  expect(
    new Set(
      all("sales.opportunity", {
        filters,
        sort: { field: "decision_date", direction: "desc" },
      }).map(({ id }) => id)
    )
  ).toEqual(new Set(deals));
  expect(
    new Set(all("quotes.quote", { filters }).map(({ id }) => id)).size
  ).toBe(105);
});

it("tells how many a board's stage has beside the ones it draws", () => {
  const { account, call, opportunity, owner } = createBusy();
  for (let index = 0; index < 60; index += 1) opportunity(account, owner);
  const [first] =
    call<{ count: number; cards: readonly unknown[] }[]>("sales.board");
  expect(first).toMatchObject({ count: 60 });
  expect(first?.cards).toHaveLength(50);
});

it("has today on the agenda however much is late", () => {
  const { account, call, engine, owner, save } = createBusy();
  const today = save("activities.activity", {
    kind: "call",
    subject: "Bugün ara",
    account,
    owner,
    due_at: `${TODAY}T16:00`,
  }).id;
  const [columns] = engine.data.db
    .prepare("SELECT group_concat(name) AS names FROM pragma_table_info(?)")
    .all("crm_activity") as { names: string }[];
  const names = (columns?.names ?? "").split(",");
  const values = names.map((name) =>
    name === "id"
      ? "printf('%036d', n.value)"
      : name === "due_at"
        ? "'2025-01-05T10:00'"
        : name
  );
  engine.data.db
    .prepare(
      `INSERT INTO crm_activity (${names.join(",")})
        WITH RECURSIVE n(value) AS (SELECT 1 UNION ALL SELECT value + 1 FROM n WHERE value < 2100)
        SELECT ${values.join(",")} FROM crm_activity JOIN n WHERE id = ?`
    )
    .run(today);
  const agenda = call<{ id: string; is_late: boolean }[]>("activities.agenda", {
    from: TODAY,
    to: TODAY,
    late: true,
  });
  expect(agenda).toHaveLength(2101);
  expect(agenda.at(-1)).toMatchObject({ id: today, is_late: false });
});

it("has the contract that ends next first and what has ended last", () => {
  const { account, list, save } = createBusy();
  for (const [title, ends_on] of [
    ["Eski", "2020-05-01"],
    ["Uzak", "2028-01-01"],
    ["Yeni bitti", "2026-12-21"],
    ["Bugün", TODAY],
    ["Yakın", "2027-01-05"],
  ])
    save("followups.contract-term", {
      account,
      title,
      starts_on: "2020-01-01",
      ends_on,
    });
  expect(list("followups.contract-term").map((row) => row["title"])).toEqual([
    "Bugün",
    "Yakın",
    "Uzak",
    "Yeni bitti",
    "Eski",
  ]);
});

it("cuts no list by a limit of a screen's own", () => {
  const LIB = resolve(import.meta.dirname, "../../lib/react");
  const limits = readdirSync(LIB, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .flatMap((file) =>
      [
        ...readFileSync(resolve(LIB, file), "utf8").matchAll(/limit: (\w+)/g),
      ].map(([, limit]) => ({ file, limit }))
    )
    // One row is read for its count alone, two to see whether there is only one; a picker's list and
    // the customers a new name may be are searched as it is typed in.
    .filter(
      ({ file, limit }) =>
        limit !== "1" && limit !== "2" && !/fields|picker|known/.test(file)
    );
  expect(limits).toEqual([]);
});
