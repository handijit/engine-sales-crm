// "Geri al" on a message takes back what the message says and nothing else, however long the
// message stays and whichever screen is open by then.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { button, dialog, field, menu, row, openRow } from "./drive";
import { launchHost, passFirstStart } from "./launch";
import { choose } from "./screens";

const act = async (page: Page, name: string): Promise<Locator> => {
  await choose(page, name);
  return dialog(page);
};
/** The "Geri al" of the message that says `text`. */
const undoOf = (page: Page, text: string): Locator =>
  button(
    page
      .getByRole("region", { name: "Bildirimler" })
      .getByRole("status")
      .filter({ hasText: text }),
    "Geri al"
  );

test("a message takes back its own act and no other", async () => {
  const { app, page } = await launchHost();
  page.setDefaultTimeout(8_000);
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  const isLeft = page
    .getByText("Ayrıldı", { exact: true })
    .filter({ visible: true })
    .first();
  const leaves = async (): Promise<void> => {
    await button(await act(page, "İşten ayrıldı"), "Ayrıldı").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(isLeft).toBeVisible();
  };

  await test.step("not what was written after it", async () => {
    await menu(page, "Personel");
    await openRow(page, /Elif Aksoy/);
    await leaves();
    const box = await act(page, "Bilgileri düzenle");
    await field(box, "Ad soyad").fill("Elif Aksoy Kaya");
    await button(box, "Kaydet").click();
    const name = page.getByRole("heading", { name: "Elif Aksoy Kaya" }).first();
    await expect(name).toBeVisible();
    await undoOf(page, "Personel ayrıldı.").click();
    await expect(
      page.getByText(
        "Ardından başka bir değişiklik yapıldı; bu işlem artık geri alınmaz."
      )
    ).toBeVisible();
    await expect(name).toBeVisible();
    await expect(isLeft).toBeVisible();
  });

  await test.step("and from another screen, which then shows it", async () => {
    await menu(page, "Personel");
    await openRow(page, /Murat Çetin/);
    await leaves();
    await menu(page, "Personel");
    await expect(row(page, /Elif|Murat/)).toHaveCount(0);
    await undoOf(page, "Personel ayrıldı.").last().click();
    await expect(row(page, /Murat Çetin/)).toBeVisible();
  });
  await app.close();
});
