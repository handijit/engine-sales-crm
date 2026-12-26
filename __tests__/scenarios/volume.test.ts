// S11: a big business. Run by hand: VOLUME=1 npx vitest run __tests__/scenarios/volume.test.ts
import { REPORTS } from "@handijitcom/engine-sales-crm";
import { initialValues } from "@handijitcom/report";
import { expect, it } from "vitest";

import { RELATED_TYPES } from "../../lib/shared/lists";
import { noteContacts } from "../../lib/sqlite/schema";
import { createTeam } from "../support/sales";

const ACCOUNTS = 50_000;
const ACTIVITIES = 200_000;
const OPPORTUNITIES = 20_000;

const say = (text: string): void => {
  process.stdout.write(`${text}\n`);
};

it.runIf(process.env["VOLUME"] === "1")(
  "searches, draws the funnel and reports in time",
  () => {
    const team = createTeam(undefined, { isWatched: false });
    const { db } = team.engine.data;
    const ayse = team.person("Ayşe");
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
    team.save("goals.goal", {
      period: "month",
      starts_on: "2026-12-01",
      staff: ayse,
      amount: 18_000_000,
    });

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
    });
    copy("casefile_file", file, OPPORTUNITIES, {
      id: key("f"),
      number: "'F' || d.n",
      number_key: "'f' || d.n",
      title: "'Fırsat ' || d.n",
      search: "'firsat ' || d.n",
      party_id: some(ACCOUNTS),
    });
    copy("opportunity_opportunity", deal, OPPORTUNITIES, {
      id: key("o"),
      file_id: key("f"),
      last_contact_at: "'2026-12-20T09:00:00.000Z'",
    });
    copy("crm_opportunity_detail", detail, OPPORTUNITIES, {
      id: key("d"),
      opportunity_id: key("o"),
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
      { id: key("s"), document_id: key("q") }
    );
    copy("crm_activity", call, ACTIVITIES, {
      id: key("v"),
      subject: "'Arama ' || d.n",
      search: "'arama ' || d.n",
      account_id: some(ACCOUNTS),
      related_type: `'${RELATED_TYPES.opportunity}'`,
      related_id: key("o", `1 + (d.n * 7919) % ${String(OPPORTUNITIES)}`),
      due_at: "date('2026-12-22', '-' || (d.n % 700) || ' days') || 'T11:00'",
      done_at: "date('2026-12-22', '-' || (d.n % 700) || ' days') || 'T11:00'",
    });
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
    // Each report as its page opens it: with the days it starts on.
    for (const report of REPORTS)
      timed(`report ${report.id}`, 1000, () =>
        team.call("dashboard.report.page", {
          id: report.id,
          request: {
            filters: initialValues(report, "2026-12-22"),
            limit: 100,
          },
        })
      );
    for (const channel of [
      "party.account",
      "activities.activity",
      "sales.opportunity",
      "followups.followup",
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
