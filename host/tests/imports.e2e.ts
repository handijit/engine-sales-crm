// Every kind of list the program imports, from the file to its row and back out: "Geri al" is
// pressed while the list is open, and the open list lets the row go without being left.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { qaFolder } from "@handijitcom/qa";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  answerDialogs,
  button,
  dialog,
  menu,
  openLink,
  settings,
  tab,
} from "./drive";
import { launchHost, passFirstStart } from "./launch";
import { choose } from "./screens";

type Kind = {
  /** The kind's name in the first step. */
  readonly name: string;
  readonly header: readonly string[];
  readonly row: readonly string[];
  readonly at: readonly [item: string, list: string];
  readonly seen: string;
};

const KINDS: readonly Kind[] = [
  {
    name: "Müşteriler",
    header: ["Firma adı", "Telefon"],
    row: ["Çınar Ambalaj", "0532 555 10 01"],
    at: ["Müşteriler", "Tümü"],
    seen: "Çınar Ambalaj",
  },
  {
    name: "Yetkililer",
    header: ["Firma", "Ad soyad", "Görev"],
    row: ["Arısan Gıda", "Tülay Erdem", "Satın alma"],
    at: ["Müşteriler", "Yetkililer"],
    seen: "Tülay Erdem",
  },
  {
    name: "Adaylar",
    header: ["Firma", "Telefon", "Nereden geldi"],
    row: ["Poyraz Lojistik", "0532 555 10 02", "Telefon"],
    at: ["Adaylar", "Tümü"],
    seen: "Poyraz Lojistik",
  },
  {
    name: "Fırsatlar",
    header: ["Fırsat adı", "Müşteri", "Karar tarihi", "Sorumlu"],
    row: ["Raf sistemi yenileme", "Arısan Gıda", "15.03.2031", "Elif Aksoy"],
    at: ["Fırsatlar", "Tümü"],
    seen: "Raf sistemi yenileme",
  },
  {
    name: "Ürün ve hizmetler",
    header: ["Ürün adı", "Birim", "Fiyat"],
    row: ["Saha keşif hizmeti", "adet", "2.500"],
    at: ["Ürün ve hizmetler", "Tümü"],
    seen: "Saha keşif hizmeti",
  },
  {
    name: "Ziyaret planları",
    header: ["Müşteri", "Sorumlu", "İlk ziyaret"],
    row: ["Zirve Baskı", "Elif Aksoy", "15.03.2031"],
    at: ["Ajanda", "Ziyaret planları"],
    seen: "Zirve Baskı",
  },
  {
    name: "Sözleşmeler",
    header: ["Müşteri", "Sözleşme", "Başlangıç", "Bitiş"],
    row: ["Arısan Gıda", "Yıllık bakım anlaşması", "01.01.2030", "31.12.2030"],
    at: ["Takip", "Sözleşmeler"],
    seen: "Yıllık bakım anlaşması",
  },
];

const start = async () => {
  const { app, page } = await launchHost();
  page.setDefaultTimeout(10_000);
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  return { app, page };
};

/** The mapping and the preview passed, the rows written. */
const write = async (page: Page): Promise<void> => {
  await expect(page.getByText(/· 1 satır/)).toBeVisible();
  await button(page, "İleri").click();
  await button(page, "İleri").click();
  await expect(page.getByText(/1 yeni kayıt eklenecek/)).toBeVisible();
  await button(page, "İçe aktar").click();
  await button(page, "Geri al").first().waitFor();
};

test("a list of every kind is brought in and leaves the open list when taken back", async () => {
  test.setTimeout(300_000);
  const { app, page } = await start();
  const desk = qaFolder("qa-desk-");
  await settings(page, "İçe ve dışa aktarma");
  await button(page, "İçe aktarmayı başlat").click();
  const kinds = page.getByRole("main").getByRole("radio");
  await kinds.first().waitFor();
  const names = await kinds.evaluateAll((radios) =>
    radios.map(
      (radio) =>
        radio.getAttribute("aria-label") ??
        radio.closest("label")?.textContent ??
        radio.textContent
    )
  );
  // Only what has a screen here, and every one of them is tried below.
  expect(names.map((name) => name?.trim()).sort()).toEqual(
    KINDS.map(({ name }) => name).sort()
  );
  for (const kind of KINDS)
    await test.step(kind.name, async () => {
      const open = join(desk, `${kind.name}.csv`);
      writeFileSync(
        open,
        `\uFEFF${kind.header.join(";")}\r\n${kind.row.join(";")}\r\n`
      );
      await answerDialogs(app, { open, save: open });
      await settings(page, "İçe ve dışa aktarma");
      await button(page, "İçe aktarmayı başlat").click();
      await page.getByRole("radio", { name: kind.name, exact: true }).click();
      await button(page, "Dosya seç").click();
      await write(page);
      await menu(page, kind.at[0]);
      await tab(page, kind.at[1]);
      const seen = page.locator("tbody").getByText(kind.seen);
      await expect(seen.first()).toBeVisible();
      await button(page, "Geri al").first().click();
      await expect(seen).toHaveCount(0);
    });
  await app.close();
});

test("a phone's address book comes in as customers and goes back out", async () => {
  const { app, page } = await start();
  await settings(page, "İçe ve dışa aktarma");
  const chosen = page.waitForEvent("filechooser");
  await button(page, "Rehber dosyası seç").click();
  await button(page, "Dosya seç").click();
  await (
    await chosen
  ).setFiles({
    name: "rehber.vcf",
    mimeType: "text/vcard",
    buffer: Buffer.from(
      "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Tülay Erdem\r\nORG:Çınar Ambalaj\r\nTEL:0532 555 10 01\r\nEND:VCARD\r\n"
    ),
  });
  await write(page);
  await menu(page, "Müşteriler");
  await tab(page, "Tümü");
  const seen = page.locator("tbody").getByText("Çınar Ambalaj");
  await expect(seen.first()).toBeVisible();
  await button(page, "Geri al").first().click();
  await expect(seen).toHaveCount(0);
  await app.close();
});

test("an act taken back from another screen is read again there", async () => {
  const { app, page } = await start();
  await menu(page, "Adaylar");
  await tab(page, "Yeni");
  await openLink(page.locator("tbody tr").filter({ visible: true }).first());
  await choose(page, "Ele");
  await dialog(page).getByRole("textbox").first().fill("Bütçesi yok");
  await button(dialog(page), /^Ele/).click();
  await expect(page.getByText("Aday elendi.")).toBeVisible();
  const name = await page.getByRole("heading", { level: 1 }).innerText();
  await menu(page, "Adaylar");
  await tab(page, "Elenen");
  const out = page.locator("tbody").getByText(name, { exact: true });
  await expect(out).toBeVisible();
  await button(page, "Geri al").first().click();
  await expect(out).toHaveCount(0);
  await app.close();
});
