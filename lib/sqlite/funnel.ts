import type { DataContext } from "@handijitcom/data/sqlite";
import { createStore } from "@handijitcom/data/sqlite";
import type { StageState, StartingLists } from "@handijitcom/engine-sales-crm";

import { nameColumns } from "./names";
import { CRM_TABLE } from "./schema";
import { FUNNEL } from "./services";
import type { CrmServices } from "./services";

type Stage = {
  readonly id: string;
  readonly version: number;
  readonly stage_key: string;
  readonly name: string;
  readonly probability: number;
  readonly state: StageState;
  readonly needs_quote: number;
  readonly sort_order: number;
};

const TONES = {
  open: "info",
  on_hold: "warning",
  done: "success",
  cancelled: "neutral",
} as const;

/** The order the board's columns stand in: the open ones, the waiting one, won, lost. */
const STATE_ORDER =
  "CASE state WHEN 'open' THEN 0 WHEN 'on_hold' THEN 1 WHEN 'done' THEN 2 ELSE 3 END";

const stagesOf = (data: DataContext): readonly Stage[] =>
  data.db
    .prepare(
      `SELECT id, version, stage_key, name, probability, state, needs_quote, sort_order
       FROM crm_stage WHERE deleted_at IS NULL ORDER BY ${STATE_ORDER}, sort_order, name_sort`
    )
    .all() as unknown as readonly Stage[];

/** Tells domain-case-file the funnel's stages: the engine's table is where they are kept. */
const defineFunnel = (
  data: DataContext,
  { caseFiles }: Pick<CrmServices, "caseFiles">
): void => {
  caseFiles.fileTypes.define(FUNNEL, {
    label: "Fırsat",
    waitDays: null,
    stages: stagesOf(data).map(({ name, stage_key, state }) => ({
      key: stage_key,
      label: name,
      state,
      tone: TONES[state],
    })),
  });
};

/** Writes a new file's starting lists, once: a list the user emptied stays empty. */
const seedLists = (
  data: DataContext,
  services: Pick<CrmServices, "caseFiles" | "opportunities">,
  { leadSources, lostReasons, stages }: StartingLists
): void => {
  if (data.db.prepare("SELECT 1 FROM crm_stage LIMIT 1").get() !== undefined)
    return;
  const stageStore = createStore(data, CRM_TABLE.stage);
  stages.forEach(
    ({ key, name, needsQuote = false, probability, state }, index) => {
      stageStore.insert({
        stage_key: key,
        ...nameColumns(name),
        probability,
        state,
        needs_quote: needsQuote,
        sort_order: index + 1,
      });
    }
  );
  const sources = createStore(data, CRM_TABLE.lead_source);
  leadSources.forEach((name, index) => {
    sources.insert({ ...nameColumns(name), sort_order: index + 1 });
  });
  lostReasons.forEach((label, index) => {
    services.opportunities.lostReasons.define(`r${String(index + 1)}`, {
      label,
      sortOrder: index + 1,
    });
  });
  defineFunnel(data, services);
};

export type { Stage };
export { defineFunnel, seedLists, stagesOf };
