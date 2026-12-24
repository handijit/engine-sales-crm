import type { JsonValue } from "@handijitcom/data";

/** A ready text of Ayarlar › Mesaj metinleri, in app-kit's `MessageTextDefinition` shape. */
type MessageText = {
  readonly kind: string;
  readonly label: string;
  readonly setting: string;
  readonly marks: readonly string[];
};

/**
 * The program's ready texts (ORTAK section 13: the program sends nothing, the user presses Send
 * in WhatsApp). Every text also has {müşteri}, {firma} and {telefon}.
 */
const MESSAGE_TEXTS: readonly MessageText[] = Object.freeze([
  {
    kind: "visit",
    label: "Ziyaret teyidi",
    setting: "messaging.text.visit",
    marks: ["yetkili", "tarih", "saat"],
  },
  {
    kind: "quote",
    label: "Teklif bilgisi",
    setting: "messaging.text.quote",
    marks: ["yetkili", "teklif", "geçerlilik"],
  },
  {
    kind: "renewal",
    label: "Yenileme zamanı",
    setting: "messaging.text.renewal",
    marks: ["sözleşme", "tarih"],
  },
]);

/** The general rate, which a sales team sells at unless its program or its company says another. */
const DEFAULT_VAT_RATE = 2000;

/** Every setting's value until the user changes it. */
const SETTING_DEFAULTS: Readonly<Record<string, JsonValue>> = Object.freeze({
  "messaging.text.visit":
    "Merhaba {yetkili}, {tarih} günü saat {saat} için görüşmemizi hatırlatmak isteriz. {firma} {telefon}",
  "messaging.text.quote":
    "Merhaba {yetkili}, {teklif} numaralı teklifimizi hazırladık; {geçerlilik} gününe kadar geçerlidir. {firma} {telefon}",
  "messaging.text.renewal":
    "Merhaba, {sözleşme} {tarih} günü bitiyor. Yenilemeyi görüşmek isteriz. {firma} {telefon}",
  // Kurallar: every one a suggestion the user changes on its list's last tab.
  "leads.firstContactHours": 4,
  "leads.workStart": "09:00",
  "leads.workEnd": "18:00",
  "leads.lastWeekday": 5,
  "quotes.discountLimit": 1500,
  "quotes.validDays": 15,
  "followups.inactiveDays": 90,
});

export type { MessageText };
export { DEFAULT_VAT_RATE, MESSAGE_TEXTS, SETTING_DEFAULTS };
