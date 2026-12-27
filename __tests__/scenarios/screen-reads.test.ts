// A page whose read is refused never opens: the data process answers each read the records' pages and
// drawers wait for, over the sample, again once everything that can end or be cancelled has, and once
// more after what can be taken back is.
import { ALL_RECORDS } from "@handijitcom/engine-sales-crm";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const REASON = "Vazgeçti";

it("answers the reads of every page whatever became of its record", () => {
  const team = createTeam(undefined, { isWatched: false });
  team.call("sample.load");
  const idsOf = (sql: string): readonly string[] =>
    team.read<{ id: string }>(sql).map(({ id }) => id);
  const every = (channel: string): readonly string[] =>
    team.list(channel).map(({ id }) => id);
  /** Why a read is refused; undefined when it is answered. */
  const refused = (channel: string, input: unknown): string | undefined => {
    try {
      team.call(channel, input);
      return undefined;
    } catch (error) {
      return `${channel} ${JSON.stringify(input)}: ${String(error)}`;
    }
  };
  const readAll = (): void => {
    const quotes = idsOf(
      "SELECT id FROM commercialdocument_document WHERE type = 'quote' AND deleted_at IS NULL"
    );
    const reads: readonly (readonly [string, unknown])[] = [
      ...quotes.map((id) => ["quotes.quote.open", { id }] as const),
      ...every("party.account").flatMap((account) => [
        ["party.duplicates.merged", { account }] as const,
        ["quotes.quote.startOf", { account }] as const,
      ]),
      ...idsOf("SELECT id FROM employee_staff").map(
        (staff) => ["staff.openWork", { staff }] as const
      ),
      ...idsOf("SELECT id FROM crm_lead").map(
        (id) => ["leads.lead:get", id] as const
      ),
      ...idsOf("SELECT id FROM crm_activity WHERE deleted_at IS NULL").map(
        (id) => ["activities.activity:get", id] as const
      ),
      ["sales.board", { owner: null }],
      ["dashboard.today", undefined],
      ...ALL_RECORDS.flatMap(({ channel = "" }) =>
        every(channel).map((id) => [`${channel}:get`, id] as const)
      ),
    ];
    expect(quotes.length).toBeGreaterThan(15);
    expect(new Set(reads.map(([channel]) => channel)).size).toBeGreaterThan(20);
    expect(
      reads
        .map(([channel, input]) => refused(channel, input))
        .filter((why) => why !== undefined)
    ).toEqual([]);
  };
  readAll();

  /** Ends every one of them that can be ended. */
  const end = (channel: string, inputs: readonly object[]): void => {
    const why = inputs.map((input) => refused(channel, input));
    expect(why, channel).toContain(undefined);
  };
  /** Every third of them, from the nth on: each gets an end of its own. */
  const third = (ids: readonly string[], nth: number): readonly string[] =>
    ids.filter((_, index) => index % 3 === nth);
  const quotes = every("quotes.quote");
  end(
    "quotes.quote.decide",
    third(quotes, 0).map((id) => ({ id, accepted: false, reason: REASON }))
  );
  end(
    "quotes.quote.decide",
    third(quotes, 1).map((id) => ({ id, accepted: true }))
  );
  end(
    "quotes.quote.newRevision",
    third(quotes, 2).map((id) => ({ id }))
  );
  const deals = every("sales.opportunity");
  const reason = every("sales.lost-reason")[0];
  end(
    "sales.opportunity.lose",
    third(deals, 0).map((id) => ({ id, reason }))
  );
  end(
    "sales.opportunity.win",
    third(deals, 1).map((id) => ({ id }))
  );
  end(
    "sales.opportunity.defer",
    third(deals, 2).map((id) => ({ id, reopenOn: "2027-01-20" }))
  );
  const leads = every("leads.lead");
  end(
    "leads.lead.disqualify",
    leads.slice(0, 5).map((lead) => ({ lead, reason: REASON }))
  );
  const activities = idsOf(
    "SELECT id FROM crm_activity WHERE status = 'planned' AND deleted_at IS NULL"
  );
  end(
    "activities.activity.cancel",
    third(activities, 0).map((id) => ({ id }))
  );
  end(
    "activities.activity.complete",
    third(activities, 1).map((id) => ({ id, outcome: "Oldu" }))
  );
  end(
    "followups.followup.dismiss",
    every("followups.followup").map((id) => ({ id }))
  );
  const [keep, gone] = every("party.account");
  end("party.duplicates.merge", [
    {
      keep,
      merge: gone,
      version: team.get("party.account", gone as string).version,
    },
  ]);
  end(
    "staff.leave",
    every("staff.employee").map((staff) => ({ staff, leftOn: "2026-12-22" }))
  );
  readAll();

  end(
    "staff.return",
    idsOf("SELECT id FROM employee_staff").map((staff) => ({ staff }))
  );
  end(
    "sales.opportunity.reopen",
    deals.map((id) => ({ id }))
  );
  end(
    "leads.lead.reopen",
    leads.map((lead) => ({ lead }))
  );
  end(
    "activities.activity.reopen",
    activities.map((id) => ({ id }))
  );
  const merged = team.call<{ id: string }>("party.duplicates.merged", {
    account: keep,
  });
  end("party.duplicates.unmerge", [{ merge: merged.id }]);
  readAll();
}, 120_000);
