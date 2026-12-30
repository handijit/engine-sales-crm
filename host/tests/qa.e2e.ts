// The design standard's acceptance gates (TASARIM section 12) on the built host, with
// @handijitcom/qa: every screen, tab and dialog in both themes and the size set, the main tasks,
// the guided tours, every import and what is typed as a dialog opens. The report goes to
// host/qa-report; the screens are in `screens.ts`, the tasks in `tasks.ts`.
import { join } from "node:path";

import {
  assertQaPassed,
  defineQa,
  electronHooks,
  engineOf,
  keepScreenList,
  qaFolder,
  runQa,
} from "@handijitcom/qa";
import type { QaDefinition, QaPage } from "@handijitcom/qa";
import { test } from "@playwright/test";

import { PROGRAM } from "../program";
import { pressedOf } from "./buttons";
import { answerDialogs, menu, settings, tab } from "./drive";
import { launchHost, launchReadOnlyHost, passFirstStart } from "./launch";
import { asPage, click, screens } from "./screens";
import { TASKS } from "./tasks";

/** The engine's own folder, and the folder of the runs' reports. */
const ROOT = join(import.meta.dirname, "../..");
const REPORTS = join(import.meta.dirname, "../qa-report");
const ENGINE = engineOf(ROOT);

/** Where a figure of the bar lands: on its list, whatever it reads that day. */
const FIGURES: readonly (readonly [RegExp, string])[] = [
  [/^Açık fırsat [\d•−-]/u, "Fırsatlar"],
  [/^Bu ayki satış [\d•−-]/u, "Fırsatlar"],
  [/^Bugün aranacak [\d•−-]/u, "Ajanda"],
  [/^Geciken görev [\d•−-]/u, "Ajanda"],
];
/**
 * Where a button leads that is not named after its page: a home page's box is a count, its list a
 * filter of a menu's page; an opportunity's quote opens under Teklifler, and a lead turned into a
 * customer at its opportunity.
 */
const NAMED = {
  Dönüştür: "Fırsatlar",
  "Teklif hazırla": "Teklifler",
  "Teklifi aç": "Teklifler",
  "Taslağı sil": "Fırsatlar",
  ...Object.fromEntries(
    Array.from({ length: 100 }, (_, count) => String(count)).flatMap(
      (count) => [
        [`Bugünkü aktivite ${count} Listeyi gör →`, "Ajanda"],
        [`Gecikmiş aktivite ${count} Listeyi gör →`, "Ajanda"],
        [`İlk teması geciken aday ${count} Listeyi gör →`, "Adaylar"],
        [`Sorumlusuz aday ${count} Listeyi gör →`, "Adaylar"],
        [`${count} müşteri aranmayı bekliyor`, "Takip"],
      ]
    )
  ),
};
const TARGETS = new Proxy<Record<string, string>>(NAMED, {
  get: (named, label) =>
    named[String(label)] ??
    FIGURES.find(([begins]) => begins.test(String(label)))?.[1],
});

const HOME: QaDefinition["routes"] = [
  { name: "Bugün", open: { menu: "Bugün" } },
];
/** What a phase that depends on neither theme nor size is run on. */
const ONCE = {
  viewports: [{ width: 1280, height: 800 }],
  themes: ["light"],
} satisfies Partial<QaDefinition>;
type Phase = "buttons" | "imports" | "tasks" | "tour" | "tours" | "typing";

const run = async (
  name: string,
  {
    checks,
    isReadOnly = false,
    ...definition
  }: Omit<QaDefinition, "app"> & {
    readonly checks: readonly Phase[];
    readonly isReadOnly?: boolean;
  }
): Promise<void> => {
  test.setTimeout(60 * 60_000);
  const company = "Demir Ticaret";
  const { app, page } = await (isReadOnly
    ? launchReadOnlyHost(company)
    : launchHost());
  if (!isReadOnly) await passFirstStart(page, { company, isSample: true });
  const desk = qaFolder("qa-desk-");
  await answerDialogs(app, {
    open: join(desk, "yok.xlsx"),
    save: join(desk, "kayit.pdf"),
  });
  const report = await runQa(
    page,
    defineQa({
      app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
      // What the read-only program shows is not all a screen has: its report counts for no list.
      ...(isReadOnly ? {} : { engine: ENGINE }),
      targets: TARGETS,
      // A document's totals write the discount with its sign; it is nobody's debt.
      rules: { balanceExempt: ["Taslak teklif"] },
      ...definition,
    }),
    {
      out: join(REPORTS, name),
      checks: [...checks],
    }
  );
  await app.close();
  assertQaPassed(report);
};

test("QA gates", () =>
  run("screens", { routes: screens({ hasDialogs: true }), checks: ["tour"] }));

test("QA tasks", () =>
  run("tasks", {
    ...ONCE,
    routes: HOME,
    tasks: [...TASKS],
    checks: ["tasks"],
  }));

test("QA guided tours", () =>
  run("tours", {
    ...ONCE,
    routes: HOME,
    tours: {
      open: (page: QaPage) =>
        asPage(page)
          .getByText("Yardım", { exact: true })
          .filter({ visible: true })
          .first()
          .click(),
    },
    checks: ["tours"],
  }));

test("QA typing", () =>
  run("typing", {
    ...ONCE,
    routes: screens({ hasDialogs: true }),
    checks: ["typing"],
  }));

/** Every list from a CSV and an Excel file: it stands in its list and "Geri al" takes it out. */
test("QA imports", () =>
  run("imports", {
    ...ONCE,
    routes: HOME,
    imports: {
      open: async (page) => {
        await settings(asPage(page), "İçe ve dışa aktarma");
        await click(asPage(page), "İçe aktarmayı başlat");
      },
      values: {
        "party.contact-person": { account: "Arısan Gıda" },
        "leads.lead": { source: "Telefon" },
        "sales.opportunity": { account: "Arısan Gıda", owner: "Elif Aksoy" },
        "catalog.product": { unit: "adet" },
        // A customer the sample visits with no plan.
        "activities.visit-plan": {
          account: "Zirve Baskı",
          owner: "Elif Aksoy",
        },
        "followups.contract-term": { account: "Arısan Gıda" },
      },
      names: { "activities.visit-plan": "account" },
      lists: {
        "party.account": (page) => list(page, "Müşteriler", "Tümü"),
        "party.contact-person": (page) =>
          list(page, "Müşteriler", "Yetkililer"),
        "leads.lead": (page) => list(page, "Adaylar", "Tümü"),
        "sales.opportunity": (page) => list(page, "Fırsatlar", "Tümü"),
        "catalog.product": (page) => list(page, "Ürün ve hizmetler", "Tümü"),
        "activities.visit-plan": (page) =>
          list(page, "Ajanda", "Ziyaret planları"),
        "followups.contract-term": (page) => list(page, "Takip", "Sözleşmeler"),
      },
    },
    checks: ["imports"],
  }));
const list = async (
  page: QaPage,
  item: string,
  name: string
): Promise<void> => {
  await menu(asPage(page), item);
  await tab(asPage(page), name);
};

test("QA gates of the read-only program", () =>
  run("read-only", {
    isReadOnly: true,
    routes: screens({ hasDialogs: false }),
    // Its buttons are the shell test's: which are greyed, which stay open.
    checks: ["tour"],
  }));

// Every button of every screen, a few screens at a time: pressing them changes the data, so each
// group starts on a sample of its own.
const ALL = screens({ hasDialogs: true });
for (const [at, { buttons, routes: group }] of pressedOf(ALL).entries()) {
  test(`QA buttons: ${group.map(({ name }) => name).join(", ")}`, () =>
    run(`buttons-${String(at)}`, {
      ...ONCE,
      routes: group,
      buttons,
      checks: ["buttons"],
    }));
}

// Last: what passed above, for the programs of this engine to leave out of their own runs.
test("QA screen list", () => {
  keepScreenList({
    reports: REPORTS,
    engine: ENGINE,
    program: PROGRAM,
    file: join(ROOT, "qa-screens.json"),
  });
});
