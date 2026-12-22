import {
  operation,
  operationTable,
  settingsOps,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { z } from "zod";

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
}: CrmWorld): OperationTable => ({
  ...settingsOps(operations, {
    settings,
    schemaOf,
    terms: program.terms,
  }),
  ...operationTable(operations, "core", {
    "outputs.render": operation({ input: outputItem, run: outputs.render }),
    "outputs.merge": operation({
      input: z.object({ items: z.array(outputItem).min(1) }),
      run: ({ items }) => outputs.merge(items),
    }),
    "outputs.excel": operation({ input: outputItem, run: outputs.excel }),
  }),
});

export { coreModule };
