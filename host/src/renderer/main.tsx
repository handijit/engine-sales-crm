import "@handijitcom/engine-sales-crm/styles.css";

import type { ProgramBridge } from "@handijitcom/app-kit";
import { createClient } from "@handijitcom/electron/renderer";
import { CrmProgram } from "@handijitcom/engine-sales-crm/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { PROGRAM } from "../../program";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <CrmProgram
      program={PROGRAM}
      bridge={createClient() as unknown as ProgramBridge}
    />
  </StrictMode>
);
