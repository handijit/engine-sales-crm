import { getIsoWeekday } from "@handijitcom/date";
import type { CalendarRule } from "@handijitcom/recurrence";

import type { VisitFrequency } from "../lists";

/** A visit plan's rule: from its first day on, moved off weekends and public holidays. */
const visitRule = (frequency: VisitFrequency, start: string): CalendarRule => {
  const nonBusinessDay = { action: "forward" } as const;
  if (frequency === "weekly" || frequency === "biweekly")
    return {
      schema: 1,
      frequency: "weekly",
      interval: frequency === "weekly" ? 1 : 2,
      start,
      weekdays: [getIsoWeekday(start) as 1],
      nonBusinessDay,
    };
  return {
    schema: 1,
    frequency: "monthly",
    interval: frequency === "monthly" ? 1 : 3,
    start,
    monthDays: [Number(start.slice(8))],
    nonBusinessDay,
  };
};

export { visitRule };
