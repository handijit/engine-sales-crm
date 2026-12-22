import {
  ALL_RECORDS,
  LEAD_SOURCE,
  LOST_REASON,
  NUMBER_SERIES,
  STAGE,
} from "@handijitcom/engine-sales-crm";
import {
  firstRunOps,
  operation,
  operationTable,
  searchOps,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";

import { nothing } from "../input";
import { searchSources } from "../search";
import type { CrmWorld } from "../world";

/** A new file has the program's own stages, reasons and sources. */
const READY: readonly string[] = [
  STAGE.id,
  LOST_REASON.id,
  LEAD_SOURCE.id,
  NUMBER_SERIES.id,
];

type ShellParts = {
  /** Writes what a new day brings: the visits, the reminders, whom to call. */
  readonly startDay: () => void;
  /** Tells whom nobody has spoken to in time; the hours pass within a day. */
  readonly startHour: () => void;
};

/** `shell`: the first start, the start of a day and the search in the top bar. */
const shellModule = (
  world: CrmWorld,
  { startDay, startHour }: ShellParts
): OperationTable => {
  const { clock, data, operations, settings } = world;
  /** The day that is ready in this open file. */
  let readyOn = "";
  return {
    ...firstRunOps(operations, {
      data,
      settings,
      hasRecords: () =>
        ALL_RECORDS.some(
          (record) =>
            !READY.includes(record.id) &&
            world.record(record.id).list({
              search: "",
              filters: {},
              sort: record.list.defaultSort,
              offset: 0,
              limit: 1,
            }).total > 0
        ),
    }),
    ...searchOps(operations, { sources: searchSources(world) }),
    ...operationTable(operations, "shell", {
      /** The program asks for it before its first screen, the scheduler every hour. */
      "shell.day.start": operation({
        input: nothing,
        write: true,
        run: () => {
          const today = clock.today();
          if (readyOn !== today) startDay();
          startHour();
          readyOn = today;
          return { today };
        },
      }),
    }),
  };
};

export { shellModule };
