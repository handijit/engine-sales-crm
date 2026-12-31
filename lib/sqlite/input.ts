import { z } from "zod";

/** The operations' inputs: a record's id, a day, a local moment. */
const id = z.string().min(1, "Seçin.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih yazın.");
const moment = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Tarih ve saat yazın.");
/** An operation that asks for nothing. */
const nothing = z.object({}).optional();
/** Why something was done: it may be left out, and the record then says so. */
const whyIfTold = z
  .string()
  .trim()
  .max(300)
  .transform((told) => told || "Neden yazılmadı");
const text = z.string().trim().max(2000);

export { day, id, moment, nothing, text, whyIfTold };
