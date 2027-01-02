// Every screen, tab and dialog of the engine, as the acceptance gates walk them.
import type { QaDefinition, QaPage } from "@handijitcom/qa";
import type { Locator, Page } from "@playwright/test";

import { button, menu, row, settings, tab, openRow, openLink } from "./drive";

/** qa hands its structural page; the program's page is Playwright's. */
export const asPage = (page: QaPage): Page => page as unknown as Page;

export const click = (
  page: Page | Locator,
  name: string | RegExp
): Promise<void> => button(page, name).first().click();

/** An act under the record's "Diğer işlemler". */
export const choose = async (page: Page, name: string): Promise<void> => {
  await click(page, "Diğer işlemler");
  await page.getByRole("menuitem", { name, exact: true }).click();
};

type Opened = {
  readonly name: string;
  readonly open: (page: QaPage) => Promise<void>;
};
const dialog = (name: string, press: string | RegExp = name): Opened => ({
  name,
  open: (page) => click(asPage(page), press),
});
const more = (name: string): Opened => ({
  name,
  open: (page) => choose(asPage(page), name),
});
const at =
  (item: string, listTab?: string, text?: RegExp, own?: string) =>
  async (page: QaPage): Promise<void> => {
    await menu(asPage(page), item);
    if (listTab !== undefined) await tab(asPage(page), listTab);
    if (text !== undefined) await openRow(asPage(page), text);
    if (own !== undefined) await tab(asPage(page), own);
  };

/**
 * An activity still to be done, at any hour and on any day of the week: by the evening today's are
 * late. One called off keeps its row, with other buttons.
 */
const waitingRow = (page: Page): Locator => row(page, /Planlı|Gecikti/);

type Screen = NonNullable<QaDefinition["routes"]>[number];

const REPORTS = [
  "Satış hunisi",
  "Kazanılan ve kaybedilen fırsatlar",
  "Teklif dönüşümü",
  "Aktivite dökümü",
  "Hedef ve gerçekleşme",
  "Atlanan ziyaretler",
  "Yaklaşan yenilemeler",
  "Hareketsiz müşteriler",
  "Adayların geliş yolu ve ilk temas",
  "Fiyat listesi",
];

const SCREENS: Screen[] = [
  { name: "Bugün", open: { menu: "Bugün" }, dialogs: [dialog("Yeni aday")] },
  {
    name: "Ajanda",
    open: at("Ajanda", "Bu hafta"),
    tabs: ["Bugün", "Bu hafta", "Gecikmiş", "Tümü", "Ziyaret planları"],
    dialogs: [dialog("Yeni aktivite"), dialog("Sonucu yaz", /: sonucu yaz$/)],
  },
  {
    name: "Ajanda: takvim",
    open: async (page) => {
      await at("Ajanda", "Bu hafta")(page);
      await asPage(page)
        .getByText("Takvim", { exact: true })
        .filter({ visible: true })
        .first()
        .click();
    },
  },
  {
    name: "Aktivite",
    // "Tümü" starts with what is still ahead, whatever the day; "Bu hafta" may stand as a calendar.
    open: at("Ajanda", "Tümü"),
    dialogs: [
      { name: "Aktivite", open: (page) => openLink(waitingRow(asPage(page))) },
      ...["Değiştir", "Zamanını değiştir", "Sil"].map((name) => ({
        name: `Aktivite: ${name}`,
        open: async (page: QaPage) => {
          await openLink(waitingRow(asPage(page)));
          await click(asPage(page), name);
        },
      })),
    ],
  },
  {
    name: "Ziyaret planları",
    open: at("Ajanda", "Ziyaret planları"),
    dialogs: [dialog("Yeni ziyaret planı")],
  },
  {
    name: "Adaylar",
    open: at("Adaylar", "Tümü"),
    tabs: [
      "Yeni",
      "Geciken",
      "Sorumlusuz",
      "Görüşülen",
      "Uygun",
      "Elenen",
      "Tümü",
      "Geliş yolları",
      "Kurallar",
    ],
    dialogs: [dialog("Yeni aday")],
  },
  {
    name: "Geliş yolları",
    open: at("Adaylar", "Geliş yolları"),
    dialogs: [dialog("Yeni geliş yolu")],
  },
  {
    name: "Aday kuralları",
    open: at("Adaylar", "Kurallar"),
    dialogs: [dialog("Yeni atama kuralı")],
  },
  {
    name: "Aday",
    open: at("Adaylar", "Tümü", /Safir Kaplama/),
    tabs: ["Özet", "Aktiviteler"],
    dialogs: [
      dialog("Görüşmeyi yaz"),
      more("Ele"),
      more("Bilgileri düzenle"),
      more("Sil"),
    ],
  },
  {
    name: "Müşteriye dönüştür",
    open: async (page) => {
      await at("Adaylar", "Tümü", /Tuna Bisiklet/)(page);
      await click(asPage(page), "Müşteriye dönüştür");
    },
  },
  {
    name: "Müşteriler",
    open: at("Müşteriler", "Tümü"),
    tabs: ["Tümü", "Yetkililer", "Etiketler"],
    dialogs: [dialog("Yeni müşteri")],
  },
  {
    name: "Yetkililer",
    open: at("Müşteriler", "Yetkililer"),
    dialogs: [dialog("Yeni yetkili")],
  },
  {
    name: "Etiketler",
    open: at("Müşteriler", "Etiketler"),
    dialogs: [dialog("Yeni etiket")],
  },
  {
    name: "Müşteri",
    open: at("Müşteriler", "Tümü", /Beyaz Tekstil/),
    tabs: [
      "Özet",
      "Yetkililer",
      "Aktiviteler",
      "Fırsatlar",
      "Teklifler",
      "Ekler",
    ],
    dialogs: [
      dialog("Yeni fırsat"),
      dialog("Yeni aktivite"),
      more("Bilgileri düzenle"),
      more("Vergi ve adresi düzenle"),
      more("Aynı müşteriyi birleştir"),
      more("Sil"),
    ],
  },
  {
    name: "Fırsatlar",
    open: at("Fırsatlar", "Açık"),
    tabs: [
      "Açık",
      "Bu ay karar",
      "Ertelenen",
      "Kazanılan",
      "Kaybedilen",
      "Tümü",
      "Aşamalar",
      "Kayıp nedenleri",
      "Rakipler",
    ],
    dialogs: [dialog("Yeni fırsat")],
  },
  {
    name: "Fırsatlar: pano",
    open: async (page) => {
      await at("Fırsatlar", "Açık")(page);
      await asPage(page)
        .getByText("Pano", { exact: true })
        .filter({ visible: true })
        .first()
        .click();
    },
  },
  ...[
    ["Aşamalar", "Yeni aşama"],
    ["Kayıp nedenleri", "Yeni kayıp nedeni"],
    ["Rakipler", "Yeni rakip"],
  ].map(([name = "", add = ""]) => ({
    name,
    open: at("Fırsatlar", name),
    dialogs: [dialog(add)],
  })),
  {
    name: "Fırsat",
    open: at("Fırsatlar", "Tümü", /Kalıphane bakım anlaşması/),
    tabs: ["Özet", "Aktiviteler", "Teklifler", "Ekler"],
    dialogs: [
      dialog("Aşamayı değiştir"),
      more("Fırsatı düzenle"),
      // Won, it is neither deferred nor lost: another one is.
      {
        name: "Teklifsiz kazanıldı",
        open: async (page) => {
          await at("Fırsatlar", "Tümü", /Filtre değişimi/)(page);
          await more("Teklifsiz kazanıldı").open(page);
        },
      },
      more("Ertele"),
      more("Kaybedildi"),
      more("Sil"),
    ],
  },
  {
    name: "Teklifler",
    open: at("Teklifler", "Tümü"),
    tabs: [
      "Taslak",
      "Gönderildi",
      "Kabul",
      "Ret",
      "Süresi doldu",
      "Tümü",
      "Kurallar",
    ],
    dialogs: [dialog("Yeni teklif")],
  },
  {
    name: "Taslak teklif",
    open: at("Teklifler", "Taslak", /Örnek Yapı/),
    dialogs: [dialog("İskonto gerekçesi", /^Gönder/), more("Taslağı sil")],
  },
  {
    name: "Gönderilmiş teklif",
    open: at("Teklifler", "Gönderildi", /Kardelen Un/),
    tabs: ["Teklif", "Sürümler"],
    dialogs: [
      dialog("Mesaj", "WhatsApp'ı aç"),
      more("Önceki sürümle farkı"),
      // An answer ends the wait: another quote has the yes, this one its no after all else.
      {
        name: "Kabul edildi",
        open: async (page) => {
          await at("Teklifler", "Gönderildi", /Lale İplik/)(page);
          await click(asPage(page), "Kabul edildi");
        },
      },
      more("Reddedildi"),
    ],
  },
  {
    name: "Kabul edilen teklif",
    open: at("Teklifler", "Kabul", /Beyaz Tekstil/),
  },
  {
    name: "Takip",
    open: at("Takip", "Tümü"),
    tabs: [
      "Yenileme",
      "Sipariş ritmi",
      "Hareketsiz",
      "Tümü",
      "Sözleşmeler",
      "Kurallar",
    ],
    dialogs: [
      dialog("Arandı", /: Arandı$/),
      dialog("Mesaj", /: WhatsApp'ı aç$/),
      dialog("Vazgeç", /: Vazgeç$/),
    ],
  },
  {
    name: "Sözleşmeler",
    open: at("Takip", "Sözleşmeler"),
    dialogs: [
      dialog("Yeni sözleşme"),
      dialog("Sözleşmeyi yenile", /: yenile$/),
    ],
  },
  {
    name: "Ürün ve hizmetler",
    open: at("Ürün ve hizmetler", "Tümü"),
    tabs: ["Ürünler", "Hizmetler", "Tümü", "Ürün grupları"],
    dialogs: [dialog("Yeni ürün", /^Yeni /)],
  },
  {
    name: "Ürün grupları",
    open: at("Ürün ve hizmetler", "Ürün grupları"),
    dialogs: [dialog("Yeni ürün grubu")],
  },
  {
    name: "Ürün",
    open: at("Ürün ve hizmetler", "Tümü", /Kurutucu/),
    dialogs: [dialog("Düzenle"), more("Sil")],
  },
  {
    name: "Personel",
    open: at("Personel", "Tümü"),
    tabs: ["Çalışanlar", "Ayrılanlar", "Tümü", "Hedefler"],
    dialogs: [dialog("Yeni personel")],
  },
  {
    name: "Hedefler",
    open: at("Personel", "Hedefler"),
    dialogs: [dialog("Yeni hedef")],
  },
  {
    name: "Personel sayfası",
    open: at("Personel", "Tümü", /Elif Aksoy/),
    dialogs: [dialog("Bilgileri düzenle"), more("İşten ayrıldı"), more("Sil")],
  },
  { name: "Raporlar", open: { menu: "Raporlar" } },
  ...REPORTS.map((name) => ({
    name: `Rapor: ${name}`,
    open: async (page: QaPage) => {
      await menu(asPage(page), "Raporlar");
      await click(asPage(page), new RegExp(`^${name}`));
    },
  })),
  ...[
    ["Firma"],
    ["Belge seçenekleri"],
    ["Görünüm"],
    ["Mesaj metinleri"],
    ["Belge serileri", "Yeni belge serisi"],
    ["İçe ve dışa aktarma"],
    ["Yedekleme"],
    ["Örnek veri"],
    ["Lisans"],
  ].map(([name = "", add]) => ({
    name: `Ayarlar: ${name}`,
    open: (page: QaPage) => settings(asPage(page), name),
    ...(add === undefined ? {} : { dialogs: [dialog(add)] }),
  })),
  {
    name: "Rehberden aktar",
    open: async (page) => {
      await settings(asPage(page), "İçe ve dışa aktarma");
      await click(asPage(page), "Rehber dosyası seç");
    },
  },
];

/** Every screen; the read-only turn opens no dialog, its ways in are greyed. */
export const screens = ({
  hasDialogs,
}: {
  readonly hasDialogs: boolean;
}): Screen[] =>
  hasDialogs
    ? [...SCREENS]
    : SCREENS.filter(
        ({ name }) =>
          name !== "Müşteriye dönüştür" && name !== "Rehberden aktar"
      ).map((screen) => ({ ...screen, dialogs: [] }));
