import type { TemplateDefinition } from "@handijitcom/doc-template";

import { OUTPUT_NAMES } from "../outputs";
import type { OutputCode } from "../outputs";

const template = (
  code: OutputCode,
  source: string,
  more: Partial<TemplateDefinition> = {}
): TemplateDefinition => ({
  key: `crm.${code}`,
  name: OUTPUT_NAMES[code],
  kind: "report",
  paper: "A4",
  source: `{{> letterhead}}\n${source}\n{{> footer}}`,
  ...more,
});

const box = (label: string, value: string, look = ""): string =>
  `<div class="hd-field${look}"><div class="hd-field__label">${label}</div><div class="hd-field__value">${value}</div></div>`;
/** A box that is left out when nothing is written for it. */
const filled = (label: string, field: string, format = "", look = ""): string =>
  `{{#if ${field}}}${box(label, `{{${field}${format}}}`, look)}{{/if}}`;
const section = (title: string): string =>
  `<div class="hd-section">${title}</div>`;
const orNone = (field: string, format = ""): string =>
  `{{${field}${format} | default:"–"}}`;

const CUSTOMER = `${box("MÜŞTERİ", "{{customer.name}}", " hd-field--2")}
${filled("YETKİLİ", "customer.person", "", " hd-field--2")}
${filled("TELEFON", "customer.phone", " | phone")}
${filled("VERGİ NO", "customer.taxNumber")}
${filled("ADRES", "customer.address", "", " hd-field--2")}
${box("KONU", "{{document.subject}}", " hd-field--4")}`;

const LINES = `<table class="hd-table">
<thead><tr><th>#</th><th>Açıklama</th><th class="num">Miktar</th><th class="num">Birim fiyat</th>{{#if totals.discount}}<th class="num">İskonto</th>{{/if}}<th class="num">Tutar (KDV hariç)</th></tr></thead>
<tbody>
{{#each lines as line}}
<tr><td>{{line.position}}</td><td>{{line.description}}</td><td class="num">{{line.quantity | scaled:4}} {{line.unit}}</td><td class="num">{{line.unitPrice | price}}</td>{{#if totals.discount}}<td class="num">{{#if line.discount}}{{line.discount | pct}}<br>{{line.discountAmount | money}}{{else}}–{{/if}}</td>{{/if}}<td class="num">{{line.amount | money}}</td></tr>
{{/each}}
</tbody>
</table>
<table class="hd-totals">
{{#if totals.beforeDiscount}}<tr><td>Ara toplam</td><td class="num">{{totals.lines | money}}</td></tr>
{{#if totals.discount}}<tr><td>{{totals.discountName}}</td><td class="num">{{totals.discount | money}}</td></tr>{{/if}}
{{#if totals.whole}}<tr><td>{{totals.wholeName}}</td><td class="num">{{totals.whole | money}}</td></tr>{{/if}}{{/if}}
<tr><td>Toplam (KDV hariç)</td><td class="num">{{totals.subtotal | money}}</td></tr>
{{#each totals.taxes as tax}}<tr><td>{{tax.label}}</td><td class="num">{{tax.amount | money}}</td></tr>
{{/each}}<tr><td>Genel toplam</td><td class="num">{{totals.grand | money}}</td></tr>
</table>`;

const TERMS = `{{#if document.deliveryTerms}}<li>Teslim: {{document.deliveryTerms}}</li>{{/if}}
{{#if document.paymentTerms}}<li>Ödeme: {{document.paymentTerms}}</li>{{/if}}`;

/** Teklif: until its day the offer binds the business (TBK art. 3), so the paper says the day. */
const QUOTE_PRINT = template(
  "quote",
  `<div class="hd-boxes">
${box("NO", "{{document.number}}", " hd-field--key")}
${box("SÜRÜM", "{{document.revision}}")}
${box("TARİH", "{{document.date | day}}")}
${box("GEÇERLİLİK", "{{document.validUntil | day}}")}
${CUSTOMER}
</div>
${section("KALEMLER")}
${LINES}
${section("KOŞULLAR")}
<ul>
<li>Bu teklif {{document.validUntil | day}} gününe kadar geçerlidir; bu tarihe kadar fiyat ve koşullar değiştirilmez.</li>
<li>Birim fiyatlara ve satır tutarlarına KDV dahil değildir.</li>
${TERMS}
<li>Teklifte yazmayan iş ve ürün bedele dahil değildir.</li>
{{#if documentChoices.signs}}<li>Teklifi kabul ediyorsanız imzalayıp bize iletiniz.</li>{{else}}<li>Teklifi kabul ediyorsanız bize yazılı olarak bildiriniz.</li>{{/if}}
</ul>
{{#if document.note}}<p class="hd-text">{{document.note}}</p>{{/if}}
<div class="hd-signs">
<div><span class="hd-sign__title">TEKLİFİ VEREN</span>{{owner}}</div>
<div><span class="hd-sign__title">KABUL EDEN (AD, UNVAN, İMZA)</span></div>
<div><span class="hd-sign__title">TARİH</span></div>
</div>
{{> payment}}`,
  { kind: "offer" }
);

/** Sipariş özeti: what the customer accepted; the program writes no invoice. */
const ORDER_SUMMARY = template(
  "order-summary",
  `<div class="hd-boxes">
${box("SİPARİŞ NO", "{{order.number}}", " hd-field--key")}
${box("SİPARİŞ TARİHİ", "{{order.date | day}}")}
${box("TEKLİF NO", "{{document.number}}", " hd-field--2")}
${CUSTOMER}
</div>
${section("KABUL EDİLEN KALEMLER")}
${LINES}
<ul>
${TERMS}
<li>Bu belge fatura değildir.</li>
</ul>
{{#if document.note}}<p class="hd-text">{{document.note}}</p>{{/if}}
{{> payment}}`,
  { kind: "offer" }
);

const BLANK = "{{row.blank}}";
/** An amount stands on the right, under its heading. */
const sideOf = (cell: string): string =>
  cell.includes("| money") ? ' class="num"' : "";
/** What is written by hand has the room for it. */
const roomOf = (cell: string): string =>
  cell === BLANK ? ' style="width: 24%"' : "";
const table = (
  list: string,
  columns: readonly (readonly [title: string, cell: string])[],
  empty: string
): string => `{{#if ${list}}}<table class="hd-table">
<thead><tr>${columns.map(([title, cell]) => `<th${sideOf(cell)}${roomOf(cell)}>${title}</th>`).join("")}</tr></thead>
<tbody>
{{#each ${list} as row}}
<tr>${columns.map(([, cell]) => `<td${sideOf(cell)}>${cell}</td>`).join("")}</tr>
{{/each}}
</tbody>
</table>{{else}}<p class="hd-note">${empty}</p>{{/if}}`;

/** Müşteri özeti: the customer on one paper, before a visit. */
const ACCOUNT_CARD = template(
  "account-card",
  `<div class="hd-boxes">
${box("MÜŞTERİ", "{{customer.name}}", " hd-field--key hd-field--2")}
${filled("SORUMLU", "customer.owner", "", " hd-field--2")}
${filled("TELEFON", "customer.phone", " | phone")}
${filled("E-POSTA", "customer.email", "", " hd-field--2")}
${filled("VERGİ NO", "customer.taxNumber")}
${filled("ADRES", "customer.address", "", " hd-field--4")}
</div>
${section("YETKİLİLER")}
${table(
  "people",
  [
    ["Ad soyad", "{{row.name}}"],
    ["Görev", orNone("row.title")],
    ["Rol", orNone("row.role")],
    ["Telefon", orNone("row.phone", " | phone")],
    ["E-posta", orNone("row.email")],
  ],
  "Kayıtlı yetkili yok."
)}
${section("AÇIK FIRSATLAR")}
${table(
  "opportunities",
  [
    ["Fırsat", "{{row.name}}"],
    ["Aşama", "{{row.stage}}"],
    ["Karar tarihi", orNone("row.decisionDate", " | day")],
    ["Tutar", orNone("row.amount", " | money")],
  ],
  "Açık fırsat yok."
)}
${section("SON AKTİVİTELER")}
${table(
  "activities",
  [
    ["Gün", "{{row.day | day}}"],
    ["Tür", "{{row.kind}}"],
    ["Konu", "{{row.subject}}"],
    ["Sonuç", orNone("row.outcome")],
    ["Sorumlu", orNone("row.owner")],
  ],
  "Yapılmış aktivite yok."
)}`
);

/** The columns of the agenda, with a place to write. */
const AGENDA_COLUMNS = [
  ["Gün", "{{row.day | day}}"],
  ["Saat", "{{row.time}}"],
  ["Tür", "{{row.kind}}"],
  ["Konu", "{{row.subject}}"],
  ["Müşteri", orNone("row.account")],
  ["Telefon", orNone("row.phone", " | phone")],
  ["Sorumlu", orNone("row.owner")],
  ["Not", BLANK],
] as const;

/** Ajanda: what is left from the days before, then a day's or a week's work and whom to call. */
const AGENDA_PRINT = template(
  "agenda",
  `{{#if late}}${section("GECİKEN")}
${table("late", AGENDA_COLUMNS, "")}
{{/if}}${section("{{days}}")}
${table("rows", AGENDA_COLUMNS, "Bu günlerde planlı iş yok.")}`,
  { paper: "A4-landscape" }
);

export { ACCOUNT_CARD, AGENDA_PRINT, ORDER_SUMMARY, QUOTE_PRINT };
