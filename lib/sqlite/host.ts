import type { DataHost } from "@handijitcom/data/node";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import { RECORDS } from "@handijitcom/engine-sales-crm";
import { createEngineDataHost } from "@handijitcom/engine-kit/sqlite";
import type {
  EngineModule,
  OperationTable,
  SampleScript,
} from "@handijitcom/engine-kit/sqlite";

import { CRM_MIGRATION_CHAIN } from "./chain";
import { seedLists } from "./funnel";
import {
  activitiesModule,
  generateVisits,
  markMissed,
} from "./modules/activities";
import { attachmentsModule } from "./modules/attachments";
import { catalogModule } from "./modules/catalog";
import { coreModule } from "./modules/core";
import { dashboardModule } from "./modules/dashboard";
import { followupsModule, scanFollowups } from "./modules/followups";
import { goalsModule } from "./modules/goals";
import { leadsModule, remindFirstContacts } from "./modules/leads";
import { partyModule } from "./modules/party";
import { quotesModule, remindExpired } from "./modules/quotes";
import { reopenDue, salesModule } from "./modules/sales";
import { sampleModule } from "./modules/sample";
import { shellModule } from "./modules/shell";
import { staffModule } from "./modules/staff";
import { transferModule } from "./modules/transfer";
import { registerOutputs } from "./outputs";
import { ENGINE } from "./schema";
import { createWorld } from "./world";
import type { CrmWorld } from "./world";
import { createWriteLock, ROW_LOCKS } from "./write-lock";
import type { RowLocks } from "./write-lock";

type CrmDataHostOptions = {
  readonly program: CrmProgramDefinition;
  /** The documents' stylesheet (`readDocumentCss()` of `@handijitcom/print/node`). */
  readonly stylesheet: string;
  /** The sector's data part: its `paket_` tables, its operations and its sample. */
  readonly sector?: {
    readonly modules?: readonly EngineModule[];
    readonly operations?: (world: CrmWorld) => OperationTable;
    readonly sample?: SampleScript;
    /** The rows of its own tables that may not change any more. */
    readonly locks?: RowLocks;
  };
  /** The clock in milliseconds; default `Date.now()`. */
  readonly now?: () => number;
};

const NO_SAMPLE: SampleScript = () => undefined;

/** The data process's host of a program on the engine, over `data.sqlite`. */
const createCrmDataHost = ({
  program,
  stylesheet,
  sector = {},
  now,
}: CrmDataHostOptions): DataHost =>
  createEngineDataHost({
    engine: ENGINE,
    databaseFile: "data.sqlite",
    modules: CRM_MIGRATION_CHAIN,
    records: RECORDS,
    isModuleOn: program.isModuleOn,
    text: program.text,
    beforeWrite: () => createWriteLock({ ...ROW_LOCKS, ...sector.locks }),
    ...(now === undefined ? {} : { now }),
    ...(sector.modules === undefined
      ? {}
      : { sector: { modules: sector.modules } }),
    operations: (engine) => {
      const world = createWorld(engine, { program, stylesheet });
      engine.context.transaction(() => {
        seedLists(world.data, world.services, program.lists);
      });
      const startDay = (): void => {
        reopenDue(world);
        generateVisits(world);
        markMissed(world);
        remindExpired(world);
        scanFollowups(world);
      };
      const startHour = (): void => {
        remindFirstContacts(world);
      };
      const operations = {
        ...coreModule(world),
        ...partyModule(world),
        ...catalogModule(world),
        ...staffModule(world),
        ...activitiesModule(world),
        ...leadsModule(world),
        ...salesModule(world),
        ...quotesModule(world),
        ...followupsModule(world),
        ...goalsModule(world),
        ...attachmentsModule(world),
        ...dashboardModule(world),
        ...shellModule(world, { startDay, startHour }),
        ...transferModule(world),
        ...sampleModule(world, sector.sample ?? NO_SAMPLE),
        ...sector.operations?.(world),
      };
      registerOutputs(world);
      world.outputs.install();
      return operations;
    },
  });

export type { CrmDataHostOptions };
export { createCrmDataHost };
