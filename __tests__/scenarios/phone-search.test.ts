// Whoever is written with a phone is found by it, however it is typed, in every list that names them.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const PHONE = "0532 555 12 34";

it.each([PHONE, "05325551234", "532 555 12 34", "+90 532 555 12 34", "1234"])(
  "finds the customer, the person and the lead of the phone by %s",
  (typed) => {
    const team = createTeam();
    const owner = team.person("Ayşe Demir");
    for (const [name, phone] of [
      ["Kaya Makina", PHONE],
      ["Demir Döküm", "0533 444 56 78"],
    ]) {
      const account = team.customer(String(name), { owner, phone });
      team.save("party.contact-person", {
        account,
        name: `${String(name)} yetkilisi`,
        phone,
      });
      team.save("leads.lead", {
        company_name: `${String(name)} adayı`,
        phone,
        source: team.named("leads.source", "Fuar"),
      });
    }
    const found = (channel: string): readonly unknown[] =>
      team
        .call<{ rows: readonly { name: string }[] }>(`${channel}:list`, {
          search: typed,
          limit: 100,
        })
        .rows.map(({ name }) => name);
    expect(found("party.account")).toEqual(["Kaya Makina"]);
    expect(found("party.contact-person")).toEqual(["Kaya Makina yetkilisi"]);
    expect(found("leads.lead")).toEqual(["Kaya Makina adayı"]);
  }
);
