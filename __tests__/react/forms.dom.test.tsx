// What a form asks and what its choices offer.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";
import { click, openProgram } from "../support/screen";

it("asks a product for no VAT rate: it stands closed, saying what an empty one means", async () => {
  await openProgram("Ürün ve hizmetler");
  fireEvent.click(
    (
      await screen.findAllByRole("button", { name: "Yeni ürün" })
    )[0] as HTMLElement
  );
  const form = within(await screen.findByRole("dialog"));
  const more = form.getByText("Diğer bilgiler").closest("details");
  expect(more?.open).toBe(false);
  const rate = within(more as HTMLElement).getByLabelText(/^KDV/);
  expect((rate as HTMLInputElement).value).toBe("");
  await form.findByText("Boş bırakılırsa %20, Firma ayarından.");
});

it("offers nobody who left as the person responsible, and keeps the name of one who did", async () => {
  const team = createTeam();
  team.person("Can Demir");
  const left = team.person("Mert Kaya");
  team.customer("Arısan Gıda", { owner: team.person("Elif Aksoy") });
  team.customer("Deniz Ticaret", { owner: left });
  team.call("staff.leave", { staff: left, leftOn: "2026-12-22" });
  await openProgram("Müşteriler", { team });
  await screen.findByRole("button", { name: /^Sorumlu Mert Kaya/ });
  await click(/^Sorumlu Elif Aksoy/);
  await screen.findByRole("option", { name: /Can Demir/ });
  expect(screen.queryByRole("option", { name: /Mert Kaya/ })).toBeNull();
});

it("fills a new lead from the customer found while typing, never over what was typed", async () => {
  const team = createTeam();
  team.customer("Arısan Gıda", {
    phone: "05321112233",
    email: "satis@arisan.test",
    owner: team.person("Elif Aksoy"),
  });
  await openProgram("Adaylar", { team });
  fireEvent.click(
    (
      await screen.findAllByRole("button", { name: "Yeni aday" })
    )[0] as HTMLElement
  );
  const form = within(await screen.findByRole("dialog"));
  const box = (name: RegExp) => form.getByLabelText<HTMLInputElement>(name);
  fireEvent.change(box(/^E-posta/), { target: { value: "ali@arisan.test" } });
  fireEvent.focus(box(/^Firma/));
  fireEvent.change(box(/^Firma/), { target: { value: "arı" } });
  fireEvent.click(await screen.findByRole("option", { name: /Arısan Gıda/ }));
  await waitFor(() => {
    expect(box(/^Firma/).value).toBe("Arısan Gıda");
  });
  expect(box(/^Telefon/).value).toBe("0532 111 22 33");
  expect(box(/^E-posta/).value).toBe("ali@arisan.test");
});

it("opens the customer there already is in place of a second one of the name", async () => {
  const team = createTeam();
  team.customer("Arısan Gıda");
  await openProgram("Müşteriler", { team });
  fireEvent.click(
    (
      await screen.findAllByRole("button", { name: "Yeni müşteri" })
    )[0] as HTMLElement
  );
  const form = within(await screen.findByRole("dialog"));
  const name = form.getByLabelText<HTMLInputElement>(/^Ad/);
  fireEvent.focus(name);
  fireEvent.change(name, { target: { value: "arı" } });
  fireEvent.click(await screen.findByRole("option", { name: /Arısan Gıda/ }));
  await screen.findByRole("heading", { name: "Arısan Gıda" });
  expect(team.list("party.account")).toHaveLength(1);
});

/** Picks a record in a searched field. */
const pick = async (label: RegExp, name: RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name }));
};
const quoteOf = (team: ReturnType<typeof createTeam>) =>
  team.list("quotes.quote")[0]?.["opportunity_name"];

it("starts a quote from the customer alone when they have no open opportunity", async () => {
  const team = createTeam();
  team.customer("Arısan Gıda", { owner: team.person("Elif Aksoy") });
  await openProgram("Teklifler", { team });
  fireEvent.click(
    (
      await screen.findAllByRole("button", { name: "Yeni teklif" })
    )[0] as HTMLElement
  );
  await pick(/^Müşteri/, /Arısan Gıda/);
  await waitFor(() => {
    fireEvent.click(screen.getByRole("button", { name: "Teklifi aç" }));
    expect(quoteOf(team)).toBe("22.12.2026 teklifi");
  });
  await screen.findByRole("combobox", { name: /Satır ekle/ });
});

it("asks which job a quote is for when the customer has several, and says one has its quote", async () => {
  const team = createTeam();
  const owner = team.person("Elif Aksoy");
  const account = team.customer("Arısan Gıda", { owner });
  for (const name of ["Dolum hattı", "Kompresör"])
    team.opportunity(account, owner, { name });
  const busy = team.opportunity(account, owner, { name: "Hava hattı" });
  team.save("quotes.quote", { opportunity: busy });
  await openProgram("Teklifler", { team });
  fireEvent.click(
    (
      await screen.findAllByRole("button", { name: "Yeni teklif" })
    )[0] as HTMLElement
  );
  await pick(/^Müşteri/, /Arısan Gıda/);
  await screen.findByText(/“Hava hattı” fırsatının sonuçlanmamış/);
  const form = within(screen.getByRole("dialog"));
  const jobs = form.getAllByRole("radio") as HTMLInputElement[];
  expect(jobs).toHaveLength(3);
  expect(jobs.some(({ checked }) => checked)).toBe(false);
  form.getByRole("button", { name: "Eski teklife git" });
  const submit = form.getByRole("button", { name: "Teklifi aç" });
  fireEvent.click(submit);
  await form.findByText("Teklifin hangi iş için olduğunu seçin.");
  fireEvent.click(form.getByRole("radio", { name: /Kompresör/ }));
  fireEvent.click(submit);
  await waitFor(() => {
    expect(
      team.list("quotes.quote").map((row) => row["opportunity_name"])
    ).toContain("Kompresör");
  });
});

it("turns a lead into a customer and an opportunity on one screen", async () => {
  const team = createTeam();
  const lead = team.save("leads.lead", {
    company_name: "Defne Kozmetik",
    person_name: "Derya Ak",
    phone: "05321112233",
    source: team.named("leads.source", "Web"),
    interest: "Dolum hattı",
    owner: team.person("Elif Aksoy"),
  });
  await openProgram("Adaylar", { team });
  fireEvent.click(await screen.findByRole("tab", { name: /^Tümü/ }));
  await click("Defne Kozmetik");
  await screen.findByRole("heading", { name: "Defne Kozmetik" });
  const convert = screen.queryByRole("button", { name: "Müşteriye dönüştür" });
  if (convert === null) {
    await click("Diğer işlemler");
    fireEvent.click(await screen.findByText("Müşteriye dönüştür"));
  } else fireEvent.click(convert);
  await screen.findByText("Diğer bilgiler");
  expect(screen.queryByRole("button", { name: "İleri" })).toBeNull();
  await click("Dönüştür");
  await waitFor(() => {
    expect(team.get("leads.lead", lead.id)["status"]).toBe("converted");
  });
  expect(team.list("sales.opportunity")).toMatchObject([
    { name: "Dolum hattı", account_name: "Defne Kozmetik" },
  ]);
  expect(team.list("party.contact-person")).toMatchObject([
    { name: "Derya Ak" },
  ]);
});

it("offers Geri al once a draft is deleted with its opportunity, and both come back", async () => {
  const team = createTeam();
  const account = team.customer("Arısan Gıda", {
    owner: team.person("Elif Aksoy"),
  });
  team.call("quotes.quote.start", { account });
  await openProgram("Teklifler", { team });
  await screen.findByText("22.12.2026 teklifi");
  fireEvent.click(
    document.querySelector("[data-ui-record-link]") as HTMLElement
  );
  await screen.findByRole("combobox", { name: /Satır ekle/ });
  await click("Diğer işlemler");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Taslağı sil" }));
  await screen.findByText(/onunla açılan fırsat/);
  const question = within(screen.getByRole("dialog"));
  fireEvent.click(question.getByRole("button", { name: "Taslağı sil" }));
  await waitFor(() => {
    expect(team.list("sales.opportunity")).toHaveLength(0);
  });
  await click("Geri al");
  await waitFor(() => {
    expect(team.list("sales.opportunity")).toHaveLength(1);
    expect(quoteOf(team)).toBe("22.12.2026 teklifi");
  });
  await screen.findByText("22.12.2026 teklifi");
});

it("offers Birleştirmeyi geri al only while a merged customer can come back", async () => {
  const team = createTeam();
  const [keep, gone] = ["Kaya Makina", "Kaya Mak."].map((name) =>
    team.customer(name)
  ) as [string, string];
  team.call("party.duplicates.merge", {
    keep,
    merge: gone,
    version: team.get("party.account", gone).version,
  });
  await openProgram("Müşteriler", { team });
  await screen.findByText("Kaya Makina");
  fireEvent.click(
    document.querySelector("[data-ui-record-link]") as HTMLElement
  );
  await click("Diğer işlemler");
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Birleştirmeyi geri al" })
  );
  await screen.findByText(/^Kaya Mak\. yeniden açılır/);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Birleştirmeyi geri al",
    })
  );
  await waitFor(() => {
    expect(team.list("party.account")).toHaveLength(2);
  });
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  await click("Diğer işlemler");
  await screen.findByRole("menuitem", { name: "Aynı müşteriyi birleştir" });
  await waitFor(() => {
    expect(
      screen.queryByRole("menuitem", { name: "Birleştirmeyi geri al" })
    ).toBeNull();
  });
});
