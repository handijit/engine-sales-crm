// The host's data process (Electron's utility process).
import { serveDataProcess } from "@handijitcom/data/electron";
import { createCrmDataHost } from "@handijitcom/engine-sales-crm/sqlite";

import { PROGRAM } from "../../program";

declare const __DOCUMENT_CSS__: string;

serveDataProcess(
  process.parentPort,
  createCrmDataHost({ program: PROGRAM, stylesheet: __DOCUMENT_CSS__ })
);
