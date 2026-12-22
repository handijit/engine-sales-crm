import { addDays, getIsoWeekday, zonedTimeToInstant } from "@handijitcom/date";
import { HOLIDAY_COVERAGE, isHoliday } from "@handijitcom/tr-codes";

/** When the business works: the same hours every working day. */
type WorkHours = {
  /** `HH:MM`. */
  readonly start: string;
  readonly end: string;
  /** Monday to this ISO weekday (5: Friday, 6: Saturday, 7: Sunday). */
  readonly lastWeekday: number;
};

const MINUTE = 60_000;
/** Longer than any holiday: a rule that can never be met stops here. */
const LONGEST = 400;

/** Whether the calendar knows the day as a public holiday; past its last year none is known. */
const isKnownHoliday = (day: string): boolean =>
  day >= HOLIDAY_COVERAGE.from && day <= HOLIDAY_COVERAGE.to && isHoliday(day);

/** Whether the business works on a day; an eve's half holiday is a working day. */
const isWorkDay = (day: string, { lastWeekday }: WorkHours): boolean =>
  getIsoWeekday(day) <= lastWeekday && !isKnownHoliday(day);

/**
 * The moment `minutes` of working time are over, counted from `from` (a moment in milliseconds)
 * on the day `day`: nights, days off and public holidays do not count.
 */
const workingDeadline = (
  from: number,
  day: string,
  minutes: number,
  hours: WorkHours
): number => {
  let left = minutes * MINUTE;
  for (let ahead = 0; ahead <= LONGEST; ahead += 1) {
    const each = addDays(day, ahead);
    if (!isWorkDay(each, hours)) continue;
    const opens = Math.max(from, zonedTimeToInstant(each, hours.start));
    const closes = zonedTimeToInstant(each, hours.end);
    const open = Math.max(0, closes - opens);
    if (left <= open) return opens + left;
    left -= open;
  }
  return from + minutes * MINUTE;
};

export type { WorkHours };
export { isWorkDay, workingDeadline };
