import { addDays, daysBetween } from "@handijitcom/date";

/** Fewer orders than this say nothing of how often a customer orders. */
const RHYTHM_ORDERS = 3;

/**
 * The day a customer's next order is expected: the last order's day plus the average days between
 * their orders. Null for fewer than three order days. `days` are in order, a day once.
 */
const nextOrderOn = (days: readonly string[]): string | null => {
  const first = days[0];
  const last = days.at(-1);
  if (days.length < RHYTHM_ORDERS || first === undefined || last === undefined)
    return null;
  return addDays(
    last,
    Math.round(daysBetween(first, last) / (days.length - 1))
  );
};

export { nextOrderOn, RHYTHM_ORDERS };
