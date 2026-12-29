// Every screen stays open in its tab, over a bar whose figures are the lists they open.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import { click, openProgram } from "../support/screen";

const strip = (): HTMLElement =>
  screen.getByRole("navigation", { name: "Açık sekmeler" });
const openTab = (name: string | RegExp): void => {
  fireEvent.click(within(strip()).getByRole("button", { name }));
};
const bar = (): HTMLElement =>
  screen.getByRole("contentinfo", { name: "Durum çubuğu" });
/** The screen of the tab on view; the others stay in the document as they were left. */
const pane = (): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>(".hd-app-shell__content")].find(
    ({ style }) => style.display !== "none"
  ) as HTMLElement;

it("opens the list a figure of the bar is of", async () => {
  const team = createTeam();
  team.customer("Arısan Gıda");
  await openProgram("Raporlar", { team });
  for (const [label, page, tab] of [
    ["Açık fırsat", "Fırsatlar", /^Açık/],
    ["Bu ayki satış", "Fırsatlar", /^Bu ay/],
    ["Bugün aranacak", "Ajanda", /aranacak/i],
    ["Geciken görev", "Ajanda", /^Gecikmiş/],
  ] as const) {
    const figure = await within(bar()).findByRole("button", {
      name: new RegExp(`^${label}`),
    });
    fireEvent.click(figure);
    await screen.findByRole("heading", { name: page });
    const chosen = await screen.findByRole("tab", {
      name: tab,
      selected: true,
    });
    if (label !== "Bu ayki satış")
      await waitFor(() => {
        const said = figure.querySelector("strong")?.textContent;
        expect(said).toMatch(/^\d+$/);
        expect(chosen.textContent).toContain(said);
      });
  }
  expect(
    within(strip()).getAllByRole("button", { name: "Ajanda" })
  ).toHaveLength(1);
});

it("keeps what was searched while another tab is looked at", async () => {
  await openProgram("Müşteriler");
  const search = (): HTMLInputElement =>
    within(pane()).getByRole<HTMLInputElement>("searchbox");
  fireEvent.change(search(), { target: { value: "arı" } });
  fireEvent.click(screen.getByRole("link", { name: "Adaylar" }));
  await screen.findByRole("heading", { name: "Adaylar" });
  openTab("Müşteriler");
  await screen.findByRole("heading", { name: "Müşteriler" });
  expect(search().value).toBe("arı");
});

it("closes the window of a new lead, and goes back to the list from one deleted", async () => {
  const team = createTeam();
  await openProgram("Adaylar", { team });
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "Yeni aday" }))[0]!
  );
  const form = within(await screen.findByRole("dialog"));
  fireEvent.change(form.getByLabelText(/^Kişi/), {
    target: { value: "Ali Vural" },
  });
  fireEvent.change(form.getByLabelText(/^Telefon/), {
    target: { value: "05321112233" },
  });
  fireEvent.click(form.getByRole("combobox", { name: /^Nereden geldi/ }));
  fireEvent.click((await screen.findAllByRole("option"))[0]!);
  fireEvent.click(form.getByRole("button", { name: /kaydet|ekle|aç/i }));
  await screen.findByRole("heading", { name: /Ali Vural/ });
  openTab("Adaylar");
  await screen.findByRole("heading", { name: "Adaylar" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(team.list("leads.lead")).toHaveLength(1);
  openTab("Ali Vural");
  await screen.findByRole("heading", { name: /Ali Vural/ });
  await click("Diğer işlemler");
  fireEvent.click(await screen.findByRole("menuitem", { name: /sil$/i }));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: /sil$/i,
    })
  );
  await screen.findByRole("heading", { name: "Adaylar" });
  expect(
    within(strip()).queryByRole("button", { name: /Ali Vural/ })
  ).toBeNull();
});

it("opens a deleted draft again from the notice, whatever screen is on view", async () => {
  const team = createTeam();
  team.quote(
    team.opportunity(team.customer("Arısan Gıda"), team.person("Elif Aksoy")),
    [{ description: "Raf", unitPrice: 100_00 }]
  );
  await openProgram("Teklifler", { team });
  const row = await within(pane()).findAllByText(/Arısan Gıda|Raf/);
  fireEvent.click(row[0]!);
  await click("Diğer işlemler");
  fireEvent.click(await screen.findByRole("menuitem", { name: /sil$/i }));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Taslağı sil",
    })
  );
  await screen.findByText("Taslak silindi.");
  fireEvent.click(screen.getByRole("link", { name: "Raporlar" }));
  await screen.findByRole("heading", { name: "Raporlar" });
  fireEvent.click(await screen.findByRole("button", { name: "Geri al" }));
  await waitFor(() => {
    expect(
      within(pane()).queryByRole("button", { name: "Diğer işlemler" })
    ).not.toBeNull();
  });
  expect(team.list("quotes.quote")).toHaveLength(1);
});
