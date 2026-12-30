// What every test of the built program does: go to a menu item or a settings section, answer the file dialogs.
import type { ElectronApplication, Locator, Page } from "@playwright/test";

/** Answers the system's file dialogs, which no test can click. */
export const answerDialogs = (
  app: ElectronApplication,
  paths: { open: string; save: string }
) =>
  app.evaluate(({ dialog }, { open, save }) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [open] });
    dialog.showSaveDialog = () =>
      Promise.resolve({ canceled: false, filePath: save });
  }, paths);

export const menu = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).first().click();

export const settings = async (page: Page, section: string): Promise<void> => {
  await menu(page, "Ayarlar");
  await page
    .getByRole("navigation", { name: "Ayar bölümleri" })
    .getByRole("button", { name: section, exact: true })
    .click();
};

export const button = (scope: Page | Locator, name: string | RegExp): Locator =>
  scope.getByRole("button", { name, exact: typeof name === "string" });

/** The dialog on top. */
export const dialog = (page: Page): Locator => page.getByRole("dialog").last();

export const tab = (page: Page, name: string): Promise<void> =>
  page
    .getByRole("tab", { name: new RegExp(`^${name}`) })
    .first()
    .click();

export const row = (page: Page, text: string | RegExp): Locator =>
  page.getByRole("row", { name: text }).first();

/** Opens the record a row is of: its name is the row's first link, the other cells are edited. */
export const openLink = (row: Locator): Promise<void> =>
  row
    .locator("[data-ui-record-link]")
    .filter({ visible: true })
    .first()
    .click();
export const openRow = (page: Page, text: string | RegExp): Promise<void> =>
  openLink(row(page, text));

const escaped = (text: string): string => text.replace(/[()?.]/g, "\\$&");

/** A field by its label, required or not. */
export const field = (scope: Page | Locator, name: string): Locator =>
  scope
    .getByLabel(name, { exact: true })
    .or(
      scope.getByLabel(
        new RegExp(`^${escaped(name)}\\s*\\*?\\s*(\\(zorunlu\\))?$`)
      )
    )
    .first();

/** Picks an option of a choice or a searched list. */
export const choose = async (
  scope: Locator,
  label: string,
  option: RegExp
): Promise<void> => {
  await field(scope, label).click();
  await scope.page().getByRole("option", { name: option }).first().click();
};

/** Escape closes a message first; the drawer's own button closes the drawer. */
export const closeDrawer = (page: Page): Promise<void> =>
  dialog(page).getByRole("button", { name: "Kapat" }).first().click();

/** Holds the program's answer to one operation back, as a busy disk does. */
export const slow = (
  app: ElectronApplication,
  channel: string,
  milliseconds: number
): Promise<void> =>
  app.evaluate(
    ({ ipcMain }, { channel: held, milliseconds: wait }) => {
      type Handler = (event: unknown, ...args: unknown[]) => unknown;
      const handlers = (
        ipcMain as unknown as { _invokeHandlers: Map<string, Handler> }
      )._invokeHandlers;
      const answer = handlers.get("program:invoke") as Handler;
      handlers.set("program:invoke", async (event, ...args) => {
        const result = await answer(event, ...args);
        if (JSON.stringify(args).includes(`"${held}"`))
          await new Promise((done) => setTimeout(done, wait));
        return result;
      });
    },
    { channel, milliseconds }
  );
