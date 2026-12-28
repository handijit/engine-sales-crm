// What somebody who hardly knows computers does first, and gets wrong.
import { describe, expect, it } from "vitest";

import { createTeam } from "../support/sales";

const ACTIVITY = "activities.activity";

describe("a business of one, with nobody in Personel", () => {
  it("writes a quote, an opportunity and an activity without a person", () => {
    const team = createTeam();
    const kaya = team.customer("Kaya");
    const quote = team.call<{ id: string }>("quotes.quote.start", {
      account: kaya,
    }).id;
    team.write(quote, [{ unitPrice: 1_000_000 }]);
    team.call("quotes.quote.send", {
      id: quote,
      version: team.get("quotes.quote", quote).version,
      reason: null,
    });
    expect(team.list("sales.opportunity")).toMatchObject([
      { name: "22.12.2026 teklifi", owner: null, state: "open" },
    ]);
    const call = team.save(ACTIVITY, {
      kind: "call",
      subject: "Arama",
      account: kaya,
      due_at: "2026-12-23T10:00",
    });
    expect(call).toMatchObject({ owner: null, status: "planned" });
  });

  it("may take the person off an opportunity", () => {
    const team = createTeam();
    const deal = team.opportunity(team.customer("Kaya"), team.person("Ayşe"));
    expect(
      team.change("sales.opportunity", deal, { owner: null })["owner"]
    ).toBeNull();
  });
});

describe("an activity saved with its result", () => {
  const plan = (more: object = {}) => {
    const team = createTeam();
    const row = team.save(ACTIVITY, {
      kind: "call",
      subject: "Arama",
      account: team.customer("Kaya"),
      due_at: "2026-12-21T10:00",
      ...more,
    });
    return { team, row };
  };

  it("is done, whether new or changed", () => {
    expect(plan({ outcome: "Teklif istiyor" }).row).toMatchObject({
      status: "done",
      done_at: "2026-12-22T11:00",
      is_late: false,
    });
    const { row, team } = plan();
    expect(row).toMatchObject({ status: "planned", is_late: true });
    expect(
      team.change(ACTIVITY, row.id, { outcome: "Teklif istiyor" })["status"]
    ).toBe("done");
  });

  it("stays open once it is opened again, until another result is written", () => {
    const { row, team } = plan({ outcome: "Teklif istiyor" });
    team.call(`${ACTIVITY}.reopen`, { id: row.id });
    expect(
      team.change(ACTIVITY, row.id, { subject: "Yeniden ara" })
    ).toMatchObject({ status: "planned", outcome: "Teklif istiyor" });
    expect(
      team.change(ACTIVITY, row.id, { outcome: "Vazgeçti" })["status"]
    ).toBe("done");
  });

  it("takes the reminder of a missed visit away", () => {
    const { row, team } = plan({ kind: "visit" });
    team.startDay();
    const reminder = () =>
      team.list(ACTIVITY).find(({ kind }) => kind === "task")?.["status"];
    expect(team.get(ACTIVITY, row.id)["status"]).toBe("missed");
    expect(reminder()).toBe("planned");
    team.change(ACTIVITY, row.id, { outcome: "Gidildi" });
    expect(team.get(ACTIVITY, row.id)["status"]).toBe("done");
    expect(reminder()).toBe("cancelled");
  });

  it("counts as the lead's first contact", () => {
    const team = createTeam();
    const lead = team.save("leads.lead", {
      company_name: "Defne",
      phone: "05321112233",
      source: team.named("leads.source", "Web"),
    }).id;
    team.save(ACTIVITY, {
      kind: "call",
      subject: "Arama",
      lead,
      due_at: "2026-12-22T11:00",
      outcome: "Aradım",
    });
    expect(team.get("leads.lead", lead)["status"]).toBe("contacted");
  });
});

it("says why a customer stays before it is asked about", () => {
  const team = createTeam();
  const kaya = team.customer("Kaya");
  const kept = () =>
    team.call<{ reason: string | null }>("party.account.kept", {
      account: kaya,
    }).reason;
  expect(kept()).toBeNull();
  team.opportunity(kaya, team.person("Ayşe"));
  expect(kept()).toBe(
    "Fırsatı, teklifi, aktivitesi ya da sözleşmesi olan müşteri silinmez."
  );
  expect(team.keeps("party.account", kaya)).toBe("BLOCKED");
});
