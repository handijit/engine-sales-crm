import {
  labelOf,
  ACTIVITY_KINDS,
  lineOfProduct,
  periodName,
  vcardCsv,
  vcardRows,
  visitRule,
  weightedTotal,
  workingDeadline,
} from "@handijitcom/engine-sales-crm";
import { describe, expect, it } from "vitest";

const HOURS = { start: "09:00", end: "18:00", lastWeekday: 5 };
const at = (moment: string): number => Date.parse(moment);
const deadline = (from: string, minutes: number, hours = HOURS): string =>
  new Date(
    workingDeadline(at(from), from.slice(0, 10), minutes, hours)
  ).toISOString();

describe("working hours", () => {
  it("count neither nights nor days off nor public holidays", () => {
    // Friday 16:00 in Istanbul, four hours: two are left for Monday.
    expect(deadline("2026-12-18T13:00:00Z", 240)).toBe(
      "2026-12-21T08:00:00.000Z"
    );
    // The first of January is a Friday off.
    expect(deadline("2026-12-31T14:00:00Z", 120)).toBe(
      "2027-01-04T07:00:00.000Z"
    );
    // Asked before the doors open.
    expect(deadline("2026-12-21T03:00:00Z", 60)).toBe(
      "2026-12-21T07:00:00.000Z"
    );
  });

  it("that never open fall back on the clock", () => {
    expect(
      deadline("2026-12-21T08:00:00Z", 60, { ...HOURS, end: "09:00" })
    ).toBe("2026-12-21T09:00:00.000Z");
  });
});

it("the forecast is the sum of what each amount is worth", () => {
  expect(
    weightedTotal([
      { amount: 4_000_000, probability: 2500 },
      { amount: 1, probability: 5000 },
    ])
  ).toBe(1_000_001);
});

it("a period is said as people say it", () => {
  expect(periodName("month", "2026-12-01")).toBe("Aralık 2026");
  expect(periodName("quarter", "2026-10-01")).toBe("2026 4. çeyrek");
  expect(periodName("year", "2026-01-01")).toBe("2026");
});

it("a visit plan is a rule from its first day on", () => {
  expect(visitRule("biweekly", "2026-12-22")).toMatchObject({
    interval: 2,
    weekdays: [2],
  });
  expect(visitRule("weekly", "2026-12-22")).toMatchObject({ interval: 1 });
  expect(visitRule("monthly", "2026-12-22")).toMatchObject({
    interval: 1,
    monthDays: [22],
  });
  expect(visitRule("quarterly", "2026-12-22")).toMatchObject({ interval: 3 });
});

it("a unit without a code of its own is a piece, its name in the line", () => {
  expect(lineOfProduct({ name: "Kablo", unit: "koli" })).toEqual({
    description: "Kablo (koli)",
    unitCode: "C62",
  });
  expect(lineOfProduct({ name: "Servis", unit: "saat" })).toEqual({
    description: "Servis",
    unitCode: "HUR",
  });
  expect(labelOf(ACTIVITY_KINDS, "yok")).toBe("yok");
});

describe("a phone's cards", () => {
  const card = (...lines: string[]): string =>
    ["BEGIN:VCARD", ...lines, "END:VCARD", ""].join("\r\n");

  it("are customers: the business with its person, else the person", () => {
    const file =
      card(
        "VERSION:3.0",
        "N:Kaya;Can;;;",
        "FN:Can Kaya",
        "ORG:Kaya Makina\\, Ltd.;Satış",
        "TITLE:Müdür",
        "item1.TEL;TYPE=CELL:+90 532 123 45 67",
        "TEL;TYPE=HOME:+90 224 000 00 00",
        "EMAIL:can@example.com",
        "ADR;TYPE=WORK:;;Organize Sanayi\\n3. Cadde;Nilüfer;Bursa;16140;Tür",
        " kiye"
      ) +
      card("N:Demir;Ayşe;;;", "TEL:05551234567", "NOTE:") +
      card("ORG:Demir A.Ş.", "FN:Demir A.Ş.") +
      card("ORG:Yalnız Ltd.") +
      card("FN:Ünvansız", "ORG:Tek") +
      card("N:Tek") +
      card("TEL:1");
    expect(vcardRows(file)).toEqual([
      [
        "Kaya Makina, Ltd.",
        "Firma",
        "+90 532 123 45 67",
        "can@example.com",
        "Organize Sanayi 3. Cadde",
        "Nilüfer",
        "Bursa",
        "Yetkili: Can Kaya, Müdür",
      ],
      ["Ayşe Demir", "Kişi", "05551234567", "", "", "", "", ""],
      ["Demir A.Ş.", "Firma", "", "", "", "", "", ""],
      ["Yalnız Ltd.", "Firma", "", "", "", "", "", ""],
      ["Tek", "Firma", "", "", "", "", "", "Yetkili: Ünvansız"],
      ["Tek", "Kişi", "", "", "", "", "", ""],
    ]);
  });

  it("of an old phone are read in their own spelling", () => {
    const file = card(
      "VERSION:2.1",
      "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=C5=9Eahin;=C3=96zg=",
      "=C3=BCr;;;",
      "a line that is none"
    );
    expect(vcardRows(file)[0]?.[0]).toBe("Özgür Şahin");
    expect(vcardCsv(card('ORG:Kaya "Usta"'))).toBe(
      '"Ad";"Tür";"Telefon";"E-posta";"Adres";"İlçe";"İl";"Not"\r\n' +
        '"Kaya ""Usta""";"Firma";"";"";"";"";"";""'
    );
  });
});
