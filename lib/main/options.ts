import { engineProgramOptions } from "@handijitcom/app-kit/program";
import type { ProgramOptions } from "@handijitcom/app-kit/program";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import { OUTPUT_NAMES, CRM_CHANNELS } from "@handijitcom/engine-sales-crm";

type CrmProgramOptions = ReturnType<typeof engineProgramOptions> &
  Required<Pick<ProgramOptions, "outputs">>;

/**
 * The engine's part of app-kit's `startProgram`: the page's channels, those the licence guard
 * refuses in read-only mode, and the outputs' names.
 */
const crmProgramOptions = (
  program: CrmProgramDefinition
): CrmProgramOptions => ({
  ...engineProgramOptions({
    channels: CRM_CHANNELS,
    modules: program.modules,
  }),
  outputs: () => ({ titleOf: (output: string) => OUTPUT_NAMES[output] }),
});

export type { CrmProgramOptions };
export { crmProgramOptions };
