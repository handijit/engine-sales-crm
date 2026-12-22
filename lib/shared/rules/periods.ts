const MONTHS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
] as const;

/** A goal's period as people say it, from its first day: "Aralık 2026", "2026 4. çeyrek", "2026". */
const periodName = (
  period: "month" | "quarter" | "year",
  startsOn: string
): string => {
  const year = startsOn.slice(0, 4);
  const month = Number(startsOn.slice(5, 7));
  if (period === "month") return `${MONTHS[month - 1] as string} ${year}`;
  if (period === "quarter")
    return `${year} ${String(Math.ceil(month / 3))}. çeyrek`;
  return year;
};

export { periodName };
