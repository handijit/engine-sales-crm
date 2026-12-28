// Ayarlar › Belge seçenekleri: what the company switches on its papers, and what it never reaches.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

type Answer = {
  readonly choices: Readonly<Record<string, unknown>>;
  readonly offered: readonly string[];
};
const PHONE = "+902241112233";
const PRINTED_PHONE = /0\s?\(?224\)?/u;

const createPapers = () => {
  const team = createTeam();
  const company = team.call<{ version: number }>("core.company.get");
  team.call("core.company.save", {
    version: company.version,
    name: "Demir Ticaret",
    phone: PHONE,
  });
  const ayse = team.person("Ayşe Demir");
  const deal = (name: string): string =>
    team.opportunity(team.customer(name, { owner: ayse }), ayse, { name });
  return {
    ...team,
    deal,
    offer: (name: string): string =>
      team.quote(deal(name), [{ description: "Bakım", unitPrice: 100_000 }]),
    choose: (choices: object): Answer =>
      team.call<Answer>("core.document.choices.save", choices),
    print: (output: string, record: string): string =>
      team.call<{ html: string }>("outputs.render", { output, record }).html,
  };
};
// The VAT was once a choice: one kept from then takes nothing off a paper.
const ALL_OFF = { phone: false, signs: false, vat: false, note: "Teşekkürler" };

it("offers what its papers have, and no photo", () => {
  const { offered } = createPapers().call<Answer>("core.document.choices");
  expect(offered).toEqual(["logo", "phone", "signs", "note"]);
});

it("prints a draft as the company chose, and asks for no signature without its box", () => {
  const team = createPapers();
  const id = team.offer("Kaya");
  const before = team.print("quote", id);
  expect(before).toMatch(PRINTED_PHONE);
  expect(before).toContain("imzalayıp bize iletiniz");
  expect(before).not.toMatch(/class="[^"]*hd-without/u);
  team.choose(ALL_OFF);
  const after = team.print("quote", id);
  expect(after).not.toMatch(PRINTED_PHONE);
  expect(after).not.toContain("imzalayıp");
  expect(after).toContain("yazılı olarak bildiriniz");
  expect(after).toContain("Teşekkürler");
  expect(after).toMatch(/class="[^"]*hd-without-signs/u);
  for (const html of [before, after])
    expect(html.match(/<tr><td>KDV %20<\/td>/gu)).toHaveLength(1);
});

it("leaves a quote sent and an order summary written before the choice as they were", () => {
  const team = createPapers();
  const sent = team.offer("Kaya");
  const won = team.offer("Demir");
  for (const id of [sent, won]) team.call("quotes.quote.send", { id });
  team.call("quotes.quote.decide", { id: won, accepted: true });
  // Neither was printed yet.
  team.choose(ALL_OFF);
  for (const html of [
    team.print("quote", sent),
    team.print("order-summary", won),
  ]) {
    expect(html).toMatch(PRINTED_PHONE);
    expect(html).not.toContain("Teşekkürler");
  }
  const later = team.offer("Çelik");
  team.call("quotes.quote.send", { id: later });
  expect(team.print("quote", later)).toContain("Teşekkürler");
});

it("takes a choice back with Geri al, and refuses a note that is too long", () => {
  const team = createPapers();
  expect(team.choose({ signs: false }).choices).toMatchObject({
    signs: false,
  });
  const { step } = team.call<{ step: number }>("core.undo.peek");
  expect(team.call("core.undo", { step })).toEqual({
    label: "Belge seçenekleri değişti",
  });
  expect(team.call<Answer>("core.document.choices").choices).toMatchObject({
    signs: true,
  });
  expect(
    team.refusal("core.document.choices.save", { note: "a".repeat(401) })
  ).not.toBe("");
});

it("keeps a quote as it is sent, one never kept only when it is handed out", () => {
  const team = createPapers();
  const { raw } = team.engine.db;
  const id = team.offer("Kaya");
  const items = [{ output: "quote", record: id }];
  const keptCount = () =>
    raw.prepare("SELECT count(*) AS n FROM doctemplate_print").get()?.["n"];
  // A draft is never kept, printed or not.
  team.call("outputs.keep", { items });
  team.print("quote", id);
  expect(keptCount()).toBe(0);
  team.call("quotes.quote.send", { id });
  expect(keptCount()).toBe(1);
  // As 1.0.2 and before left a sent quote nobody printed.
  raw.exec("DELETE FROM doctemplate_print");
  team.choose({ note: "Birinci not" });
  expect(team.print("quote", id)).toContain("Birinci not");
  team.call("outputs.merge", { items });
  expect(keptCount()).toBe(0);
  team.choose({ note: "İkinci not" });
  expect(team.print("quote", id)).toContain("İkinci not");
  team.call("outputs.keep", { items });
  team.choose({ note: "Üçüncü not" });
  expect(team.print("quote", id)).toContain("İkinci not");
  expect(keptCount()).toBe(1);
});
