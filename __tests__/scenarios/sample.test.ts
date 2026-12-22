import { moduleTables } from "@handijitcom/engine-kit/sqlite";
import {
  auditSampleRemoval,
  dataTables,
} from "@handijitcom/engine-kit/testing";
import { CRM_MIGRATION_CHAIN } from "@handijitcom/engine-sales-crm/sqlite";
import { describe, expect, it } from "vitest";

import { createTeam } from "../support/sales";
import type { Row } from "../support/sales";

type Team = ReturnType<typeof createTeam>;
const LONG = 60_000;

const open = (day = "2026-12-22"): Team => createTeam(`${day}T06:00:00Z`);
const count = (team: Team, table: string, where = "1"): number =>
  team.read<{ n: number }>(
    `SELECT count(*) AS n FROM ${table} WHERE ${where}`
  )[0]?.n as number;
const named = (team: Team, channel: string, name: string): Row =>
  team.list(channel).find((row) => row["name"] === name) as Row;

describe("the sample (engine document section 10)", () => {
  // The last day is past the holiday calendar's end.
  it.each(["2026-12-22", "2026-03-01", "2028-02-29", "2036-01-05"])(
    "loads on %s and goes back whole",
    (day) => {
      const team = open(day);
      const before = new Map(
        dataTables(team.engine.data.db).map((table) => [
          table,
          count(team, table),
        ])
      );
      team.call("sample.load");
      expect(count(team, "employee_staff")).toBe(3);
      expect(count(team, "party_account")).toBe(40);
      expect(count(team, "party_contact_person")).toBe(60);
      expect(count(team, "crm_lead")).toBe(15);
      expect(count(team, "opportunity_opportunity")).toBe(25);
      const quotes = team.list("quotes.quote");
      expect(quotes.filter(({ revision }) => revision === 1)).toHaveLength(18);
      expect(quotes.filter(({ revision }) => revision === 2)).toHaveLength(5);
      expect(count(team, "crm_activity", "origin_key IS NULL")).toBe(120);
      // Every reason to call somebody has its customer.
      expect(
        team
          .list("followups.followup")
          .map(({ reason }) => reason)
          .sort()
      ).toEqual(["inactive", "order_rhythm", "renewal"]);
      expect(
        team.call<{ counts: Record<string, number> }>("dashboard.today").counts
      ).toMatchObject({ late: 2, ownerlessLeads: 1, followups: 3 });

      team.call("sample.clear");
      expect(team.call("sample.status")).toEqual({ rows: 0 });
      const kept = [...before].filter(
        ([table, rows]) =>
          !["data_journal", "data_node", "data_sequence"].includes(table) &&
          count(team, table) !== rows
      );
      expect(kept).toEqual([]);
    },
    LONG
  );
});

type Case = {
  readonly name: string;
  readonly act: (team: Team) => void;
  /** The customers that stay. */
  readonly stay: readonly string[];
  readonly kept?: (team: Team) => void;
};

const FIRM = "Limandaki yok";
const SAMPLE = "Fidan Süt";
const CASES: readonly Case[] = [
  { name: "nothing", act: () => undefined, stay: [] },
  {
    name: "the reminders of the nights since",
    act: (team) => {
      team.pass(9);
      team.startDay();
    },
    stay: [],
    kept: (team) => {
      expect(count(team, "crm_activity")).toBe(0);
      expect(count(team, "crm_followup")).toBe(0);
    },
  },
  {
    name: "an own opportunity of a sample customer",
    act: (team) =>
      void team.opportunity(
        named(team, "party.account", SAMPLE).id,
        team.person("Kendi Satışçım")
      ),
    stay: [SAMPLE],
    kept: (team) => {
      expect(team.list("sales.opportunity")).toHaveLength(1);
      expect(named(team, "party.account", SAMPLE)["sector"]).toBe("Gıda");
    },
  },
  {
    name: "an own quote of a sample product",
    act: (team) => {
      const deal = team.opportunity(team.customer(FIRM), team.person("Kendi"));
      const [product] = team.list("catalog.product");
      const { id } = team.save("quotes.quote", { opportunity: deal });
      team.write(id, [{ unitPrice: 100_000, product: product?.id } as never]);
    },
    stay: [FIRM],
    kept: (team) => {
      expect(team.list("quotes.quote")).toHaveLength(1);
      expect(count(team, "commercialdocument_line")).toBe(1);
    },
  },
  {
    name: "an own activity with a sample customer",
    act: (team) =>
      void team.save("activities.activity", {
        kind: "call",
        subject: "Kendi aramam",
        account: named(team, "party.account", SAMPLE).id,
        owner: team.person("Kendi"),
        due_at: "2026-12-29T10:00",
      }),
    stay: [SAMPLE],
    kept: (team) =>
      expect(
        team.list("activities.activity").map(({ subject }) => subject)
      ).toEqual(["Kendi aramam"]),
  },
  {
    name: "an own customer given to a sample seller",
    act: (team) =>
      void team.customer(FIRM, {
        owner: named(team, "staff.employee", "Elif Aksoy").id,
      }),
    stay: [FIRM],
    kept: (team) =>
      expect(named(team, "party.account", FIRM)["owner_name"]).toBe(
        "Elif Aksoy"
      ),
  },
  {
    name: "an own lead of a sample seller",
    act: (team) =>
      void team.save("leads.lead", {
        company_name: "Kendi adayım",
        source: team.named("leads.source", "Fuar"),
        owner: named(team, "staff.employee", "Murat Çetin").id,
      }),
    stay: [],
    kept: (team) => {
      expect(team.list("leads.lead")).toMatchObject([
        { name: "Kendi adayım", owner_name: "Murat Çetin" },
      ]);
    },
  },
  {
    name: "an own goal of a sample seller",
    act: (team) =>
      void team.save("goals.goal", {
        period: "month",
        starts_on: "2026-12-01",
        staff: named(team, "staff.employee", "Selin Kara").id,
        amount: 100,
      }),
    stay: [],
    kept: (team) =>
      expect(team.list("goals.goal")).toMatchObject([{ who: "Selin Kara" }]),
  },
];

describe("the sample goes and what the company entered stays", () => {
  it.each(CASES)(
    "$name",
    ({ act, kept, stay }) => {
      const team = open();
      team.call("sample.load");
      act(team);
      expect(
        auditSampleRemoval({
          data: team.engine.data,
          registry: moduleTables(CRM_MIGRATION_CHAIN),
          clear: () => team.call("sample.clear"),
        })
      ).toEqual([]);
      expect(team.list("party.account").map(({ name }) => name)).toEqual(stay);
      expect(team.call("sample.status")).toEqual({ rows: 0 });
      expect(team.read("PRAGMA foreign_key_check")).toEqual([]);
      expect(count(team, "crm_lead_source")).toBe(5);
      expect(count(team, "crm_stage")).toBe(7);
      team.startDay();
      team.call("dashboard.today");
      kept?.(team);
    },
    LONG
  );
});
