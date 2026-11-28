import type { Bot, HostPluginTaskCard } from "@rakazo/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hostPluginsQuery } from "../query/host-plugins";
import { spaceQueries, useSave } from "../query/query";

const noCards: readonly HostPluginTaskCard[] = [];

export function useHostPluginChatCards(
  meId: string | undefined,
  bot: Pick<Bot, "id" | "spaceId"> | undefined,
) {
  const userId = meId ?? null;
  const canRead = Boolean(userId && bot?.id && bot.spaceId);
  const preferences = useQuery({ ...hostPluginsQuery(userId), enabled: canRead });
  const enabled =
    canRead &&
    !preferences.isError &&
    preferences.data?.some((plugin) => plugin.chatCards && plugin.enabled) === true;
  const options = spaceQueries(userId, bot?.spaceId ?? null).hostPlugins.chatCards.queryOptions({
    input: { botId: bot?.id ?? "" },
  });
  const cards = useQuery({
    ...options,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: "always",
  });
  const client = useQueryClient();
  const dismiss = useSave({
    async save(input: { botId: string; taskId: string }, rpc) {
      await rpc.hostPlugins.dismissChatCard(input);
      await client.cancelQueries({ queryKey: options.queryKey });
      client.setQueryData(options.queryKey, (current) =>
        current?.filter(({ id }) => id !== input.taskId),
      );
    },
    stale: [options.queryKey],
  });
  return {
    tasks:
      enabled && cards.isFetchedAfterMount && !cards.isError ? (cards.data ?? noCards) : noCards,
    dismissal: {
      run(taskId: string) {
        if (bot) dismiss.run({ botId: bot.id, taskId });
      },
      pending: dismiss.pending,
      error: dismiss.error,
      taskId: dismiss.input?.taskId,
    },
  };
}
