// The screens as somebody who hardly knows computers uses them.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import { click, openProgram } from "../support/screen";

/** Opens the first record of the page's list. */
const openFirst = async (name: string): Promise<void> => {
  await screen.findAllByText(name);
  fireEvent.click(
    document.querySelector("[data-ui-record-link]") as HTMLElement
  );
  await screen.findByRole("heading", { name });
};
const newQuote = async (): Promise<void> => {
  fireEvent.click(
    (
      await screen.findAllByRole("button", { name: "Yeni teklif" })
    )[0] as HTMLElement
  );
};
const pick = async (label: RegExp, name: RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name }));
};

it("starts the first quote of an empty program, its customer written in the same form", async () => {
  const team = await openProgram("Teklifler");
  await newQuote();
  await click("Yeni müşteri");
  const card = within(
    await screen.findByRole("dialog", { name: "Yeni müşteri" })
  );
  fireEvent.change(card.getByLabelText(/^Ad/), {
    target: { value: "Arısan Gıda" },
  });
  fireEvent.click(card.getByRole("button", { name: "Kaydet" }));
  await waitFor(() => {
    expect(screen.queryByRole("dialog", { name: "Yeni müşteri" })).toBeNull();
  });
  await screen.findByRole("button", { name: "Yeni personel" });
  await click("Teklifi aç");
  await screen.findByRole("combobox", { name: /Satır ekle/ });
  expect(team.list("quotes.quote")).toMatchObject([
    { opportunity_name: "22.12.2026 teklifi", state: "draft" },
  ]);
});

it("writes a quote from the customer's own page", async () => {
  const team = createTeam();
  team.customer("Arısan Gıda");
  await openProgram("Müşteriler", { team });
  await openFirst("Arısan Gıda");
  fireEvent.click(await screen.findByRole("tab", { name: /^Teklifler/ }));
  await screen.findByText("Henüz teklif yok.");
  await newQuote();
  await click("Teklifi aç");
  await screen.findByRole("combobox", { name: /Satır ekle/ });
  expect(team.list("quotes.quote")).toHaveLength(1);
});

it("gives a new activity to the only one who works here", async () => {
  const team = createTeam();
  const ayse = team.person("Ayşe Kaya");
  team.customer("Arısan Gıda");
  await openProgram("Müşteriler", { team });
  await openFirst("Arısan Gıda");
  await click("Yeni aktivite");
  const form = within(await screen.findByRole("dialog"));
  await form.findByDisplayValue("Ayşe Kaya");
  fireEvent.change(form.getByLabelText(/^Konu/), {
    target: { value: "Arama" },
  });
  fireEvent.click(form.getByRole("button", { name: "Kaydet" }));
  await waitFor(() => {
    expect(team.list("activities.activity")).toMatchObject([{ owner: ayse }]);
  });
});

it("says a customer cannot go before asking, and asks about one who can", async () => {
  const team = createTeam();
  const kaya = team.customer("Kaya Makina");
  const remove = async (): Promise<void> => {
    await click("Diğer işlemler");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sil" }));
  };
  await openProgram("Müşteriler", { team });
  await openFirst("Kaya Makina");
  await remove();
  const question = within(await screen.findByRole("dialog"));
  fireEvent.click(question.getByRole("button", { name: "Vazgeç" }));
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  team.opportunity(kaya, team.person("Ayşe"));
  await remove();
  await screen.findByText(/^Fırsatı, teklifi, aktivitesi/);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("warns that a lead's number is a customer's, and offers them when it is converted", async () => {
  const team = createTeam();
  const kaya = team.customer("Kaya Makina", { phone: "05321112233" });
  const lead = team.save("leads.lead", {
    person_name: "Derya Ak",
    phone: "05321112233",
    source: team.named("leads.source", "Web"),
  }).id;
  await openProgram("Adaylar", { team });
  await openFirst("Derya Ak");
  await screen.findByText(/^Bu telefon kayıtlı bir müşterinizde var/);
  const convert = screen.queryByRole("button", { name: "Müşteriye dönüştür" });
  if (convert === null) {
    await click("Diğer işlemler");
    fireEvent.click(await screen.findByText("Müşteriye dönüştür"));
  } else fireEvent.click(convert);
  const same = await screen.findByRole<HTMLInputElement>("radio", {
    name: /Kaya Makina/,
  });
  expect(same.checked).toBe(true);
  await click("Dönüştür");
  await waitFor(() => {
    expect(team.get("leads.lead", lead)["status"]).toBe("converted");
  });
  expect(team.list("party.account")).toHaveLength(1);
  expect(team.list("sales.opportunity")).toMatchObject([
    { account: kaya, name: "22.12.2026 görüşmesi", owner: null },
  ]);
});

it("says a product is in the quote already, opens the paper of a sent one and shows how it is corrected", async () => {
  const team = createTeam();
  team.save("catalog.product", {
    name: "Bakım",
    code: "B1",
    sale_price: 1_000_000,
  });
  team.call("quotes.quote.start", { account: team.customer("Kaya") });
  await openProgram("Teklifler", { team });
  await screen.findAllByText("22.12.2026 teklifi");
  fireEvent.click(
    document.querySelector("[data-ui-record-link]") as HTMLElement
  );
  await pick(/Satır ekle/, /^Bakım/);
  expect(screen.queryByText(/bu teklifte vardı/)).toBeNull();
  await pick(/Satır ekle/, /^Bakım/);
  await screen.findByText(
    "Bakım bu teklifte vardı; ayrı bir satır olarak eklendi."
  );
  await click("Gönder");
  await screen.findByText(/kesinleşti; PDF'ini kaydedip/);
  await screen.findByRole("dialog");
  expect(team.list("quotes.quote")[0]?.["state"]).toBe("sent");
  await waitFor(() => {
    expect(
      screen.queryAllByRole("button", {
        name: "Düzelt (yeni sürüm)",
        hidden: true,
      })
    ).not.toHaveLength(0);
  });
});

it("takes who sends a quote with no line to where one is added", async () => {
  const team = createTeam();
  team.call("quotes.quote.start", { account: team.customer("Kaya") });
  await openProgram("Teklifler", { team });
  await screen.findAllByText("22.12.2026 teklifi");
  fireEvent.click(
    document.querySelector("[data-ui-record-link]") as HTMLElement
  );
  await screen.findByTestId("quote-draft");
  await click("Gönder");
  const missing = await screen.findByRole("button", {
    name: /Belgeye en az bir satır girin/,
  });
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
  fireEvent.click(missing);
  await screen.findByRole("option", { name: /Boş satır ekle/ });
});

it("does not link an opportunity's quotes to the page they stand on", async () => {
  const team = createTeam();
  const deal = team.opportunity(team.customer("Kaya"), team.person("Ayşe"));
  team.quote(deal, [{ quantity: 10_000, unitPrice: 10_000 }]);
  await openProgram("Fırsatlar", { team });
  const row = (await screen.findByText("Kaya")).closest("tr") as HTMLElement;
  fireEvent.click(row.querySelector("[data-ui-record-link]") as HTMLElement);
  const page = await screen.findByTestId("opportunity");
  fireEvent.click(within(page).getByRole("tab", { name: /^Teklifler/ }));
  const quotes = await within(page).findByRole("table", { name: "Teklifler" });
  expect(
    within(quotes).queryByRole("columnheader", { name: /^Fırsat/ })
  ).toBeNull();
  expect(
    within(quotes).getByRole("columnheader", { name: /^Tarih/ })
  ).toBeTruthy();
});

it.each([
  ["Fırsatlar", "opportunity"],
  ["Teklifler", "quote-draft"],
])(
  "opens the row's own record in %s from the customer it begins with",
  async (page, record) => {
    const team = createTeam();
    const deal = team.opportunity(team.customer("Kaya"), team.person("Ayşe"));
    team.quote(deal, [{ quantity: 10_000, unitPrice: 10_000 }]);
    await openProgram(page, { team });
    const row = (await screen.findByText("Kaya")).closest("tr") as HTMLElement;
    fireEvent.click(row.querySelector("[data-ui-record-link]") as HTMLElement);
    await screen.findByTestId(record);
  }
);
