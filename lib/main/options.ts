import {
  createOperationJobs,
  engineProgramOptions,
} from "@handijitcom/app-kit/program";
import type { ProgramOptions } from "@handijitcom/app-kit/program";
import { createAttachmentExtension } from "@handijitcom/domain-attachment/electron";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import {
  ATTACHMENTS_CHANNEL,
  CRM_CHANNELS,
  OUTPUT_NAMES,
} from "@handijitcom/engine-sales-crm";
import { app, nativeImage, shell } from "electron";

type CrmProgramOptions = ReturnType<typeof engineProgramOptions> &
  Required<Pick<ProgramOptions, "jobs" | "outputs">> &
  Pick<ProgramOptions, "extension">;

/**
 * The engine's part of app-kit's `startProgram`: the page's channels, those the licence guard
 * refuses in read-only mode, the files kept beside a record, the outputs' names, and the hourly
 * look at whom nobody has spoken to in time.
 */
const crmProgramOptions = (
  program: CrmProgramDefinition
): CrmProgramOptions => ({
  ...engineProgramOptions({
    channels: CRM_CHANNELS,
    mainWrites: [ATTACHMENTS_CHANNEL],
    modules: program.modules,
  }),
  ...(program.isModuleOn("attachments")
    ? {
        extension: createAttachmentExtension({
          channel: ATTACHMENTS_CHANNEL,
          electron: { app, nativeImage, shell },
        }) as unknown as NonNullable<ProgramOptions["extension"]>,
      }
    : {}),
  outputs: () => ({ titleOf: (output: string) => OUTPUT_NAMES[output] }),
  jobs: (data) =>
    createOperationJobs(
      data,
      [
        {
          channel: "shell.day.start",
          label: "Günün hazırlığı",
          schedule: { kind: "every", minutes: 60 },
        },
      ],
      program.modules
    ),
});

export type { CrmProgramOptions };
export { crmProgramOptions };
