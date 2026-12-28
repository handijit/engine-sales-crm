import { endOfMonth, startOfMonth } from "@handijitcom/date";

import { ACTIVITY } from "./records/activities";
import { OPPORTUNITY } from "./records/sales";

/** The lists the bottom bar opens and Bugün's work is found in, by the company's day. */
const barLists = (today: string) =>
  ({
    open: { record: OPPORTUNITY, filters: { state: ["open"] } },
    /** What was won this month, before VAT: the total under the list. */
    sales: {
      record: OPPORTUNITY,
      filters: {
        state: ["done"],
        closed: { from: startOfMonth(today), to: endOfMonth(today) },
      },
      sum: "won_amount",
    },
    calls: {
      record: ACTIVITY,
      filters: {
        kind: ["call"],
        status: ["planned"],
        due: { from: today, to: today },
      },
    },
    late: { record: ACTIVITY, filters: { late: true } },
  }) as const;
type BarFigure = keyof ReturnType<typeof barLists>;

export type { BarFigure };
export { barLists };
