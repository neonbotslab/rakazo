import type { HostPluginTaskCard } from "@rakazo/contracts";

export function pickTaskCards(
  tasks: readonly HostPluginTaskCard[],
  dismissed?: ReadonlySet<string>,
): HostPluginTaskCard[] {
  return tasks
    .filter((task) => !dismissed?.has(task.id))
    .sort((a, b) => b.startedAt - a.startedAt || a.id.localeCompare(b.id));
}
