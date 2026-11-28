import type { HostPluginTaskCard } from "@rakazo/contracts";
import { expect, it } from "vitest";
import { pickTaskCards } from "./task-cards.js";

const task: HostPluginTaskCard = {
  id: "older",
  title: "Prepare the outline",
  status: "awaitingApproval",
  startedAt: 1,
  href: "https://example.test/tasks/older",
};

it("orders waiting, running and staged cards before finished cards", () => {
  const latestDone = { ...task, id: "latest", status: "done", startedAt: 3, endedAt: 5 } as const;
  const working = { ...task, id: "working", status: "running", startedAt: 2 } as const;
  const staged = { ...task, id: "staged", status: "staged", startedAt: 4 } as const;
  expect(pickTaskCards([working, staged, task, latestDone])).toEqual([
    task,
    working,
    staged,
    latestDone,
  ]);
});

it("omits a dismissed card without changing the input", () => {
  const other = { ...task, id: "other" };
  const tasks = [task, other];
  expect(pickTaskCards(tasks, new Set([task.id]))).toEqual([other]);
  expect(tasks).toEqual([task, other]);
});

it("keeps only the three newest finished cards alongside unfinished cards", () => {
  const tasks: HostPluginTaskCard[] = [
    { ...task, id: "finished-oldest", status: "done", startedAt: 80, endedAt: 90 },
    { ...task, id: "finished-tie-b", status: "failed", startedAt: 60, endedAt: 100 },
    { ...task, id: "finished-latest", status: "done", startedAt: 10, endedAt: 120 },
    { ...task, id: "finished-tie-a", status: "lost", startedAt: 60, endedAt: 100 },
    { ...task, id: "running", status: "running", startedAt: 110 },
    { ...task, id: "starting", status: "starting", startedAt: 70 },
    { ...task, id: "waiting", status: "waiting", startedAt: 30 },
    task,
  ];
  const expected = [
    "waiting",
    "older",
    "running",
    "starting",
    "finished-latest",
    "finished-tie-a",
    "finished-tie-b",
  ];

  expect(pickTaskCards(tasks).map(({ id }) => id)).toEqual(expected);
  expect(pickTaskCards([...tasks].reverse()).map(({ id }) => id)).toEqual(expected);
});

it("leaves a finished slot empty when a newer finished task is dismissed", () => {
  const tasks = [90, 100, 110, 120].map(
    (endedAt): HostPluginTaskCard => ({
      ...task,
      id: String(endedAt),
      status: "done",
      endedAt,
    }),
  );
  expect(pickTaskCards(tasks, new Set(["110"])).map(({ id }) => id)).toEqual(["120", "100"]);
});
