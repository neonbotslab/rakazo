// @vitest-environment jsdom

import type { HostPluginTaskCard } from "@rakazo/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { HostPluginTaskCardView } from "./HostPluginTaskCard";

it("updates elapsed time for a live task and stops when its turn finishes", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ now: 254_000 });
  const container = document.createElement("div");
  const root = createRoot(container);
  const working: HostPluginTaskCard = {
    id: "rollout",
    title: "Check the rollout steps",
    status: "running",
    startedAt: 2_000,
    href: "https://example.test/tasks/rollout",
  };
  try {
    act(() => root.render(<HostPluginTaskCardView task={working} />));
    expect(container.textContent).toContain("4m 12s");
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toContain("4m 13s");

    const finished = { ...working, status: "done", endedAt: 255_000 } satisfies HostPluginTaskCard;
    act(() => root.render(<HostPluginTaskCardView task={finished} />));
    act(() => vi.advanceTimersByTime(2_000));
    expect(container.textContent).toContain("4m 13s");
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
