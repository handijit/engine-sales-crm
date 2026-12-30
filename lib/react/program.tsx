import type { ProgramBridge } from "@handijitcom/app-kit";
import {
  createHelpScreenOf,
  DayStart,
  EngineProvider,
  FirstStart,
  ImportPage,
  ProgramFrame,
  ProgramSearch,
} from "@handijitcom/app-kit/program-react";
import type { ProgramFrameProps } from "@handijitcom/app-kit/program-react";
import type { SearchHit } from "@handijitcom/app-kit/react";
import { createAttachmentClient } from "@handijitcom/domain-attachment";
import {
  ALL_RECORDS,
  ATTACHMENTS_CHANNEL,
} from "@handijitcom/engine-sales-crm";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import { useMemo } from "react";
import type { FC, ReactNode } from "react";

import { BAR } from "./bar";
import { HELP } from "./help";
import { DeskContext } from "./kit";
import type { Desk } from "./kit";
import { MENU, SETTINGS_ITEM } from "./menu";
import { AccountPage } from "./pages/AccountPage";
import { AccountsPage } from "./pages/AccountsPage";
import { AgendaPage } from "./pages/AgendaPage";
import { CardsImportPage } from "./pages/CardsImportPage";
import { CatalogPage, ProductPage } from "./pages/CatalogPage";
import { FollowupsPage } from "./pages/FollowupsPage";
import { LeadConvertPage } from "./pages/LeadConvertPage";
import { LeadPage } from "./pages/LeadPage";
import { LeadsPage } from "./pages/LeadsPage";
import { OpportunitiesPage } from "./pages/OpportunitiesPage";
import { OpportunityPage } from "./pages/OpportunityPage";
import { QuotePage } from "./pages/QuotePage";
import { QuotesPage } from "./pages/QuotesPage";
import { ReportDetailScreen, ReportsScreen } from "./pages/ReportsScreen";
import { SettingsScreen } from "./pages/SettingsScreen";
import { StaffListPage, StaffPage } from "./pages/StaffPages";
import { TodayPage } from "./pages/TodayPage";
import { isWriteRoute } from "./routes";
import type { Route } from "./routes";
import { TOURS } from "./tours";

/** Whoever works here and what is in use: the rest is offered in no form and no cell. */
const IN_USE = { active: true } as const;
const REF_FILTERS = {
  account: { owner: IN_USE },
  activity: { owner: IN_USE },
  assignment_rule: { people: IN_USE, source: IN_USE },
  goal: { staff: IN_USE },
  lead: { owner: IN_USE, source: IN_USE },
  opportunity: { owner: IN_USE },
  visit_plan: { owner: IN_USE },
};

type CrmProgramProps = {
  readonly program: CrmProgramDefinition;
  /** The page's `window.desktop` as a client (`createClient()` of electron/renderer). */
  readonly bridge: ProgramBridge;
};

/** The page of what the search found (`shell.search`). */
const routeOf = ({ id: found, kind }: SearchHit): Route | null => {
  const id = String(found);
  switch (kind) {
    case "account":
    case "lead":
    case "opportunity":
    case "quote":
    case "product":
      return { view: kind, id };
    // A person is on their customer's page; the hit carries its id.
    case "contact_person":
      return { view: "account", id, tab: "people" };
    default:
      return null;
  }
};

/** What a route asks of its page: all of it but the page's own name. */
const askedOf = <Asked extends Route>(route: Asked): Omit<Asked, "view"> => {
  const asked: Omit<Asked, "view"> & { view?: unknown } = { ...route };
  delete asked.view;
  return asked;
};

/** A whole program on the engine: app-kit's frame with the program's menu and screens. */
const CrmProgram: FC<CrmProgramProps> = ({ program, bridge }) => {
  const glyph = program.glyph as ProgramFrameProps<Route>["glyph"];
  const items = useMemo(
    () =>
      program.menu.map((id) => {
        const { term, label, ...item } = MENU[id];
        return {
          id,
          ...item,
          label: term === undefined ? label : program.term(term),
        };
      }),
    [program]
  );
  const helpScreenOf = useMemo(
    () => createHelpScreenOf([...items, SETTINGS_ITEM]),
    [items]
  );
  const desk = useMemo(
    (): Desk => ({
      files: program.isModuleOn("attachments")
        ? createAttachmentClient(
            (method, args) =>
              bridge.invoke(ATTACHMENTS_CHANNEL, { method, args }) as never
          )
        : null,
    }),
    [bridge, program]
  );
  const screenOf = (route: Route): ReactNode => {
    switch (route.view) {
      case "today":
        return <TodayPage />;
      case "agenda":
        return <AgendaPage {...askedOf(route)} />;
      case "leads":
        return <LeadsPage {...askedOf(route)} />;
      case "lead":
        return <LeadPage key={route.id} id={route.id} />;
      case "lead-convert":
        return <LeadConvertPage key={route.id} id={route.id} />;
      case "accounts":
        return <AccountsPage {...askedOf(route)} />;
      case "account":
        return <AccountPage key={route.id} {...askedOf(route)} />;
      case "opportunities":
        return <OpportunitiesPage {...askedOf(route)} />;
      case "opportunity":
        return <OpportunityPage key={route.id} {...askedOf(route)} />;
      case "quotes":
        return <QuotesPage {...askedOf(route)} />;
      case "quote":
        return <QuotePage key={route.id} id={route.id} />;
      case "followups":
        return <FollowupsPage {...askedOf(route)} />;
      case "catalog":
        return <CatalogPage {...askedOf(route)} />;
      case "product":
        return <ProductPage key={route.id} id={route.id} />;
      case "staff-list":
        return <StaffListPage {...askedOf(route)} />;
      case "staff":
        return <StaffPage key={route.id} id={route.id} />;
      case "reports":
        return <ReportsScreen />;
      case "report":
        return <ReportDetailScreen key={route.id} id={route.id} />;
      case "import":
        return <ImportPage />;
      case "import-cards":
        return <CardsImportPage />;
      case "settings":
        // Not keyed by the section: a screen drawn anew would lose its unsaved fields.
        return (
          <SettingsScreen
            bridge={bridge}
            {...(route.section === undefined ? {} : { section: route.section })}
          />
        );
    }
  };
  return (
    <ProgramFrame<Route>
      name={program.name}
      glyph={glyph}
      bridge={bridge}
      initial={{ view: "today" }}
      items={items}
      settings={SETTINGS_ITEM}
      tabs
      bar={BAR}
      isWriteRoute={isWriteRoute}
      search={
        <ProgramSearch<Route>
          routeOf={routeOf}
          placeholder="Müşteri, aday, fırsat ya da teklif ara"
          kindLabels={{
            account: program.term("account"),
            contact_person: program.term("contactPerson"),
            lead: program.term("lead"),
            opportunity: program.term("opportunity"),
            quote: program.term("quote"),
            product: program.term("product"),
          }}
        />
      }
      help={HELP}
      tours={TOURS}
      newRecordKey
      helpScreenOf={helpScreenOf}
      firstRun={(done) => (
        <FirstStart
          name={program.name}
          glyph={glyph}
          objects="müşteri, aday, fırsat ve teklifler"
          done={done}
        />
      )}
    >
      {(route) => (
        <EngineProvider
          profile={program}
          terms={program.lookup}
          records={ALL_RECORDS}
          refFilters={REF_FILTERS}
        >
          <DeskContext value={desk}>
            <DayStart channel="shell.day.start">{screenOf(route)}</DayStart>
          </DeskContext>
        </EngineProvider>
      )}
    </ProgramFrame>
  );
};

export type { CrmProgramProps };
export { CrmProgram };
