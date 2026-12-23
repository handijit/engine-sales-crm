// The main tasks (program-docs ux/sales-crm.md section 3), done as a user does them.
import type { TaskSpec } from "@handijitcom/qa";
import { expect } from "@playwright/test";

import { button, dialog as box, field, menu, row, tab } from "./drive";
import { asPage, choose, click } from "./screens";

export const TASKS: readonly TaskSpec[] = [
  {
    name: "G1 Telefonla gelen aday",
    start: "Bugün",
    budget: { clicks: 5, keys: 60 },
    run: async (page) => {
      const own = asPage(page);
      await click(own, "Yeni aday");
      await field(box(own), "Firma").fill("Öz Kaya Döküm");
      await field(box(own), "Telefon").fill("0532 111 22 33");
      await field(box(own), "Nereden geldi").click();
      await own.getByRole("option", { name: "Telefon" }).click();
      await click(box(own), "Kaydet");
      await own
        .getByRole("heading", { name: "Öz Kaya Döküm" })
        .first()
        .waitFor();
    },
  },
  {
    name: "G2 Adayı ara, müşteriye ve fırsata dönüştür",
    start: "Bugün",
    budget: { clicks: 8, keys: 60 },
    run: async (page) => {
      const own = asPage(page);
      await menu(own, "Adaylar");
      await row(own, /Defne Kozmetik/).click();
      await click(own, "Görüşmeyi yaz");
      await field(box(own), "Sonuç").fill("Kapasite artıracak, teklif istedi");
      await click(box(own), "Kaydet");
      await click(own, "Müşteriye dönüştür");
      await click(own, "İleri");
      await click(own, "İleri");
      await click(own, "Dönüştür");
      await own.getByText("Aday müşteriye dönüştürüldü.").waitFor();
    },
  },
  {
    name: "G3 Üç satırlık teklif, PDF'i hazır",
    start: async (page) => {
      await menu(asPage(page), "Fırsatlar");
      await row(asPage(page), /Kalıphane bakım anlaşması/).click();
      await button(asPage(page), "Teklif hazırla").waitFor();
    },
    budget: { clicks: 8, keys: 60 },
    run: async (page) => {
      const own = asPage(page);
      await click(own, "Teklif hazırla");
      const picker = own.getByRole("combobox", { name: /Satır ekle/ });
      for (const name of ["Yıllık bakım", "Hava filtresi", "Yağ filtresi"]) {
        await picker.click();
        await own.keyboard.type(name);
        await own
          .getByRole("option", { name: new RegExp(`^${name}`) })
          .waitFor();
        await own.keyboard.press("Enter");
        await own
          .getByRole("row", { name: new RegExp(name) })
          .first()
          .waitFor();
      }
      await click(own, /^Gönder/);
      await click(own, "Teklifi yazdır");
      await button(box(own), /PDF/).first().waitFor();
    },
  },
  {
    name: "G4 Teklifin yeni sürümü ve farkı",
    start: async (page) => {
      // The printed quote may still be open over the page.
      await asPage(page).keyboard.press("Escape");
      await menu(asPage(page), "Teklifler");
      await tab(asPage(page), "Gönderildi");
      await row(asPage(page), /Kardelen Un/).click();
      await button(asPage(page), "Kabul edildi").waitFor();
    },
    budget: { clicks: 4 },
    run: async (page) => {
      const own = asPage(page);
      await choose(own, "Yeni sürüm");
      await button(own, /^Gönder/).waitFor();
      await choose(own, "Önceki sürümle farkı");
      await own.getByRole("heading", { name: /arasındaki fark/ }).waitFor();
    },
  },
  {
    name: "G5 Sınırı aşan iskonto gerekçesiyle gider",
    start: async (page) => {
      await menu(asPage(page), "Teklifler");
      await tab(asPage(page), "Taslak");
    },
    budget: { clicks: 4, keys: 60 },
    run: async (page) => {
      const own = asPage(page);
      await row(own, /Örnek Yapı/).click();
      await click(own, /^Gönder/);
      await box(own).getByRole("textbox").fill("Yıl sonu stok indirimi");
      await click(box(own), "Gönder");
      await own.getByText(/gönderildi olarak yazıldı/).waitFor();
    },
  },
  {
    name: "G6 Ziyaretin sonucu ve sonraki arama",
    start: "Bugün",
    budget: { clicks: 5, keys: 60 },
    run: async (page) => {
      const own = asPage(page);
      await menu(own, "Ajanda");
      await row(own, /Ziyaret/)
        .getByRole("button", { name: /: sonucu yaz$/ })
        .click();
      await field(box(own), "Sonuç").fill("Ölçü alındı, teklif bekliyor");
      await box(own).getByText("Sonraki işi de yaz", { exact: true }).click();
      await click(box(own), "Yapıldı");
      await own.getByText(/sonraki iş .* gününe yazıldı/).waitFor();
    },
  },
  {
    name: "G7 Fırsat kaybedildi",
    start: async (page) => {
      await menu(asPage(page), "Fırsatlar");
      await row(asPage(page), /Dolum hattı kompresörü/).click();
      await button(asPage(page), "Teklif hazırla").waitFor();
    },
    budget: { clicks: 4, keys: 60 },
    run: async (page) => {
      const own = asPage(page);
      await choose(own, "Kaybedildi");
      // Faster than a hand: the keys wait for the dialog to have taken the focus.
      await expect(box(own).locator(":focus")).toBeVisible();
      await own.waitForTimeout(100);
      for (const label of ["Kayıp nedeni", "Rakip"]) {
        await field(box(own), label).focus();
        await own.keyboard.press("Enter");
        await own.getByRole("option").nth(1).waitFor();
        await own.keyboard.press("ArrowDown");
        await own.keyboard.press("Enter");
        await expect(field(box(own), label)).not.toContainText(
          /Seçin|Bilinmiyor/
        );
      }
      await click(box(own), "Kaybedildi");
      await own.getByText("Fırsat kaybedildi olarak yazıldı.").waitFor();
    },
  },
  {
    name: "G8 Çeyreğin hedefi ve gerçekleşmesi",
    start: "Bugün",
    budget: { clicks: 3 },
    run: async (page) => {
      const own = asPage(page);
      await own.getByText("Ekibin hedefi").first().waitFor();
      await menu(own, "Personel");
      await tab(own, "Hedefler");
      await own.getByRole("columnheader", { name: "Gerçekleşen" }).waitFor();
    },
  },
];
