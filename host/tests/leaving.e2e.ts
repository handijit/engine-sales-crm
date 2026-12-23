// Whoever opens another page while a save is being written stays there: the save is kept, and the
// record it made does not open over what the user went to.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { button, dialog, field, menu, row, slow, tab } from "./drive";
import { launchHost, passFirstStart } from "./launch";
import { choose, click } from "./screens";

const HELD = 1500;

/** Goes to Raporlar while the answer is held, and is still there well after it came. */
const leaves = async (
  page: Page,
  leave: () => Promise<void>
): Promise<void> => {
  await leave();
  const heading = page.getByRole("heading", { name: "Raporlar" }).first();
  await expect(heading).toBeVisible({ timeout: HELD - 500 });
  await page.waitForTimeout(HELD + 1000);
  await expect(heading).toBeVisible();
};

test("a save that ends after its page was left pulls nobody back", async () => {
  test.setTimeout(120_000);
  const { app, page } = await launchHost();
  page.setDefaultTimeout(10_000);
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  for (const channel of [
    "quotes.quote:save",
    "quotes.quote.newRevision",
    "leads.lead.convert",
    "party.account:save",
  ])
    await slow(app, channel, HELD);
  const toReports = (): Promise<void> => menu(page, "Raporlar");

  await test.step("a quote made from its opportunity", async () => {
    await menu(page, "Fırsatlar");
    await row(page, /Kalıphane bakım anlaşması/).click();
    await click(page, "Teklif hazırla");
    await leaves(page, toReports);
    await menu(page, "Teklifler");
    await tab(page, "Taslak");
    await expect(row(page, /Kalıphane bakım anlaşması/)).toBeVisible();
  });

  await test.step("a quote's new version", async () => {
    await tab(page, "Gönderildi");
    await row(page, /Kardelen Un/).click();
    await choose(page, "Yeni sürüm");
    await leaves(page, toReports);
  });

  await test.step("a lead turned into a customer", async () => {
    await menu(page, "Adaylar");
    await tab(page, "Tümü");
    await row(page, /Tuna Bisiklet/).click();
    await click(page, "Müşteriye dönüştür");
    await click(page, "İleri");
    await click(page, "İleri");
    await click(page, "Dönüştür");
    await leaves(page, toReports);
  });

  await test.step("a dialog holds its user until it is saved, then opens the record", async () => {
    await menu(page, "Müşteriler");
    await button(page, "Yeni müşteri").first().click();
    await field(dialog(page), "Ad").fill("Öz Kaya Döküm");
    await button(dialog(page), "Kaydet").click();
    await page.keyboard.press("Escape");
    await page.goBack();
    await expect(dialog(page)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Öz Kaya Döküm" }).first()
    ).toBeVisible();
  });
  await app.close();
});
