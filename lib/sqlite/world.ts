import { companyVatRate, VAT_RATE_SETTING } from "@handijitcom/app-kit";
import { searchText } from "@handijitcom/data";
import type { DataContext } from "@handijitcom/data/sqlite";
import { instantToZonedTime } from "@handijitcom/date";
import type { Pct2 } from "@handijitcom/decimal";
import type { Outputs } from "@handijitcom/doc-template/sqlite";
import {
  createDocTemplateStore,
  createOutputs,
} from "@handijitcom/doc-template/sqlite";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import { crmError, SETTING_DEFAULTS } from "@handijitcom/engine-sales-crm";
import {
  BANK_ACCOUNTS_SETTING,
  serviceRecordOps,
} from "@handijitcom/engine-kit";
import type {
  EngineErrorCode,
  FieldMap,
  RecordDefinition,
  RecordService,
  Refusal,
} from "@handijitcom/engine-kit";
import {
  companyLetterhead,
  createCompanyClock,
  createSettingStore,
} from "@handijitcom/engine-kit/sqlite";
import type {
  CompanyClock,
  EngineWorld,
  OperationTable,
  OperationWorld,
  SettingStore,
} from "@handijitcom/engine-kit/sqlite";

import { SETTING_TABLE } from "./schema";
import { createServices } from "./services";
import type { CrmServices } from "./services";

/** What a world is made with. */
type WorldOptions = {
  readonly program: CrmProgramDefinition;
  /** The documents' stylesheet (`readDocumentCss()`). */
  readonly stylesheet: string;
};

/** What a later module tells an earlier one, each a list or a function set when it is made. */
type CrmHooks = {
  /** An activity was done: a lead's first contact, an opportunity's last contact. */
  readonly activityDone: ((activityId: string) => void)[];
  /** An activity said to be done was not. */
  readonly activityReopened: ((activityId: string) => void)[];
  /** A merge of two customers was taken back: the scans run again for both. */
  readonly contactUnmerged: (() => void)[];
};

/** One open file's services (`createWorld`). */
type CrmWorld = EngineWorld & {
  readonly program: CrmProgramDefinition;
  readonly data: DataContext;
  readonly operations: OperationWorld;
  readonly clock: CompanyClock;
  /** The company's local moment, `YYYY-MM-DDTHH:MM`. */
  readonly local: () => string;
  readonly settings: SettingStore;
  /** The rate of a line whose card and group have none (Ayarlar › Firma), as it is now. */
  readonly companyRate: () => Pct2;
  readonly outputs: Outputs;
  /** The domain packages' services. */
  readonly services: CrmServices;
  readonly hooks: CrmHooks;
  /** A record's channels over the service that keeps it. */
  readonly bridge: <F extends FieldMap>(
    definition: RecordDefinition<F>,
    service: RecordService
  ) => OperationTable;
  /** The service that keeps a record (`"account"`). */
  readonly record: (id: string) => RecordService;
  /** Another module's operation: its row or value, its refusal thrown. */
  readonly call: <T = Record<string, unknown>>(
    channel: string,
    input?: unknown
  ) => T;
};

/**
 * One open file's services, made once and handed to every module: engine-kit's world, the
 * company's clock, the settings, the outputs and the domain packages' services.
 */
const createWorld = (
  engine: EngineWorld,
  { program, stylesheet }: WorldOptions
): CrmWorld => {
  const { context, undo } = engine;
  const { data, transaction } = context;
  const records = new Map<string, RecordService>();
  const operations: OperationWorld = {
    isModuleOn: program.isModuleOn,
    track: undo.track,
    transaction,
  };
  const clock = createCompanyClock(data);
  // What the engine's SQL reads beside the rows (`lib/shared/sql.ts`).
  engine.db.raw.function("crm_today", () => clock.today());
  engine.db.raw.function("crm_search", { deterministic: true }, (given) =>
    searchText(String(given))
  );
  const settings = createSettingStore(data, {
    table: SETTING_TABLE,
    defaults: {
      ...SETTING_DEFAULTS,
      [VAT_RATE_SETTING]: program.vatRate,
      [BANK_ACCOUNTS_SETTING]: [],
      ...program.settings,
    },
  });
  // Every program starts with one (`vatRate`), so there always is.
  const companyRate = (): Pct2 => companyVatRate(settings) as Pct2;
  const hooks: CrmHooks = {
    activityDone: [],
    activityReopened: [],
    contactUnmerged: [],
  };
  return {
    ...engine,
    program,
    data,
    operations,
    clock,
    local: () => {
      const { date, time } = instantToZonedTime(Date.parse(clock.now()));
      return `${date}T${time.slice(0, 5)}`;
    },
    settings,
    companyRate,
    outputs: createOutputs({
      data,
      store: createDocTemplateStore(data),
      company: () => companyLetterhead(data, settings),
      stylesheet,
    }),
    services: createServices(context, clock, companyRate, () => {
      for (const told of hooks.contactUnmerged) told();
    }),
    hooks,
    bridge: (definition, service) => {
      records.set(definition.id, service);
      return serviceRecordOps(definition, service, {
        track: undo.track,
        isModuleOn: program.isModuleOn,
        text: program.text,
        transaction,
        batches: engine.serviceImports,
        refs: (record) => records.get(record),
      });
    },
    record: (id) => records.get(id) as RecordService,
    call: <T>(channel: string, input?: unknown): T => {
      const answer = (engine.ops[channel] as (input?: unknown) => unknown)(
        input
      ) as
        | Refusal
        | {
            readonly ok: true;
            readonly row?: unknown;
            readonly value?: unknown;
          };
      if (answer.ok) return ("row" in answer ? answer.row : answer.value) as T;
      const [first] = answer.fields;
      throw crmError(
        answer.code as EngineErrorCode,
        first?.message ?? answer.message,
        first?.field
      );
    },
  };
};

export type { CrmHooks, CrmWorld, WorldOptions };
export { createWorld };
