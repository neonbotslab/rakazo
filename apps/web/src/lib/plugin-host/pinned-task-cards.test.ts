import type { HostPluginTaskCard } from "@rakazo/contracts";
import { expect, it } from "vitest";
import { pickTaskCards } from "./pinned-task-cards";

const task: HostPluginTaskCard = {
  id: "older",
  title: "Prepare the outline",
  status: "awaitingApproval",
  startedAt: 1,
  href: "https://example.test/tasks/older",
};

it("orders by newest start time and keeps ended tasks", () => {
  const latestDone = { ...task, id: "latest", status: "done", startedAt: 3, endedAt: 5 } as const;
  const working = { ...task, id: "working", status: "running", startedAt: 2 } as const;
  expect(pickTaskCards([working, task, latestDone])).toEqual([latestDone, working, task]);
});

it("omits a dismissed card without changing the input", () => {
  const other = { ...task, id: "other" };
  const tasks = [task, other];
  expect(pickTaskCards(tasks, new Set([task.id]))).toEqual([other]);
  expect(tasks).toEqual([task, other]);
});
