import { periodSpan } from "@handijitcom/domain-goal";
import {
  barLists,
  periodName,
  REPORT_GROUPS,
  REPORTS,
  TODAY_SQL,
} from "@handijitcom/engine-sales-crm";
import type { BarFigure } from "@handijitcom/engine-sales-crm";
import { operation, operationTable } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { reportOutput } from "@handijitcom/report/print";
import {
  createReportOperations,
  registerReportFunctions,
} from "@handijitcom/report/sqlite";
import { z } from "zod";

import { id } from "../input";
import type { CrmWorld } from "../world";

/** Bugün's counts, each over one person's work or everybody's (`?1`); `?2` is the moment. */
const COUNTS = {
  today: `SELECT count(*) AS n FROM crm_activity t WHERE t.deleted_at IS NULL
    AND t.status = 'planned' AND substr(t.due_at, 1, 10) = ${TODAY_SQL}
    AND t.due_at >= ?2 AND (?1 IS NULL OR t.owner_id = ?1)`,
  late: `SELECT count(*) AS n FROM crm_activity t WHERE t.deleted_at IS NULL
    AND t.status = 'planned' AND t.due_at < ?2 AND (?1 IS NULL OR t.owner_id = ?1)`,
  lateLeads: `SELECT count(*) AS n FROM crm_lead t WHERE t.deleted_at IS NULL
    AND t.first_contact_at IS NULL AND t.status IN ('new','contacted','qualified')
    AND t.first_contact_due_at < ?3 AND (?1 IS NULL OR t.owner_id = ?1)`,
  ownerlessLeads: `SELECT count(*) AS n FROM crm_lead t WHERE t.deleted_at IS NULL
    AND t.owner_id IS NULL AND t.status IN ('new','contacted','qualified')`,
  followups: `SELECT count(*) AS n FROM crm_followup t JOIN party_account a ON a.id = t.account_id
    LEFT JOIN employee_staff r ON r.contact_id = a.responsible_id AND r.deleted_at IS NULL
    WHERE t.deleted_at IS NULL AND t.status = 'open' AND (?1 IS NULL OR r.id = ?1)`,
} as const;

type Progress = {
  readonly rows: readonly {
    readonly staff: string | null;
    readonly product_group_name: string | null;
    readonly amount: number;
    readonly achieved: number;
    readonly rate: number;
  }[];
};

/** `dashboard`: Bugün, and Raporlar, each report as a page, a printout and an Excel file. */
const dashboardModule = (world: CrmWorld): OperationTable => {
  const { call, clock, data, db, local, operations, outputs, program, record } =
    world;
  registerReportFunctions(db.raw);
  const reports = createReportOperations({
    db: db.raw,
    definitions: () => REPORTS,
    groups: REPORT_GROUPS,
    isModuleOn: program.isModuleOn,
    today: clock.today,
    now: clock.now,
  });
  outputs.register(reportOutput(reports));
  return operationTable(operations, "dashboard", {
    ...reports.operations,
    /** What the bottom bar says: as many as the list it opens has, or the total under it. */
    "dashboard.bar": operation({
      input: z.object({}).default({}),
      run: () =>
        Object.fromEntries(
          Object.entries(barLists(clock.today())).map(
            ([id, { filters, record: of, ...by }]) => {
              const query = {
                search: "",
                filters,
                sort: of.list.defaultSort,
                offset: 0,
                limit: 1,
              };
              const list = record(of.id);
              return [
                id,
                "sum" in by
                  ? list.totals?.(query).sums[by.sum]
                  : list.list(query).total,
              ];
            }
          )
        ) as Readonly<Record<BarFigure, number>>,
    }),
    /** Bugün: what waits, and how this quarter stands. */
    "dashboard.today": operation({
      input: z.object({ owner: id.nullish() }).optional(),
      run: (given) => {
        const owner = given?.owner ?? null;
        const today = clock.today();
        const params = {
          today: [owner, local()],
          late: [owner, local()],
          lateLeads: [owner, clock.now()],
          ownerlessLeads: [],
          followups: [owner],
        };
        const countOf = (key: keyof typeof COUNTS): number =>
          (
            data.db
              .prepare(COUNTS[key].replace("?3", "?2"))
              .get(...params[key]) as { n: number }
          ).n;
        const quarter = periodSpan("quarter", today);
        // An opportunity whose day has passed is still this quarter's to win.
        const forecast = call<{ amount: number; weighted: number }>(
          "sales.forecast",
          { to: quarter.endsOn, owner }
        );
        const goal = call<Progress>("goals.progress", {
          period: "quarter",
        }).rows.find(
          (row) => row.staff === owner && row.product_group_name === null
        );
        return {
          day: today,
          counts: {
            today: countOf("today"),
            late: countOf("late"),
            lateLeads: countOf("lateLeads"),
            ownerlessLeads: countOf("ownerlessLeads"),
            followups: countOf("followups"),
          },
          forecast: {
            name: periodName("quarter", quarter.startsOn),
            amount: forecast.amount,
            weighted: forecast.weighted,
          },
          goal:
            goal === undefined
              ? null
              : {
                  amount: goal.amount,
                  achieved: goal.achieved,
                  rate: goal.rate,
                },
        };
      },
    }),
  });
};

export { dashboardModule };
