// A way out of a drawer closes it first: its list stays in its tab, and is not come back to with
// the drawer over it.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { RELATED_TYPES } from "../../lib/shared/lists";
import { createTeam } from "../support/sales";
import { openProgram } from "../support/screen";

it("does not leave an activity's drawer over the agenda", async () => {
  const team = createTeam();
  const owner = team.person("Ayşe Kaya");
  const account = team.customer("Arısan Gıda");
  const opportunity = team.opportunity(account, owner);
  const quote = team.quote(opportunity, [{ unitPrice: 1_000_000 }]);
  const lead = team.save("leads.lead", {
    company_name: "Vural Ltd",
    phone: "05321112233",
    source: team.list("leads.source")[0]?.id,
  }).id;
  for (const about of [
    { subject: "Müşteriyi ara", account, opportunity },
    { subject: "Teklifi sor", account, opportunity },
    { subject: "Adayı ara", lead },
  ])
    team.save("activities.activity", {
      kind: "call",
      owner,
      due_at: "2027-01-10T10:00",
      ...about,
    });
  team.call("quotes.quote.send", {
    id: quote,
    version: team.get("quotes.quote", quote).version,
  });
  // Only a sent quote's own reminder is about the quote.
  team.engine.data.db
    .prepare(
      "UPDATE crm_activity SET related_type = ?, related_id = ? WHERE subject = 'Teklifi sor'"
    )
    .run(RELATED_TYPES.quote, quote);
  await openProgram("Ajanda", { team });
  const open = async (subject: string): Promise<HTMLElement[]> => {
    fireEvent.click(screen.getByRole("link", { name: "Ajanda" }));
    await screen.findByRole("heading", { name: "Ajanda" });
    expect(screen.queryByTestId("activity-drawer")).toBeNull();
    fireEvent.click(await screen.findByRole("tab", { name: /^Tümü/ }));
    fireEvent.click(await screen.findByText(subject));
    const drawer = await screen.findByTestId("activity-drawer");
    await within(drawer).findByText("Sorumlu");
    return [...drawer.querySelectorAll<HTMLElement>("[data-ui-record-link]")];
  };
  for (const [subject, count] of [
    ["Müşteriyi ara", 2],
    ["Teklifi sor", 2],
    ["Adayı ara", 1],
  ] as const)
    for (let at = 0; at < count; at += 1) {
      const links = await open(subject);
      expect(links).toHaveLength(count);
      fireEvent.click(links[at] as HTMLElement);
      await waitFor(() =>
        expect(screen.queryByRole("heading", { name: "Ajanda" })).toBeNull()
      );
    }
  fireEvent.click(screen.getByRole("link", { name: "Ajanda" }));
  await screen.findByRole("heading", { name: "Ajanda" });
  expect(screen.queryByTestId("activity-drawer")).toBeNull();
}, 60_000);
