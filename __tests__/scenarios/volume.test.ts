// S11: a big business. Run by hand: VOLUME=1 npx vitest run __tests__/scenarios/volume.test.ts
import { REPORTS } from "@handijitcom/engine-sales-crm";
import { initialValues } from "@handijitcom/report";
import type { FilterValues } from "@handijitcom/report";
import { expect, it } from "vitest";

import { RELATED_TYPES } from "../../lib/shared/lists";
import { noteContacts } from "../../lib/sqlite/schema";
import { createTeam } from "../support/sales";

const ACCOUNTS = 50_000;
const ACTIVITIES = 200_000;
const OPPORTUNITIES = 20_000;
const LEADS = 20_000;
const CONTRACTS = 20_000;
const PRODUCTS = 20_000;
/** Two years of months for ten people. */
const GOALS = 240;
/** One row in this many is the one's a narrow filter looks for. */
const RARE = 4000;

const say = (text: string): void => {
  process.stdout.write(`${text}\n`);
};

it.runIf(process.env["VOLUME"] === "1")(
  "searches, draws the funnel and reports in time",
  () => {
    const team = createTeam(undefined, { isWatched: false });
    const { db } = team.engine.data;
    const ayse = team.person("Ayşe");
    // Somebody new, who owns next to nothing; and a product group sold as rarely.
    const zeynep = team.person("Zeynep");
    const { id: group } = team.save("catalog.group", { name: "Vanalar" });
    const first = team.customer("Örnek Müşteri", {
      phone: "+905320000000",
      owner: ayse,
    });
    const deal = team.opportunity(first, ayse, { name: "Örnek fırsat" });
    const call = team.save("activities.activity", {
      kind: "call",
      subject: "Örnek arama",
      account: first,
      owner: ayse,
      due_at: "2026-12-22T11:00",
    }).id;
    team.call("activities.activity.complete", { id: call, outcome: "Olumlu" });

    const lost = team.opportunity(first, ayse, { name: "Örnek fırsat" });
    team.call("sales.opportunity.lose", {
      id: lost,
      reason: team.named("sales.lost-reason", "Fiyat"),
    });
    const sent = team.quote(deal, [{ unitPrice: 500_000 }]);
    team.call("quotes.quote.send", { id: sent });
    const goal = team.save("goals.goal", {
      period: "month",
      starts_on: "2026-12-01",
      staff: ayse,
      amount: 18_000_000,
    }).id;
    const visit = team.save("activities.activity", {
      kind: "visit",
      subject: "Örnek ziyaret",
      account: first,
      owner: ayse,
      due_at: "2026-12-22T11:00",
    }).id;
    const lead = team.save("leads.lead", {
      company_name: "Örnek aday",
      source: team.named("leads.source", "Fuar"),
      owner: ayse,
    }).id;
    const contract = team.save("followups.contract-term", {
      account: first,
      title: "Bakım",
      starts_on: "2026-01-20",
      ends_on: "2027-01-20",
      amount: 5_000_000,
    }).id;
    const product = team.save("catalog.product", {
      name: "Örnek ürün",
      kind: "stock",
      unit: "adet",
      sale_price: 2_500_000,
    }).id;

    /** A copy's id, as long as a real one. */
    const key = (letter: string, number = "d.n"): string =>
      `printf('${letter}%035d', ${number})`;
    /** Copies one row `count` times; `own` says what differs, `n` is the copy's number. */
    const copy = (
      table: string,
      id: string,
      count: number,
      own: Readonly<Record<string, string>>
    ): void => {
      const columns = (
        db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
      ).map(({ name }) => name);
      db.exec(`INSERT INTO ${table} (${columns.join(", ")})
        WITH RECURSIVE d(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM d WHERE n < ${String(count)})
        SELECT ${columns.map((name) => own[name] ?? `r.${name}`).join(", ")}
        FROM (SELECT * FROM ${table} WHERE id = '${id}') r, d`);
    };
    const value = (sql: string, id: string): string =>
      (db.prepare(sql).get(id) as { id: string }).id;
    const contact = value(
      "SELECT contact_id AS id FROM party_account WHERE id = ?",
      first
    );
    const file = value(
      "SELECT file_id AS id FROM opportunity_opportunity WHERE id = ?",
      deal
    );
    const detail = value(
      "SELECT id FROM crm_opportunity_detail WHERE opportunity_id = ?",
      deal
    );
    const rarely = (column: string, id: string): string =>
      `CASE d.n % ${String(RARE)} WHEN 0 THEN '${id}' ELSE r.${column} END`;
    const some = (count: number): string =>
      key("a", `1 + (d.n * 7919) % ${String(count)}`);
    const started = performance.now();
    db.exec("PRAGMA foreign_keys = OFF");
    copy("party_contact", contact, ACCOUNTS, {
      id: key("c"),
      code: "'M' || d.n",
      code_key: "'m' || d.n",
      name: "'Müşteri ' || d.n",
      name_sort: "'musteri ' || d.n",
      search: "'musteri ' || d.n",
      phone_e164: "'+90532' || printf('%07d', d.n)",
    });
    copy("party_account", first, ACCOUNTS, {
      id: key("a"),
      code: "'M' || d.n",
      code_key: "'m' || d.n",
      contact_id: key("c"),
      responsible_id: rarely(
        "responsible_id",
        value(
          "SELECT contact_id AS id FROM employee_staff WHERE id = ?",
          zeynep
        )
      ),
    });
    copy("casefile_file", file, OPPORTUNITIES, {
      id: key("f"),
      number: "'F' || d.n",
      number_key: "'f' || d.n",
      title: "'Fırsat ' || d.n",
      search: "'firsat ' || d.n",
      party_id: some(ACCOUNTS),
      owner_user_id: rarely("owner_user_id", zeynep),
    });
    copy("opportunity_opportunity", deal, OPPORTUNITIES, {
      id: key("o"),
      file_id: key("f"),
      last_contact_at: "'2026-12-20T09:00:00.000Z'",
    });
    copy("crm_opportunity_detail", detail, OPPORTUNITIES, {
      id: key("d"),
      opportunity_id: key("o"),
      product_group_id: rarely("product_group_id", group),
    });
    // Every other one opened again a month later, so the report reads both of its days.
    const on = `date('2026-12-22', '-' || (d.n % 700) || ' days')`;
    const closing = value(
      "SELECT id FROM crm_closing WHERE opportunity_id = ?",
      lost
    );
    copy("crm_closing", closing, OPPORTUNITIES, {
      id: key("k"),
      opportunity_id: key("o"),
      account_id: some(ACCOUNTS),
      owner_id: rarely("owner_id", zeynep),
      product_group_id: rarely("product_group_id", group),
      state: "CASE d.n % 3 WHEN 0 THEN 'cancelled' ELSE 'done' END",
      closed_on: on,
      reopened_on: `CASE d.n % 2 WHEN 0 THEN date(${on}, '+30 days') END`,
    });
    copy("commercialdocument_document", sent, OPPORTUNITIES, {
      id: key("q"),
      number: "'Q' || d.n",
      number_key: "'q' || d.n",
      root_id: key("q"),
      origin_id: key("o"),
      account_id: some(ACCOUNTS),
      date: on,
    });
    copy(
      "crm_quote_sent",
      value("SELECT id FROM crm_quote_sent WHERE document_id = ?", sent),
      OPPORTUNITIES,
      {
        id: key("s"),
        document_id: key("q"),
        owner_id: rarely("owner_id", zeynep),
        product_group_id: rarely("product_group_id", group),
      }
    );
    const day = "date('2026-12-22', '-' || (d.n % 700) || ' days')";
    const activity = (letter: string): Readonly<Record<string, string>> => ({
      id: key(letter),
      account_id: some(ACCOUNTS),
      owner_id: rarely("owner_id", zeynep),
      due_at: `${day} || 'T11:00'`,
    });
    copy("crm_activity", call, ACTIVITIES, {
      ...activity("v"),
      subject: "'Arama ' || d.n",
      search: "'arama ' || d.n",
      related_type: `'${RELATED_TYPES.opportunity}'`,
      related_id: key("o", `1 + (d.n * 7919) % ${String(OPPORTUNITIES)}`),
      done_at: `${day} || 'T11:00'`,
    });
    copy("crm_activity", visit, ACTIVITIES / 10, {
      ...activity("z"),
      status: "'missed'",
    });
    copy("crm_lead", lead, LEADS, {
      id: key("l"),
      code: "'A' || d.n",
      code_key: "'a' || d.n",
      owner_id: rarely("owner_id", zeynep),
      received_at: `${day} || 'T09:00:00.000Z'`,
    });
    copy("crm_contract_term", contract, CONTRACTS, {
      id: key("t"),
      account_id: key("a"),
      ends_on: "date('2026-12-22', '+' || (d.n % 700) || ' days')",
    });
    copy("product_product", product, PRODUCTS, {
      id: key("p"),
      code: "'P' || d.n",
      code_key: "'p' || d.n",
      name: "'Ürün ' || d.n",
      name_sort: "'urun ' || printf('%05d', d.n)",
      search: "'urun ' || d.n",
      group_id: rarely("group_id", group),
    });
    copy(
      "product_variant",
      value("SELECT id FROM product_variant WHERE product_id = ?", product),
      PRODUCTS,
      {
        id: key("w"),
        product_id: key("p"),
        sku: "'P' || d.n",
        sku_key: "'p' || d.n",
      }
    );
    const month = "date('2026-12-01', '-' || (d.n % 24) || ' months')";
    copy(
      "goal_target",
      value("SELECT id FROM goal_target WHERE ? IN (id, goal_id)", goal),
      GOALS,
      {
        id: key("g"),
        starts_on: month,
        ends_on: `date(${month}, '+1 month', '-1 day')`,
      }
    );
    db.exec("PRAGMA foreign_keys = ON");
    say(`written in ${((performance.now() - started) / 1000).toFixed(0)} s`);
    expect(team.call("shell.search", { text: "musteri 4242" })).not.toEqual([]);

    const timed = (name: string, limit: number, work: () => unknown): void => {
      const from = performance.now();
      work();
      const took = performance.now() - from;
      say(`${name}: ${took.toFixed(0)} ms (limit ${String(limit)})`);
      expect.soft(took, name).toBeLessThan(limit);
    };
    // Once, as a file made before the contacts were kept is opened.
    timed("the contacts of an older file", 10_000, () => noteContacts(db));
    const { noted } = db
      .prepare(
        "SELECT count(*) AS noted FROM opportunity_opportunity WHERE contact_log <> '[]'"
      )
      .get() as { noted: number };
    expect(noted).toBeGreaterThanOrEqual(OPPORTUNITIES);
    timed("search", 150, () => team.call("shell.search", { text: "4242" }));
    timed("the board", 300, () => team.call("sales.board"));
    timed("the forecast", 300, () => team.call("sales.forecast"));
    for (const report of REPORTS) {
      const read = (name: string, filters: FilterValues, more = {}): void => {
        // The whole history, unfiltered, may take longer.
        const limit = Object.keys(filters).length === 0 ? 3000 : 1000;
        timed(`report ${report.id}, ${name}`, limit, () =>
          team.call("dashboard.report.page", {
            id: report.id,
            request: { filters, limit: 100, ...more },
          })
        );
      };
      const start = initialValues(report, "2026-12-22");
      const list = { grouping: null };
      // As its page opens it, then row by row; and with a filter few rows, or none, pass.
      read("opened", start);
      read("listed", start, list);
      read("listed in full", {}, list);
      for (const { key: filter, type } of report.filters ?? [])
        if (type === "search")
          for (const text of [filter === "owner" ? "zeynep" : "vana", "yok"])
            for (const [days, filters] of [
              ["", start],
              [" in full", {}],
            ] as const)
              read(
                `listed${days}, ${filter} "${text}"`,
                { ...filters, [filter]: text },
                list
              );
    }
    for (const channel of [
      "party.account",
      "activities.activity",
      "sales.opportunity",
      "sales.stage",
      "quotes.quote",
      "leads.lead",
      "leads.source",
      "goals.goal",
      "followups.followup",
      "followups.contract-term",
      "catalog.product",
    ])
      timed(`list ${channel}`, 500, () => team.list(channel));
    timed("list with a search", 500, () =>
      team.list("party.account", {}, "4242")
    );
    timed("today", 500, () => team.call("dashboard.today"));
    timed("the day's first start", 30_000, () => team.startDay());
    timed("the day's next start", 1000, () => team.startDay());
  },
  600_000
);
