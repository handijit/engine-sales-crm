// An opportunity's last contact follows what was done: an activity that was not done after all gives
// it its earlier day again.
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const OPPORTUNITY = "sales.opportunity";

const world = () => {
  const team = createTeam("2026-09-18T08:00:00Z");
  const owner = team.person("Ayşe");
  const account = team.customer("Kaya");
  const id = team.opportunity(account, owner, {});
  /** An activity on the opportunity, done today. */
  const done = (subject: string): string => {
    const activity = team.save("activities.activity", {
      kind: "call",
      subject,
      account,
      owner,
      due_at: "2026-09-18T11:00",
      opportunity: id,
    }).id;
    team.call("activities.activity.complete", {
      id: activity,
      outcome: "Olumlu",
    });
    return activity;
  };
  const reopen = (activity: string): void => {
    team.call("activities.activity.reopen", { id: activity });
  };
  const last = (): unknown => team.get(OPPORTUNITY, id)["last_activity"];
  /** Three calls, five days apart. */
  const calls = (): [string, string, string] => {
    const first = done("İlk");
    team.pass(5);
    const second = done("İkinci");
    team.pass(5);
    return [first, second, done("Üçüncü")];
  };
  return { team, done, reopen, last, calls };
};

it("goes back to the contact left when one is opened again, and keeps a later one", () => {
  const { reopen, last, calls } = world();
  const [first, second, third] = calls();
  expect(last()).toBe("2026-09-28");
  reopen(second);
  expect(last()).toBe("2026-09-28");
  reopen(third);
  expect(last()).toBe("2026-09-18");
  reopen(first);
  expect(last()).toBeNull();
});

it("takes the day and the activity back together with Geri al", () => {
  const { team, done, last } = world();
  done("İlk");
  team.pass(5);
  done("İkinci");
  const { step } = team.call<{ step: number }>("core.undo.peek");
  team.call("core.undo", { step });
  expect(last()).toBe("2026-09-18");
});

it("knows the contacts of a file 1.1.1 wrote, and leaves its days as they are", () => {
  const { team, done, reopen, last, calls } = world();
  const [, , third] = calls();
  // Another one in the same minute.
  const fourth = done("Dördüncü");
  const { raw } = team.engine.db;
  const { user_version: version } = raw
    .prepare("PRAGMA user_version")
    .get() as { user_version: number };
  raw.exec(`ALTER TABLE opportunity_opportunity DROP COLUMN contact_log;
    UPDATE opportunity_schema SET version = 1;
    UPDATE crm_schema SET version = 3;
    PRAGMA user_version = ${String(version - 2)}`);
  team.restart();
  expect(last()).toBe("2026-09-28");
  reopen(third);
  expect(last()).toBe("2026-09-28");
  reopen(fourth);
  expect(last()).toBe("2026-09-23");
});
