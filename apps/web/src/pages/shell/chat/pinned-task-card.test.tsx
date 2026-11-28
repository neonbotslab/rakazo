// @vitest-environment jsdom

import type { HostPluginTaskCard } from "@rakazo/contracts";
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PinnedTaskCard } from "./pinned-task-card";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const older: HostPluginTaskCard = {
  id: "earlier",
  title: "Check the references",
  status: "awaitingApproval",
  startedAt: 1_000,
  href: "https://example.test/tasks/earlier",
};
const newest: HostPluginTaskCard = {
  id: "newest",
  title: "Review the draft",
  status: "running",
  startedAt: 2_000,
  href: "https://example.test/tasks/newest",
};

function render(...tasks: HostPluginTaskCard[]) {
  act(() => root.render(<PinnedTaskCard tasks={tasks} />));
}

function row(task: HostPluginTaskCard): HTMLButtonElement {
  const button = Array.from(
    container.querySelectorAll<HTMLButtonElement>("button[aria-expanded]"),
  ).find((control) => control.textContent?.includes(task.title));
  if (!button) throw new Error(`Missing task row for ${task.title}`);
  return button;
}

function click(button: HTMLElement) {
  act(() => button.click());
}

it("renders nothing when the chat has no task cards", () => {
  render();
  expect(container.childElementCount).toBe(0);
});

it("shows a working task as a collapsed row", () => {
  render(newest);
  expect(row(newest).getAttribute("aria-expanded")).toBe("false");
  expect(row(newest).textContent).toContain("Working");
  expect(container.textContent).not.toContain("Open task");
});

it("updates elapsed time locally without a new task snapshot", () => {
  vi.useFakeTimers({ now: 254_000 });
  render(newest);
  expect(row(newest).textContent).toContain("4m 12s");
  act(() => vi.advanceTimersByTime(1_000));
  expect(row(newest).textContent).toContain("4m 13s");
});

it("shows the newest task and reveals the older task as an expandable row", () => {
  render(older, newest);
  expect(row(newest).textContent).toContain("+1");
  expect(container.textContent).not.toContain(older.title);

  click(row(newest));
  const olderRow = row(older);
  expect(olderRow.getAttribute("aria-expanded")).toBe("false");
  click(olderRow);
  expect(olderRow.getAttribute("aria-expanded")).toBe("true");
  expect(container.textContent).toContain("Needs your approval to continue.");
});

it.each([
  ["waiting", "Waiting for you"],
  ["awaitingApproval", "Needs your approval"],
] as const)("shows the %s status and a separate Open task action", (status, label) => {
  render({ ...newest, status });
  expect(row(newest).textContent).toContain(label);
  const action = [...container.querySelectorAll("a,button")].find(
    (element) => element.textContent?.trim() === "Open task",
  );
  expect(action).toBeDefined();
  expect(row(newest).contains(action ?? null)).toBe(false);
});

it("shows provider-neutral details for a lost task", () => {
  const lost = { ...newest, status: "lost" } satisfies HostPluginTaskCard;
  render(lost);
  click(row(lost));
  expect(container.querySelector('[aria-label="Task details"] p')?.textContent).toBe(
    "Lost track of this task.",
  );
});

it("retains an ended task until dismissal and keeps it dismissed when cards refresh", () => {
  render(newest);
  const done = { ...newest, status: "done", endedAt: 72_000 } satisfies HostPluginTaskCard;
  render(done);
  expect(row(done).textContent).toContain("Done");
  click(row(done));
  expect(container.textContent).toContain("Finished in 1m 10s.");
  const dismiss = container.querySelector<HTMLButtonElement>('button[aria-label="Dismiss task"]');
  if (!dismiss) throw new Error("Missing dismiss action");
  click(dismiss);
  render({ ...done });
  expect(container.textContent).not.toContain(done.title);
});

it("toggles details by click and collapses with Escape without moving focus off the row", () => {
  render(newest);
  const disclosure = row(newest);
  act(() => disclosure.focus());
  click(disclosure);
  expect(disclosure.getAttribute("aria-expanded")).toBe("true");
  click(disclosure);
  expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  click(disclosure);
  act(() =>
    disclosure.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(disclosure);
});
