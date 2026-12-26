import type { Pct2 } from "@handijitcom/decimal";
import { ACCESS_MODULE } from "@handijitcom/access/sqlite";
import { DOC_TEMPLATE_MODULE } from "@handijitcom/doc-template/sqlite";
import { ATTACHMENT_MODULE } from "@handijitcom/domain-attachment/sqlite";
import { CASE_FILE_MODULE } from "@handijitcom/domain-case-file/sqlite";
import { COMMERCIAL_DOCUMENT_MODULE } from "@handijitcom/domain-commercial-document/sqlite";
import { EMPLOYEE_MODULE } from "@handijitcom/domain-employee/sqlite";
import { GOAL_MODULE } from "@handijitcom/domain-goal/sqlite";
import { OPPORTUNITY_MODULE } from "@handijitcom/domain-opportunity/sqlite";
import { PARTY_MODULE } from "@handijitcom/domain-party/sqlite";
import {
  dropInheritedVatRates,
  PRODUCT_MODULE,
} from "@handijitcom/domain-product/sqlite";
import { TAX_MODULE } from "@handijitcom/domain-tax/sqlite";
import { DEFAULT_VAT_RATE } from "@handijitcom/engine-sales-crm";
import { defineEngineModule } from "@handijitcom/engine-kit/sqlite";
import type {
  EngineModule,
  EngineModuleSpec,
} from "@handijitcom/engine-kit/sqlite";
import { PRINT_MODULE } from "@handijitcom/print/sqlite";
import { REPORT_MODULE } from "@handijitcom/report/sqlite";
import { WORKFLOW_MODULE } from "@handijitcom/workflow/sqlite";

import {
  CRM_SCHEMA_V1_SQL,
  CRM_TABLES,
  ENGINE,
  keepPast,
  noteContacts,
} from "./schema";

/** The packages' tables, in the engine document's order (section 3.3). */
const PACKAGE_MODULES: readonly EngineModuleSpec[] = [
  ACCESS_MODULE,
  WORKFLOW_MODULE,
  PRINT_MODULE,
  REPORT_MODULE,
  DOC_TEMPLATE_MODULE,
  PARTY_MODULE,
  TAX_MODULE,
  ATTACHMENT_MODULE,
  EMPLOYEE_MODULE,
  PRODUCT_MODULE,
  COMMERCIAL_DOCUMENT_MODULE,
  CASE_FILE_MODULE,
  OPPORTUNITY_MODULE,
  GOAL_MODULE,
];

/** The engine's own module. */
const CRM_MODULE: EngineModule = defineEngineModule({
  name: ENGINE.name,
  layer: "engine",
  tables: CRM_TABLES,
  steps: [
    CRM_SCHEMA_V1_SQL,
    // Every card had to have a rate: one like the company's goes, and follows it from now on.
    (db) => {
      dropInheritedVatRates(db, {
        companyRate: () => DEFAULT_VAT_RATE as Pct2,
      });
    },
    keepPast,
    noteContacts,
  ],
});

/** The migration chain (engine document section 3.3): it only ever grows. */
const CRM_MIGRATION_CHAIN: readonly EngineModule[] = Object.freeze([
  ...PACKAGE_MODULES.map((module) => defineEngineModule(module)),
  CRM_MODULE,
]);

export { CRM_MIGRATION_CHAIN, CRM_MODULE };
