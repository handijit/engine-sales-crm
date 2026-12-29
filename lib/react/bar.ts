import type { ProgramBar } from "@handijitcom/app-kit/program-react";
import type { BarFigure } from "@handijitcom/engine-sales-crm";

import type { Route } from "./routes";

/** The figures under every screen, each of the list it opens (`dashboard.bar`). */
const BAR: ProgramBar<Route> = {
  items: [
    {
      id: "open",
      label: "Açık fırsat",
      kind: "count",
      open: { view: "opportunities", tab: "open", as: "list" },
    },
    {
      id: "sales",
      label: "Bu ayki satış",
      kind: "money",
      open: { view: "opportunities", tab: "won-month", as: "list" },
    },
    {
      id: "calls",
      label: "Bugün aranacak",
      kind: "count",
      open: { view: "agenda", tab: "calls", as: "list" },
    },
    {
      id: "late",
      label: "Geciken görev",
      kind: "count",
      open: { view: "agenda", tab: "late", as: "list" },
      isWarning: true,
    },
  ],
  read: (run) => run<Readonly<Record<BarFigure, number>>>("dashboard.bar"),
};

export { BAR };
