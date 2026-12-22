import type { MenuItemId } from "@handijitcom/engine-sales-crm";
import type { ReactNode } from "react";
import {
  BarChart,
  Bell,
  Box,
  Buildings,
  Calendar3,
  FileText,
  Funnel,
  Gear,
  House,
  People,
  PersonPlus,
} from "react-bootstrap-icons";

import type { Route } from "./routes";

type MenuItem = {
  /** The item's name: a term the sector may say its own way, or a plain label. */
  readonly term?: string;
  readonly label: string;
  readonly route: Route;
  /** The other screens the item is current on (a record's page under its list). */
  readonly matches?: readonly Route["view"][];
  readonly icon: ReactNode;
};

/** Every item of the sidebar; the program's menu names those it has, in its order. */
const MENU: Readonly<Record<MenuItemId, MenuItem>> = {
  today: { label: "Bugün", route: { view: "today" }, icon: <House /> },
  agenda: { label: "Ajanda", route: { view: "agenda" }, icon: <Calendar3 /> },
  leads: {
    term: "lead.plural",
    label: "Adaylar",
    route: { view: "leads" },
    matches: ["lead", "lead-convert"],
    icon: <PersonPlus />,
  },
  accounts: {
    term: "account.plural",
    label: "Müşteriler",
    route: { view: "accounts" },
    matches: ["account"],
    icon: <Buildings />,
  },
  opportunities: {
    term: "opportunity.plural",
    label: "Fırsatlar",
    route: { view: "opportunities" },
    matches: ["opportunity"],
    icon: <Funnel />,
  },
  quotes: {
    term: "quote.plural",
    label: "Teklifler",
    route: { view: "quotes" },
    matches: ["quote"],
    icon: <FileText />,
  },
  followups: {
    term: "followup.plural",
    label: "Takip",
    route: { view: "followups" },
    icon: <Bell />,
  },
  catalog: {
    term: "product.plural",
    label: "Ürün ve hizmetler",
    route: { view: "catalog" },
    matches: ["product"],
    icon: <Box />,
  },
  staff: {
    term: "staff.plural",
    label: "Personel",
    route: { view: "staff-list" },
    matches: ["staff"],
    icon: <People />,
  },
  reports: {
    label: "Raporlar",
    route: { view: "reports" },
    matches: ["report"],
    icon: <BarChart />,
  },
};

const SETTINGS_ITEM = {
  id: "settings",
  route: { view: "settings" } as Route,
  matches: ["import", "import-cards"] as const,
  icon: <Gear />,
};

export { MENU, SETTINGS_ITEM };
