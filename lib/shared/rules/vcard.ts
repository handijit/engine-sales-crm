/** A line of a card: `item1.TEL;TYPE=CELL:+90…`. */
const LINE = /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):(.*)$/u;

/** The columns a file of cards is read as, in the words the customers' import knows. */
const VCARD_HEADERS = Object.freeze([
  "Ad",
  "Tür",
  "Telefon",
  "E-posta",
  "Adres",
  "İlçe",
  "İl",
  "Not",
]);

/** Quoted-printable text of an old (2.1) card. */
const decodeQuoted = (text: string): string => {
  const bytes: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const hex = /^=([\dA-F]{2})/iu.exec(text.slice(at, at + 3));
    if (hex === null) bytes.push(...new TextEncoder().encode(text[at]));
    else {
      bytes.push(Number.parseInt(hex[1] as string, 16));
      at += 2;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
};

/** The parts of a value between its unescaped semicolons. */
const partsOf = (value: string): readonly string[] =>
  [...value.matchAll(/(?:\\.|[^;\\])*(?:;|$)/gu)].map(([part]) =>
    part
      .replace(/;$/u, "")
      .replace(/\\n/giu, " ")
      .replace(/\\(.)/gu, "$1")
      .trim()
  );

/**
 * A `.vcf` file as the rows of the customers' import, a card a row: the business when the card
 * names one, with the person in its note, else the person.
 */
const vcardRows = (file: string): readonly (readonly string[])[] => {
  // A long line goes on in the next one, which starts with a space (an old card: after a "=").
  const lines = file
    .replace(/\r\n?/gu, "\n")
    .replace(/\n[ \t]/gu, "")
    .replace(/=\n/gu, "")
    .split("\n");
  const rows: string[][] = [];
  let card = new Map<string, readonly string[]>();
  for (const line of lines) {
    const found = LINE.exec(line);
    if (found === null) continue;
    const [, name, options, raw] = found as unknown as [
      string,
      string,
      string,
      string,
    ];
    const key = name.toUpperCase();
    if (key === "BEGIN") card = new Map();
    else if (key === "END") {
      const of = (each: string, at = 0): string => card.get(each)?.[at] ?? "";
      const [last = "", first = ""] = card.get("N") ?? [];
      const person = of("FN") || `${first} ${last}`.trim();
      const business = of("ORG");
      if (business === "" && person === "") continue;
      const isCompany = business !== "";
      rows.push([
        isCompany ? business : person,
        isCompany ? "Firma" : "Kişi",
        of("TEL"),
        of("EMAIL"),
        of("ADR", 2),
        // A Turkish address: the locality is the district, the region the province.
        of("ADR", 3),
        of("ADR", 4),
        isCompany && person !== "" && person !== business
          ? ["Yetkili: ", person, of("TITLE") && `, ${of("TITLE")}`].join("")
          : "",
      ]);
    } else if (!card.has(key) && raw.trim() !== "")
      card.set(
        key,
        partsOf(/QUOTED-PRINTABLE/iu.test(options) ? decodeQuoted(raw) : raw)
      );
  }
  return rows;
};

/** The same as a CSV the import wizard opens. */
const vcardCsv = (file: string): string =>
  [VCARD_HEADERS, ...vcardRows(file)]
    .map((row) =>
      row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(";")
    )
    .join("\r\n");

export { VCARD_HEADERS, vcardCsv, vcardRows };
