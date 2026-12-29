import type { SettingsSectionId } from "@handijitcom/app-kit/react";

type AgendaTab = "today" | "calls" | "week" | "late" | "all" | "plans";
/** How a list is drawn; the route keeps it as it keeps the tab. */
type AgendaView = "calendar" | "list";
type OpportunitiesView = "board" | "list";
type LeadsTab =
  | "new"
  | "late"
  | "unowned"
  | "contacted"
  | "qualified"
  | "disqualified"
  | "all"
  | "sources"
  | "rules";
type AccountsTab = "all" | "people" | "tags";
type AccountPageTab =
  "summary" | "people" | "activities" | "opportunities" | "quotes" | "files";
type OpportunitiesTab =
  | "open"
  | "month"
  | "deferred"
  | "won-month"
  | "won"
  | "lost"
  | "all"
  | "stages"
  | "reasons"
  | "competitors";
type OpportunityPageTab = "summary" | "activities" | "quotes" | "files";
type QuotesTab =
  "draft" | "sent" | "accepted" | "rejected" | "expired" | "all" | "rules";
type FollowupsTab =
  "renewal" | "order_rhythm" | "inactive" | "all" | "contracts" | "rules";
type CatalogTab = "stock" | "service" | "all" | "groups";
type StaffTab = "active" | "left" | "all" | "goals";

/** Every screen of the program: one route per screen, a record's page carries its id. */
type Route =
  | { readonly view: "today" }
  | {
      readonly view: "agenda";
      readonly tab?: AgendaTab;
      /** Drawn as a calendar; a list otherwise. */
      readonly as?: AgendaView;
    }
  | { readonly view: "leads"; readonly tab?: LeadsTab }
  | { readonly view: "lead"; readonly id: string }
  | { readonly view: "lead-convert"; readonly id: string }
  | { readonly view: "accounts"; readonly tab?: AccountsTab }
  | {
      readonly view: "account";
      readonly id: string;
      readonly tab?: AccountPageTab;
    }
  | {
      readonly view: "opportunities";
      readonly tab?: OpportunitiesTab;
      /** Drawn as the funnel's board; a list otherwise. */
      readonly as?: OpportunitiesView;
    }
  | {
      readonly view: "opportunity";
      readonly id: string;
      readonly tab?: OpportunityPageTab;
    }
  | { readonly view: "quotes"; readonly tab?: QuotesTab }
  | { readonly view: "quote"; readonly id: string }
  | { readonly view: "followups"; readonly tab?: FollowupsTab }
  | { readonly view: "catalog"; readonly tab?: CatalogTab }
  | { readonly view: "product"; readonly id: string }
  | { readonly view: "staff-list"; readonly tab?: StaffTab }
  | { readonly view: "staff"; readonly id: string }
  | { readonly view: "reports" }
  | { readonly view: "report"; readonly id: string }
  | { readonly view: "import" }
  | { readonly view: "import-cards" }
  | { readonly view: "settings"; readonly section?: SettingsSectionId };

const WRITE_VIEWS: ReadonlySet<Route["view"]> = new Set([
  "import",
  "import-cards",
  "lead-convert",
]);
/** The pages that are a form from the start: a read-only program opens none of them. */
const isWriteRoute = ({ view }: Route): boolean => WRITE_VIEWS.has(view);

export type {
  AccountPageTab,
  AccountsTab,
  AgendaTab,
  AgendaView,
  CatalogTab,
  FollowupsTab,
  LeadsTab,
  OpportunitiesTab,
  OpportunitiesView,
  OpportunityPageTab,
  QuotesTab,
  Route,
  StaffTab,
};
export { isWriteRoute };
