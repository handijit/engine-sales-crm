// Every table says how its cells are edited or why they are not (TASARIM section 6), and what is
// typed in a cell is written as the record's form writes it.
import { undeclaredCells } from "@handijitcom/qa";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import { click, fill, openProgram } from "../support/screen";

const MENU = [
  "Bugün",
  "Ajanda",
  "Adaylar",
  "Müşteriler",
  "Fırsatlar",
  "Teklifler",
  "Takip",
  "Ürün ve hizmetler",
  "Personel",
];
const tabs = (): HTMLElement[] => screen.queryAllByRole("tab");
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 60));
const rowOf = async (text: string): Promise<HTMLElement> =>
  (await screen.findByText(text)).closest("tr") as HTMLElement;
const openTab = async (name: RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole("tab", { name }));
};
/** Picks an option of a choice or a searched cell. */
const pick = async (name: RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole("option", { name }));
};

it("leaves no column of any table unexplained", async () => {
  const team = createTeam();
  team.call("sample.load");
  await openProgram("Bugün", { team });
  const found = new Set<string>();
  const read = async (): Promise<void> => {
    await settle();
    for (const one of undeclaredCells()) found.add(one);
  };
  const readTabs = async (): Promise<void> => {
    await read();
    for (let at = 0; at < tabs().length; at += 1) {
      fireEvent.click(tabs()[at] as HTMLElement);
      await read();
    }
  };
  const opened: string[] = [];
  for (const item of MENU) {
    fireEvent.click(screen.getByRole("link", { name: item }));
    await readTabs();
    const all = tabs().find(({ textContent }) => /^Tümü/u.test(textContent));
    if (all === undefined) continue;
    fireEvent.click(all);
    await settle();
    const [, row] = screen.getAllByRole("row");
    fireEvent.click(row as HTMLElement);
    await settle();
    opened.push(item);
    await readTabs();
    const close = screen.queryByRole("dialog");
    if (close !== null) fireEvent.keyDown(close, { key: "Escape" });
  }
  expect(opened).toHaveLength(MENU.length - 1);
  // A sent quote's lines and versions.
  fireEvent.click(screen.getByRole("link", { name: "Teklifler" }));
  await openTab(/^Gönderildi/);
  await settle();
  const [, sent] = screen.getAllByRole("row");
  fireEvent.click(sent as HTMLElement);
  const lines = await screen.findByRole("table", { name: "Satırlar" });
  expect(
    within(lines)
      .getAllByRole("columnheader")
      .map(({ textContent }) => textContent)
  ).toEqual([
    "Açıklama",
    "Miktar",
    "Birim fiyat",
    "İskonto",
    "Tutar (KDV hariç)",
  ]);
  await readTabs();
  expect([...found]).toEqual([]);
}, 120_000);

it("writes a customer's phone in its cell, checked as the form checks it", async () => {
  const team = createTeam();
  const id = team.customer("Arısan Gıda", { phone: "05321112233" });
  await openProgram("Müşteriler", { team });
  await fill(/^Telefon/, "Telefon", "123");
  await waitFor(() => {
    expect(
      screen
        .getByRole("textbox", { name: "Telefon" })
        .getAttribute("aria-invalid")
    ).toBe("true");
  });
  const field = screen.getByRole("textbox", { name: "Telefon" });
  fireEvent.change(field, { target: { value: "0532 444 55 66" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => {
    expect(team.get("party.account", id)["phone"]).toBe("+905324445566");
  });
  // The name opens the customer.
  await click("Arısan Gıda");
  await screen.findByRole("heading", { name: "Arısan Gıda" });
});

it("writes an open opportunity's amount and stage in the list, not a won one's", async () => {
  const team = createTeam();
  const account = team.customer("Arısan Gıda");
  const owner = team.person("Elif Aksoy");
  const open = team.opportunity(account, owner, { name: "Yeni hat" });
  const won = team.opportunity(account, owner, { name: "Eski hat" });
  team.call("sales.opportunity.win", { id: won });
  await openProgram("Fırsatlar", { team });
  await openTab(/^Tümü/);
  await fill(/^Beklenen tutar 100/, "Beklenen tutar", "250");
  await waitFor(() => {
    expect(team.get("sales.opportunity", open)["amount"]).toBe(25_000);
  });
  const row = await rowOf("Yeni hat");
  const stages = team
    .list("sales.stage")
    .filter(({ state }) => state === "open")
    .map(({ name }) => String(name));
  fireEvent.click(within(row).getByRole("button", { name: /^Aşama/ }));
  expect(
    (await screen.findAllByRole("option")).map(({ textContent }) => textContent)
  ).toEqual(stages);
  await pick(new RegExp(`^${stages[1] as string}`));
  await waitFor(() => {
    expect(team.get("sales.opportunity", open)["stage_name"]).toBe(stages[1]);
  });
  expect(
    within(await rowOf("Eski hat")).queryByRole("button", {
      name: /^(?:Beklenen tutar|Karar tarihi|Sorumlu|Aşama)/,
    })
  ).toBeNull();
});

it("writes a draft's last day in the list and keeps its lines; a sent one's is read", async () => {
  const team = createTeam();
  const account = team.customer("Arısan Gıda");
  const owner = team.person("Elif Aksoy");
  const draft = team.quote(team.opportunity(account, owner), [
    { unitPrice: 1_000_000, discount: 500 },
  ]);
  const sent = team.quote(
    team.opportunity(account, owner, { name: "Eski hat" }),
    [{ unitPrice: 1_000_000 }]
  );
  team.call("quotes.quote.send", { id: sent });
  const before = team.call<{ lines: unknown }>("quotes.quote.open", {
    id: draft,
  });
  await openProgram("Teklifler", { team });
  await openTab(/^Tümü/);
  await screen.findByText("Eski hat");
  const cells = screen.getAllByRole("button", { name: /^Geçerlilik/ });
  expect(
    cells.filter((cell) => cell.closest("tr")?.textContent.includes("Eski hat"))
  ).toEqual([]);
  fireEvent.click(
    within(await rowOf("Yıllık bakım")).getByRole("button", {
      name: /^Geçerlilik/,
    })
  );
  const field = await screen.findByLabelText("Geçerlilik");
  fireEvent.change(field, { target: { value: "2027-03-01" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => {
    expect(team.call("quotes.quote.open", { id: draft })).toMatchObject({
      validUntil: "2027-03-01",
      lines: before.lines,
    });
  });
});

it("takes a discount of the whole quote in the list and on its page", async () => {
  const team = createTeam();
  const draft = team.quote(
    team.opportunity(team.customer("Arısan Gıda"), team.person("Elif Aksoy")),
    [{ unitPrice: 1_000_000 }]
  );
  const given = (): unknown =>
    team.call<{ wholeDiscount: unknown }>("quotes.quote.open", { id: draft })
      .wholeDiscount;
  await openProgram("Teklifler", { team });
  await openTab(/^Tümü/);
  await fill(/^İskonto/, "İskonto", "%10");
  await waitFor(() => {
    expect(given()).toEqual({ rate: 1000 });
  });
  await click("Taslak");
  const field = await screen.findByRole<HTMLInputElement>("textbox", {
    name: "İskonto",
  });
  expect(field.value).toBe("%10");
  const print = async (): Promise<void> => {
    await click("Diğer işlemler");
    fireEvent.click(await screen.findByText("Taslağı yazdır"));
    await settle();
  };
  // What cannot be read is never written as "no discount".
  fireEvent.change(field, { target: { value: "on" } });
  fireEvent.blur(field);
  await print();
  expect(given()).toEqual({ rate: 1000 });
  fireEvent.change(field, { target: { value: "50" } });
  fireEvent.blur(field);
  await print();
  await waitFor(() => {
    expect(given()).toEqual({ amount: 5_000 });
  });
});

it("chooses a quote's VAT under its lines, one rate for those without a card", async () => {
  const team = createTeam();
  const draft = team.quote(
    team.opportunity(team.customer("Arısan Gıda"), team.person("Elif Aksoy")),
    [{ unitPrice: 1_000_000 }, { description: "Yol", unitPrice: 500_000 }]
  );
  await openProgram("Teklifler", { team });
  await click("Taslak");
  await screen.findByText("Teklif bilgileri");
  const heads = screen
    .getAllByRole("columnheader")
    .map(({ textContent }) => textContent);
  expect(heads.slice(0, heads.indexOf("Tutar") + 1)).not.toContain("KDV");
  fireEvent.click(await screen.findByLabelText(/Kartsız|kartı olmayan/i));
  await pick(/%10/);
  await click("Diğer işlemler");
  fireEvent.click(await screen.findByText("Taslağı yazdır"));
  await waitFor(() => {
    expect(
      team
        .call<{ lines: { vatRate: number }[] }>("quotes.quote.open", {
          id: draft,
        })
        .lines.map(({ vatRate }) => vatRate)
    ).toEqual([1000, 1000]);
  });
});

it("says a sent quote's VAT once under its lines, by rate when there are several", async () => {
  const team = createTeam();
  const owner = team.person("Elif Aksoy");
  const account = team.customer("Arısan Gıda");
  const send = (name: string, rates: readonly number[]): void => {
    const id = team.quote(
      team.opportunity(account, owner, { name }),
      rates.map((vatRate) => ({ unitPrice: 1_000_000, vatRate }))
    );
    team.call("quotes.quote.send", { id });
  };
  send("Tek oran", [2000, 2000]);
  send("İki oran", [2000, 1000]);
  await openProgram("Teklifler", { team });
  const termsOf = async (name: string): Promise<(string | null)[]> => {
    fireEvent.click(screen.getByRole("link", { name: "Teklifler" }));
    await openTab(/^Tümü/);
    fireEvent.click(
      within(await rowOf(name)).getAllByRole("button")[0] as HTMLElement
    );
    await screen.findByRole("table", { name: "Satırlar" });
    return screen
      .getAllByRole("term")
      .map(({ textContent }) => textContent)
      .filter((text) => text.startsWith("KDV"));
  };
  expect(await termsOf("Tek oran")).toEqual(["KDV"]);
  expect((await termsOf("İki oran")).sort()).toEqual(["KDV %10", "KDV %20"]);
});
