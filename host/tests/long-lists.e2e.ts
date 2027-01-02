// A list longer than the screen draws at once: every row can be brought onto it, and the board
// says what it leaves out and leads to it.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { qaFolder } from "@handijitcom/qa";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { answerDialogs, button, menu, settings, tab, openRow } from "./drive";
import { launchHost, passFirstStart } from "./launch";

const more = (scope: Page | Locator): Locator =>
  button(scope, "Daha fazla göster");
/** The file the dialog answers with, brought in. */
const bring = async (
  page: Page,
  kind: string,
  name: string,
  rows: number
): Promise<void> => {
  await settings(page, "İçe ve dışa aktarma");
  await button(page, "İçe aktarmayı başlat").click();
  await page.getByRole("radio", { name: kind, exact: true }).click();
  await button(page, "Dosya seç").click();
  await expect(page.getByText(name)).toBeVisible();
  await button(page, "İleri").click();
  await button(page, "İleri").click();
  await expect(
    page.getByText(new RegExp(`${String(rows)} yeni kayıt eklenecek`))
  ).toBeVisible();
  await button(page, "İçe aktar").click();
  await button(page, "Geri al").first().waitFor();
};

/** The rows of the list on view: the lists left in other tabs keep theirs. */
const lines = (page: Page): Locator =>
  page.locator("tbody tr").filter({ visible: true });

test("every row of a long list comes onto the screen", async () => {
  test.setTimeout(240_000);
  const { app, page } = await launchHost();
  page.setDefaultTimeout(15_000);
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  const desk = qaFolder("qa-desk-");
  const COUNT = 230;
  const file = async (
    name: string,
    header: string,
    line: (at: number) => string
  ): Promise<void> => {
    const open = join(desk, name);
    const lines = Array.from({ length: COUNT }, (_, at) => line(at + 1));
    writeFileSync(open, `\uFEFF${[header, ...lines].join("\r\n")}\r\n`);
    await answerDialogs(app, { open, save: open });
  };
  await file(
    "firsatlar.csv",
    "Fırsat adı;Müşteri;Karar tarihi;Sorumlu",
    (at) => `Raf ${String(at)};Arısan Gıda;15.03.2031;Elif Aksoy`
  );
  await bring(page, "Fırsatlar", "firsatlar.csv", COUNT);
  await file(
    "sozlesmeler.csv",
    "Müşteri;Sözleşme;Başlangıç;Bitiş",
    (at) => `Arısan Gıda;Bakım ${String(at)};01.01.2030;31.12.2030`
  );
  await bring(page, "Sözleşmeler", "sozlesmeler.csv", COUNT);
  const mine = page
    .locator("tbody")
    .getByText(/^(Raf|Bakım) \d+$/)
    .filter({ visible: true });

  await test.step("the board leads to the list", async () => {
    await menu(page, "Fırsatlar");
    await page
      .getByText("Pano", { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByText(/\d{3} fırsat; karar tarihi en yakın 50 tanesi/)
    ).toBeVisible();
    await button(page, /: listede gör$/).click();
    await expect(lines(page)).toHaveCount(100);
    await more(page).click();
    await expect(lines(page)).toHaveCount(200);
    await more(page).click();
    await expect(more(page)).toHaveCount(0);
    await expect(mine).toHaveCount(COUNT);
  });

  await test.step("a customer's card", async () => {
    await menu(page, "Müşteriler");
    await tab(page, "Tümü");
    await openRow(page, /Arısan Gıda/);
    await tab(page, "Fırsatlar");
    await expect(lines(page)).toHaveCount(100);
    await more(page).click();
    await expect(lines(page)).toHaveCount(200);
    await more(page).click();
    await expect(more(page)).toHaveCount(0);
    await expect(mine).toHaveCount(COUNT);
  });

  await test.step("the contracts, which are searched too", async () => {
    await menu(page, "Takip");
    await tab(page, "Sözleşmeler");
    await expect(lines(page)).toHaveCount(100);
    await more(page).click();
    await expect(lines(page)).toHaveCount(200);
    await more(page).click();
    await expect(more(page)).toHaveCount(0);
    await expect(mine).toHaveCount(COUNT);
    await page.getByRole("searchbox").fill("Bakım 229");
    await expect(mine).toHaveCount(1);
  });
  await app.close();
});
