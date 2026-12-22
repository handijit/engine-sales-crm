/** An open opportunity as the forecast reads it. */
type ForecastRow = {
  readonly amount: number;
  /** `Pct2`: 2500 is 25%. */
  readonly probability: number;
};

/** What an amount is worth at a chance, in kuruş, half up (engine document section 3.4/4). */
const weighted = ({ amount, probability }: ForecastRow): number =>
  Math.floor((amount * probability + 5000) / 10_000);

/** The weighted forecast: the open opportunities' amounts, each at its stage's chance. */
const weightedTotal = (rows: readonly ForecastRow[]): number =>
  rows.reduce((sum, row) => sum + weighted(row), 0);

export type { ForecastRow };
export { weighted, weightedTotal };
