// What the page itself keeps: the company's clock, and a step that says it is at work.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, onTestFinished, vi } from "vitest";

import { nowLocal } from "../../lib/react/kit";
import { createTeam } from "../support/sales";
import { openProgram } from "../support/screen";

it("reads the company's clock on a computer set to another zone", () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-22T22:30Z") });
  onTestFinished(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  // The computer really is there: its own day is another.
  expect(new Date().getDate()).toBe(22);
  expect(nowLocal()).toBe("2026-12-23T01:30");
});

it("shows a record's step at work until its answer, and takes no second press", async () => {
  const team = createTeam();
  const left = team.person("Mert Kaya");
  team.call("staff.leave", { staff: left, leftOn: "2026-12-22" });
  const answer = vi.spyOn(team, "answer");
  const returns = (): number =>
    answer.mock.calls.filter(([channel]) => channel === "staff.return").length;
  await openProgram("Personel", { team });
  fireEvent.click(await screen.findByRole("tab", { name: /^Ayrılan/ }));
  fireEvent.click(await screen.findByText("Mert Kaya"));
  const step = await screen.findByRole("button", { name: "Geri döndü" });
  fireEvent.click(step);
  expect(step.getAttribute("aria-busy")).toBe("true");
  fireEvent.click(step);
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Geri döndü" })).toBeNull();
  });
  expect(returns()).toBe(1);
});

it("prints a week once, and says so while it is laid out", async () => {
  const team = createTeam();
  const answer = vi.spyOn(team, "answer");
  await openProgram("Ajanda", { team });
  const print = await screen.findByRole("button", { name: "Haftayı yazdır" });
  fireEvent.click(print);
  expect(print.getAttribute("aria-busy")).toBe("true");
  fireEvent.click(print);
  await screen.findByRole("dialog");
  expect(print.getAttribute("aria-busy")).not.toBe("true");
  expect(
    answer.mock.calls.filter(([channel]) => channel === "outputs.render")
  ).toHaveLength(1);
});
