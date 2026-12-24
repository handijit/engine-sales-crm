import { VAT_RATE_MAX, VAT_RATE_SETTING } from "@handijitcom/app-kit";
import {
  DOCUMENT_CHOICE_CHANNELS,
  documentChoiceOps,
} from "@handijitcom/doc-template/sqlite";
import {
  operation,
  operationTable,
  settingsOps,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { crmError } from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { nothing } from "../input";
import type { CrmWorld } from "../world";

/** A message text of Ayarlar › Mesaj metinleri: never empty. */
const messageText = z
  .string()
  .trim()
  .min(1, "Mesaj metni boş kalmaz.")
  .max(4000);

const whole = (min: number, max: number): z.ZodType =>
  z
    .number({ error: "Bir sayı yazın." })
    .int()
    .min(min, `En az ${String(min)} yazın.`)
    .max(max, `En çok ${String(max)} yazın.`);
const clockTime = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Saat yazın.");
const RULES: Readonly<Record<string, z.ZodType>> = {
  "leads.firstContactHours": whole(1, 200),
  "leads.workStart": clockTime,
  "leads.workEnd": clockTime,
  "leads.lastWeekday": whole(5, 7),
  "quotes.discountLimit": whole(0, 10_000),
  "quotes.validDays": whole(1, 365),
  "followups.inactiveDays": whole(7, 3650),
  [VAT_RATE_SETTING]: whole(0, VAT_RATE_MAX),
};

/** The rule of a setting's value, by its key; a setting without one keeps any JSON value. */
const schemaOf = (key: string): z.ZodType | undefined =>
  key.startsWith("messaging.text.") ? messageText : RULES[key];

const outputItem = z.object({
  output: z.string(),
  record: z.string(),
  layout: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

/** `core`: the settings, the program's words and the outputs main asks for. */
const coreModule = ({
  operations,
  outputs,
  program,
  settings,
  undo,
}: CrmWorld): OperationTable => ({
  ...settingsOps(operations, {
    settings,
    schemaOf,
    terms: program.terms,
  }),
  ...operationTable(operations, "core", {
    // Ayarlar's document choices (app-kit's section), over every document of the program.
    [DOCUMENT_CHOICE_CHANNELS.get]: operation({
      input: nothing,
      run: documentChoiceOps(outputs).get,
    }),
    [DOCUMENT_CHOICE_CHANNELS.save]: operation({
      input: z.unknown(),
      undo: "Belge seçenekleri değişti",
      run: documentChoiceOps(outputs).save,
    }),
    /** The step Geri al would take back now, by its number; null when there is none. */
    "core.undo.peek": operation({
      input: nothing,
      run: () => {
        const step = undo.peek();
        return step === null ? null : { step: step.to, label: step.label };
      },
    }),
    // `step` is the one the message offered: what was written after it is not taken back for it.
    "core.undo": operation({
      input: z.object({ step: z.number().int() }),
      write: true,
      run: ({ step: asked }) => {
        const step = undo.peek();
        if (step?.to !== asked)
          throw crmError(
            "WRONG_STATUS",
            "Ardından başka bir değişiklik yapıldı; bu işlem artık geri alınmaz."
          );
        undo.undo();
        return { label: step.label };
      },
    }),
    // A paper only looked at follows its record; `outputs.keep` keeps the one handed out.
    "outputs.render": operation({
      input: outputItem,
      run: (item) => outputs.render(item, { keep: false }),
    }),
    "outputs.merge": operation({
      input: z.object({ items: z.array(outputItem).min(1) }),
      run: ({ items }) => outputs.merge(items, { keep: false }),
    }),
    "outputs.keep": operation({
      input: z.object({ items: z.array(outputItem).min(1) }),
      write: true,
      run: ({ items }) => {
        outputs.merge(items);
      },
    }),
    "outputs.excel": operation({ input: outputItem, run: outputs.excel }),
  }),
});

export { coreModule };
