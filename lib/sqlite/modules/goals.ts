import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  allOf,
  operation,
  operationTable,
  tableView,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { achievementOf, periodSpan } from "@handijitcom/domain-goal";
import type { PeriodKind } from "@handijitcom/domain-goal";
import { GOAL_TABLES } from "@handijitcom/domain-goal/sqlite";
import {
  crmError,
  GOAL,
  GOAL_ACHIEVED_SQL,
  GOAL_PERIODS,
  labelOf,
  periodName,
} from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { day, id } from "../input";
import type { CrmWorld } from "../world";

/** What the goals count: the won opportunities' amounts, without VAT. */
const MEASURE = "won_amount";
const PERSON = "employee.staff";
/** The whole team, as domain-goal refers to it. */
const TEAM = "data.company";
/** domain-goal's percentages are parts per million; the lists show `pct2`. */
const PPM_PER_PCT2 = 100;

const rateOf = (target: number, achieved: number): number =>
  Math.round(
    Number(achievementOf(target, achieved).achievementPpm) / PPM_PER_PCT2
  );

/** `goals`: a person's or the team's won amount for a month, a quarter or a year. */
const goalsModule = (world: CrmWorld): OperationTable => {
  const { bridge, clock, data, operations, services } = world;
  const { goals } = services;
  /** The goal of a period's length, made the first time a target asks for it. */
  const goalOf = (kind: PeriodKind): string =>
    (
      goals.listGoals({ measure: MEASURE, periodKind: kind })[0] ??
      goals.saveGoal({
        name: `Kazanılan tutar (${labelOf(GOAL_PERIODS, kind)})`,
        measure: MEASURE,
        unit: "amount",
        periodKind: kind,
      })
    ).id;
  const team = (): string =>
    (
      data.db
        .prepare("SELECT id FROM data_company WHERE deleted_at IS NULL LIMIT 1")
        .get() as { id: string }
    ).id;

  const view = tableView(data, {
    table: GOAL_TABLES.target,
    joins: `JOIN goal_goal g ON g.id = t.goal_id AND g.measure = '${MEASURE}'
      LEFT JOIN employee_staff s ON t.subject_type = '${PERSON}' AND s.id = t.subject_id
      LEFT JOIN product_group u ON u.id = t.product_group`,
    select: `g.period_kind AS period, t.starts_on AS starts_on, t.ends_on AS ends_on,
      s.id AS staff, s.name AS staff_name, t.product_group AS product_group,
      u.name AS product_group_name, t.amount AS amount, coalesce(s.name, 'Ekip') AS who,
      ${GOAL_ACHIEVED_SQL} AS achieved`,
    read: (row) => ({
      period_name: periodName(
        row["period"] as PeriodKind,
        row["starts_on"] as string
      ),
      rate: rateOf(row["amount"] as number, row["achieved"] as number),
    }),
    filters: { period: "g.period_kind", staff: "s.id" },
    sorts: { starts_on: "t.starts_on" },
    name: "coalesce(s.name_sort, '')",
    search: "coalesce(s.search, 'ekip')",
  });

  const record: RecordService = {
    ...view,
    save: ({ id: goalId, values, version }, previous) => {
      const value = (field: string): unknown =>
        Object.hasOwn(values, field)
          ? values[field]
          : (previous?.[field] ?? null);
      const kind = value("period") as PeriodKind;
      const { endsOn, startsOn } = periodSpan(
        kind,
        value("starts_on") as string
      );
      const staff = value("staff") as string | null;
      const group = value("product_group") as string | null;
      const subject =
        staff === null
          ? { type: TEAM, id: team() }
          : { type: PERSON, id: staff };
      const twin = goals
        .listTargets({
          goalId: goalOf(kind),
          subject,
          productGroup: group,
          from: startsOn,
          to: endsOn,
        })
        .find((target) => target.id !== goalId);
      if (twin !== undefined)
        throw crmError(
          "CONFLICT",
          "Bu dönem için bu hedef zaten yazılmış; onu değiştirin.",
          "starts_on"
        );
      return goals.saveTarget({
        ...(goalId === null ? {} : { id: goalId, version: version as number }),
        goalId: goalOf(kind),
        subject,
        productGroup: group,
        startsOn,
        endsOn,
        value: value("amount") as number,
      }).id;
    },
    remove: ({ id: goalId, version }) => {
      goals.removeTarget({ id: goalId, version });
    },
    restore: ({ id: goalId, version }) => {
      goals.restoreTarget({ id: goalId, version });
      return view.get(goalId) as RecordServiceRow;
    },
  };

  return {
    ...bridge(GOAL, record),
    ...operationTable(operations, "goals", {
      /** The targets of the month, quarter or year a day is in, with what was won. */
      "goals.progress": operation({
        input: z
          .object({
            period: z.enum(["month", "quarter", "year"]).default("quarter"),
            on: day.nullish(),
            staff: id.nullish(),
          })
          .prefault({}),
        run: ({ on, period, staff }) => {
          const { endsOn, startsOn } = periodSpan(period, on ?? clock.today());
          const where = allOf([
            {
              sql: "t.deleted_at IS NULL AND g.measure = ? AND g.period_kind = ? AND t.starts_on = ?",
              params: [MEASURE, period, startsOn],
            },
            staff
              ? { sql: "t.subject_id = ?", params: [staff] }
              : { sql: "", params: [] },
          ]);
          const rows = data.db
            .prepare(
              `SELECT t.id AS id, coalesce(s.name, 'Ekip') AS who, s.id AS staff,
                 u.name AS product_group_name, t.amount AS amount, ${GOAL_ACHIEVED_SQL} AS achieved
               FROM goal_target t JOIN goal_goal g ON g.id = t.goal_id
               LEFT JOIN employee_staff s ON t.subject_type = '${PERSON}' AND s.id = t.subject_id
               LEFT JOIN product_group u ON u.id = t.product_group
               WHERE ${where.sql} ORDER BY s.id IS NOT NULL, s.name_sort, u.name_sort`
            )
            .all(...where.params) as unknown as {
            readonly id: string;
            readonly who: string;
            readonly staff: string | null;
            readonly product_group_name: string | null;
            readonly amount: number;
            readonly achieved: number;
          }[];
          return {
            period,
            name: periodName(period, startsOn),
            from: startsOn,
            to: endsOn,
            rows: rows.map((row) => ({
              ...row,
              rate: rateOf(row.amount, row.achieved),
            })),
          };
        },
      }),
    }),
  };
};

export { goalsModule };
