// What a form asks and what its choices offer.
import { fireEvent, screen, within } from "@testing-library/react";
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
