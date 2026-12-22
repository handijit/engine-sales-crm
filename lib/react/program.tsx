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
import type {
  ImportOutcome,
  ProgramFrameProps,
} from "@handijitcom/app-kit/program-react";
import type { ProgramShortcut, SearchHit } from "@handijitcom/app-kit/react";
import { createAttachmentClient } from "@handijitcom/domain-attachment";
import {
  ALL_RECORDS,
  ATTACHMENTS_CHANNEL,
} from "@handijitcom/engine-sales-crm";
import type { CrmProgramDefinition } from "@handijitcom/engine-sales-crm";
import { useMemo, useState } from "react";
import type { FC, ReactNode } from "react";

import { HELP } from "./help";
import { createNewKey, DeskContext } from "./kit";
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
import type { Route } from "./routes";
import { TOURS } from "./tours";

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

/** A whole program on the engine: app-kit's frame with the program's menu and screens. */
const CrmProgram: FC<CrmProgramProps> = ({ program, bridge }) => {
  const glyph = program.glyph as ProgramFrameProps<Route>["glyph"];
  // An import may be taken back from its message while another screen is open: that screen is
  // then drawn again and reads what is left.
  const [imports, setImports] = useState(0);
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
  const [newKey] = useState(createNewKey);
  const desk = useMemo(
    (): Desk => ({
      newKey,
      files: program.isModuleOn("attachments")
        ? createAttachmentClient(
            (method, args) =>
              bridge.invoke(ATTACHMENTS_CHANNEL, { method, args }) as never
          )
        : null,
    }),
    [bridge, newKey, program]
  );
  const shortcuts = useMemo(
    (): readonly ProgramShortcut[] => [
      {
        id: "crm.new",
        shortcut: "Mod+N",
        label: "Açık listenin yenisi",
        group: "Program",
        run: newKey.press,
      },
    ],
    [newKey]
  );
  const imported = (outcome: ImportOutcome): void => {
    if (outcome !== "cancelled") setImports((count) => count + 1);
  };
  const screenOf = (route: Route): ReactNode => {
    switch (route.view) {
      case "today":
        return <TodayPage key={imports} />;
      case "agenda":
        return <AgendaPage key={imports} {...route} />;
      case "leads":
        return <LeadsPage key={imports} {...route} />;
      case "lead":
        return <LeadPage key={route.id} id={route.id} />;
      case "lead-convert":
        return <LeadConvertPage key={route.id} id={route.id} />;
      case "accounts":
        return <AccountsPage key={imports} {...route} />;
      case "account":
        return <AccountPage key={route.id} {...route} />;
      case "opportunities":
        return <OpportunitiesPage key={imports} {...route} />;
      case "opportunity":
        return <OpportunityPage key={route.id} {...route} />;
      case "quotes":
        return <QuotesPage {...route} />;
      case "quote":
        return <QuotePage key={route.id} id={route.id} />;
      case "followups":
        return <FollowupsPage key={imports} {...route} />;
      case "catalog":
        return <CatalogPage key={imports} {...route} />;
      case "product":
        return <ProductPage key={route.id} id={route.id} />;
      case "staff-list":
        return <StaffListPage key={imports} {...route} />;
      case "staff":
        return <StaffPage key={route.id} id={route.id} />;
      case "reports":
        return <ReportsScreen />;
      case "report":
        return <ReportDetailScreen key={route.id} id={route.id} />;
      case "import":
        return <ImportPage onDone={imported} />;
      case "import-cards":
        return <CardsImportPage onDone={imported} />;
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
      shortcuts={shortcuts}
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
