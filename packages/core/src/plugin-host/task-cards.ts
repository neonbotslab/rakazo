import type { HostPluginTaskCard } from "@rakazo/contracts";

const taskPriority = {
  waiting: 0,
  awaitingApproval: 0,
  running: 1,
  starting: 2,
  staged: 2,
  done: 3,
  failed: 3,
  lost: 3,
} satisfies Record<HostPluginTaskCard["status"], number>;

export function isFinishedHostPluginTask({ status }: HostPluginTaskCard) {
  return taskPriority[status] === taskPriority.done;
}

export function pickTaskCards(
  tasks: readonly HostPluginTaskCard[],
  dismissed?: ReadonlySet<string>,
) {
  const ordered = [...tasks].sort((a, b) => {
    const priority = taskPriority[a.status] - taskPriority[b.status];
    if (priority) return priority;
    const aTime = isFinishedHostPluginTask(a) ? (a.endedAt ?? a.startedAt) : a.startedAt;
    const bTime = isFinishedHostPluginTask(b) ? (b.endedAt ?? b.startedAt) : b.startedAt;
    return bTime - aTime || a.id.localeCompare(b.id);
  });
  const firstFinished = ordered.findIndex(isFinishedHostPluginTask);
  const eligible = firstFinished < 0 ? ordered : ordered.slice(0, firstFinished + 3);
  return eligible.filter(({ id }) => !dismissed?.has(id));
}
