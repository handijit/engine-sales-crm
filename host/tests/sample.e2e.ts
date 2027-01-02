// The sample goes in one step after the company built on it, and what the company entered stays;
// the program opened again counts what the first opening counted.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { button, dialog, field, menu, row, settings, tab } from "./drive";
import { launchHost, passFirstStart } from "./launch";

/** The menu items whose tabs carry a count. */
const COUNTED = [
  "Ajanda",
  "Adaylar",
  "Müşteriler",
  "Fırsatlar",
  "Teklifler",
  "Takip",
  "Ürün ve hizmetler",
  "Personel",
];

/** What every counted tab and every home box says. */
const counts = async (page: Page): Promise<Record<string, string>> => {
  const said: Record<string, string> = {};
  await menu(page, "Bugün");
  const tiles = page.getByRole("button", { name: /Listeyi gör/ });
  await tiles.first().waitFor();
  said["Bugün"] = (await tiles.allTextContents()).join(" | ");
  for (const item of COUNTED) {
    await menu(page, item);
    const tabs = page.getByRole("tab");
    await expect(tabs.first()).toHaveText(/\d/);
    await page.waitForTimeout(500);
    said[item] = (await tabs.allTextContents()).join(" | ");
  }
  return said;
};

test("the program opened again counts what it counted at first", async () => {
  test.setTimeout(180_000);
  const first = await launchHost();
  first.page.setDefaultTimeout(10_000);
  await passFirstStart(first.page, {
    company: "Demir Ticaret",
    isSample: true,
  });
  const before = await counts(first.page);
  await first.app.close();
  const again = await launchHost({ folder: first.folder });
  again.page.setDefaultTimeout(10_000);
  await again.page.getByRole("heading", { name: "Bugün" }).first().waitFor();
  expect(await counts(again.page)).toEqual(before);
  await again.app.close();
});

test("the sample goes and what the company entered stays", async () => {
  const { app, page } = await launchHost();
  page.setDefaultTimeout(10_000);
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });

  await menu(page, "Müşteriler");
  await button(page, "Yeni müşteri").first().click();
  await field(dialog(page), "Ad").fill("Öz Kaya Döküm");
  await button(dialog(page), "Kaydet").click();
  await expect(
    page.getByRole("heading", { name: "Öz Kaya Döküm" }).first()
  ).toBeVisible();

  await settings(page, "Örnek veri");
  await button(page, "Örnek veriyi sil").click();
  await expect(dialog(page)).toContainText("Sizin girdikleriniz kalır");
  await button(dialog(page), "Örnek veriyi sil").click();
  await expect(page.getByText(/örnek kayıt silindi/)).toBeVisible();

  await menu(page, "Müşteriler");
  await expect(row(page, /Öz Kaya Döküm/)).toBeVisible();
  await expect(page.locator("tbody tr").filter({ visible: true })).toHaveCount(
    1
  );
  for (const [item, name] of [
    ["Fırsatlar", "Tümü"],
    ["Teklifler", "Tümü"],
    ["Adaylar", "Tümü"],
    ["Ajanda", "Tümü"],
    ["Takip", "Tümü"],
  ] as const) {
    await menu(page, item);
    await tab(page, name);
    await expect(
      page.locator("tbody tr").filter({ visible: true })
    ).toHaveCount(0);
  }
  await app.close();
});
