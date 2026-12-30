// The parts every program shares, driven in the built host as a user does.
import { expect, test } from "@playwright/test";

import {
  button,
  closeDrawer,
  menu,
  openLink,
  openRow,
  settings,
  tab,
} from "./drive";
import { launchHost, launchReadOnlyHost, passFirstStart } from "./launch";

test("the shared parts work in the built host", async () => {
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: false });

  await test.step("the company typed at the first start is in Ayarlar and is changed there", async () => {
    await settings(page, "Firma");
    await expect(page.getByRole("textbox", { name: /Firma adı/ })).toHaveValue(
      "Demir Ticaret"
    );
    await page
      .getByRole("textbox", { name: "İl", exact: true })
      .fill("Kocaeli");
    await page.getByRole("button", { name: "Kaydet" }).first().click();
    await expect(page.getByText("Firma bilgileri kaydedildi.")).toBeVisible();
  });

  await test.step("every menu item opens", async () => {
    await menu(page, "Raporlar");
    await expect(
      page.getByRole("heading", { name: "Raporlar" }).first()
    ).toBeVisible();
    await menu(page, "Bugün");
    await expect(
      page.getByRole("heading", { name: "Bugün" }).first()
    ).toBeVisible();
  });
  await app.close();
});

// ORTAK section 11: without a valid license every write is greyed and says why; reading, printing,
// exports and backups stay open. The engine adds its own writes here: a write without `isWrite`
// on a page's action, or a dialog that is not `WriteFormDialog`, stays open and fails.
test("the program is read-only while its license is not valid", async () => {
  const { app, page } = await launchReadOnlyHost("Demir Ticaret");
  await settings(page, "Firma");
  const save = page.getByRole("button", { name: "Kaydet" }).first();
  await expect(save).toBeDisabled();
  await save.locator('xpath=ancestor::*[@tabindex="0"][1]').focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await settings(page, "Yedekleme");
  await expect(
    page.getByRole("button", { name: "Şimdi yedek al" })
  ).toBeEnabled();
  // The engine's own writes. By its words: a greyed button may draw its reason beside them.
  const greyed = (name: string | RegExp) =>
    expect(
      page.getByRole("button").filter({ hasText: name }).first()
    ).toBeDisabled();
  const open = async (item: string, listTab: string, text?: RegExp) => {
    await menu(page, item);
    await tab(page, listTab);
    if (text !== undefined) await openRow(page, text);
  };
  const greyedItems = async (names: readonly string[]): Promise<void> => {
    await button(page, "Diğer işlemler").click();
    for (const name of names)
      await expect(
        page.getByRole("menuitem").filter({ hasText: name }).first()
      ).toBeDisabled();
    await page.keyboard.press("Escape");
  };
  for (const [item, listTab, add] of [
    ["Ajanda", "Gecikmiş", "Yeni aktivite"],
    ["Ajanda", "Ziyaret planları", "Yeni ziyaret planı"],
    ["Adaylar", "Tümü", "Yeni aday"],
    ["Adaylar", "Geliş yolları", "Yeni geliş yolu"],
    ["Adaylar", "Kurallar", "Yeni atama kuralı"],
    ["Müşteriler", "Tümü", "Yeni müşteri"],
    ["Müşteriler", "Yetkililer", "Yeni yetkili"],
    ["Müşteriler", "Etiketler", "Yeni etiket"],
    ["Fırsatlar", "Açık", "Yeni fırsat"],
    ["Fırsatlar", "Aşamalar", "Yeni aşama"],
    ["Teklifler", "Taslak", "Yeni teklif"],
    ["Takip", "Sözleşmeler", "Yeni sözleşme"],
    ["Ürün ve hizmetler", "Ürün grupları", "Yeni ürün grubu"],
    ["Personel", "Çalışanlar", "Yeni personel"],
    ["Personel", "Hedefler", "Yeni hedef"],
  ] as const)
    await test.step(add, async () => {
      await open(item, listTab);
      await greyed(add);
      // Ctrl+N opens nothing that could not be saved.
      await page.keyboard.press("ControlOrMeta+n");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  await open("Ajanda", "Gecikmiş");
  await greyed("Sonucu yaz");
  await openLink(page.locator("tbody tr").filter({ visible: true }).first());
  await greyed("Değiştir");
  await greyed("İptal et");
  await closeDrawer(page);
  await open("Takip", "Tümü");
  await greyed("Arandı");
  await greyed("Vazgeç");
  await open("Adaylar", "Tümü", /Safir Kaplama/);
  await greyed("Müşteriye dönüştür");
  await greyed("Görüşmeyi yaz");
  await greyedItems(["Uygun", "Ele", "Bilgileri düzenle", "Sil"]);
  await open("Müşteriler", "Tümü", /Beyaz Tekstil/);
  await greyed("Yeni fırsat");
  await greyed("Yeni aktivite");
  await greyedItems(["Bilgileri düzenle", "Sil"]);
  await open("Fırsatlar", "Açık", /Kalıphane bakım anlaşması/);
  await greyed("Teklif hazırla");
  await greyed("Aşamayı değiştir");
  await greyedItems(["Fırsatı düzenle", "Ertele", "Kaybedildi", "Sil"]);
  await open("Teklifler", "Taslak", /Örnek Yapı/);
  await greyed(/^Gönder/);
  await open("Teklifler", "Gönderildi", /Kardelen Un/);
  await greyed("Kabul edildi");
  await expect(button(page, "Teklifi yazdır")).toBeEnabled();
  await greyed("Düzelt (yeni sürüm)");
  await greyedItems(["Reddedildi"]);
  await app.close();
});
