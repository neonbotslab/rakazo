import type { HostPluginTaskCard } from "@rakazo/contracts";

export function isFinishedHostPluginTask({ status }: HostPluginTaskCard) {
  return status === "done" || status === "failed" || status === "lost";
}

export function pickTaskCards(
  tasks: readonly HostPluginTaskCard[],
  dismissed?: ReadonlySet<string>,
) {
  const ordered = [...tasks].sort((a, b) => {
    const aFinished = isFinishedHostPluginTask(a);
    const bFinished = isFinishedHostPluginTask(b);
    if (aFinished !== bFinished) return aFinished ? 1 : -1;
    const aTime = aFinished ? (a.endedAt ?? a.startedAt) : a.startedAt;
    const bTime = bFinished ? (b.endedAt ?? b.startedAt) : b.startedAt;
    return bTime - aTime || a.id.localeCompare(b.id);
  });
  const firstFinished = ordered.findIndex(isFinishedHostPluginTask);
  const eligible = firstFinished < 0 ? ordered : ordered.slice(0, firstFinished + 3);
  return eligible.filter(({ id }) => !dismissed?.has(id));
}
