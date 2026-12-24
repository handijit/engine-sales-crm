import type { DataHost } from "@handijitcom/data/node";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import { RECORDS } from "@handijitcom/engine-sales-crm";
import { createEngineDataHost } from "@handijitcom/engine-kit/sqlite";
import type {
  EngineModule,
  OperationTable,
  SamplePart,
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
import { finishAccepted, quotesModule, remindExpired } from "./modules/quotes";
import {
  remindLost,
  remindReopened,
  reopenDue,
  salesModule,
} from "./modules/sales";
import { sampleModule } from "./modules/sample";
import { shellModule } from "./modules/shell";
import { staffModule } from "./modules/staff";
import { transferModule } from "./modules/transfer";
import { registerOutputs } from "./outputs";
import { crmSample } from "./sample";
import { ENGINE } from "./schema";
import { retellTakenBack } from "./tasks";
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
    /** Default the engine's own (`crmSample`). */
    readonly sample?: SampleScript;
    /** Which of its tables are parts of another record, staying and going with it. */
    readonly sampleParts?: readonly SamplePart[];
    /** The rows of its own tables that may not change any more. */
    readonly locks?: RowLocks;
  };
  /** The clock in milliseconds; default `Date.now()`. */
  readonly now?: () => number;
};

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
      /** Visits, tasks and follow-ups the program opens by itself, from what stands today. */
      const remind = (): void => {
        remindLost(world);
        generateVisits(world);
        markMissed(world);
        remindExpired(world);
        scanFollowups(world);
      };
      const startDay = (): void => {
        finishAccepted(world);
        const reopened = reopenDue(world);
        // Nobody wrote these: they do not stop a merge from being taken back.
        world.services.party.contacts.derived(() => {
          remindReopened(world, reopened);
          remind();
        });
      };
      world.hooks.contactUnmerged.push(() => {
        retellTakenBack(world.data, remind);
      });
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
        ...sampleModule(world, {
          script: sector.sample ?? crmSample,
          startDay: () => {
            startDay();
            startHour();
          },
          modules: sector.modules ?? [],
          parts: sector.sampleParts ?? [],
        }),
        ...sector.operations?.(world),
      };
      registerOutputs(world);
      world.outputs.install();
      return operations;
    },
  });

export type { CrmDataHostOptions };
export { createCrmDataHost };
