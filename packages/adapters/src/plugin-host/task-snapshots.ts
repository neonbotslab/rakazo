import { isDeepStrictEqual } from "node:util";
import type { HostPluginId, HostPluginTaskCard } from "@rakazo/contracts";
import { HostPluginTaskCardsSchema } from "@rakazo/contracts";
import { ClientError, isFinishedHostPluginTask, pickTaskCards } from "@rakazo/core";
import type { PrismaClient, ThreadEvents } from "@rakazo/db";
import {
  accountPreferencesChangesScope,
  assertLeaseHeld,
  JsonColumnMismatchError,
  LeaseHeldError,
  loadSpaceContentKeys,
  readJsonColumn,
  reportJsonColumnOnce,
  runAsSystem,
  runAsTenant,
  withLease,
} from "@rakazo/db";
import { bestEffort } from "@rakazo/logging";
import type { HostTaskFeed, TaskFeedBinding, TaskFeedResult } from "./task-feed.js";

type Scope = { spaceId: string; userId: string; botId: string };

export interface HostPluginTaskCards {
  readonly pluginId: HostPluginId;
  read(scope: Scope): Promise<HostPluginTaskCard[]>;
  dismiss(scope: Scope, taskId: string): Promise<void>;
  reconcile(): Promise<void>;
}

const REFRESH_MS = 30_000;

type Snapshot = { id: string; bindingKey: string; cards: unknown; checkedAt: Date };

function savedCards(row: Snapshot | null, binding: TaskFeedBinding) {
  if (!row || row.bindingKey !== binding.key) return;
  try {
    return readJsonColumn(
      HostPluginTaskCardsSchema,
      row.cards,
      {
        table: "host_plugin_task_snapshots",
        column: "cards",
        id: row.id,
      },
      "reject",
    );
  } catch (error) {
    if (!(error instanceof JsonColumnMismatchError)) throw error;
    reportJsonColumnOnce("Skipped malformed plugin task snapshot", error.row);
  }
}

function scopedCards(
  tasks: Extract<TaskFeedResult, { kind: "ready" }>["tasks"],
  requester: string,
) {
  const unique = new Map<string, HostPluginTaskCard>();
  for (const { requestedBy, card } of tasks) {
    if (requestedBy === requester && !unique.has(card.id)) unique.set(card.id, card);
  }
  return [...unique.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function createHostPluginTaskCards({
  prisma,
  events,
  feed,
  now = Date.now,
}: {
  prisma: PrismaClient;
  events: Pick<ThreadEvents, "publishSpaceChange">;
  feed: HostTaskFeed;
  now?: () => number;
}): HostPluginTaskCards {
  const { pluginId } = feed;
  const key = (scope: Scope) => ({ pluginId_spaceId_userId_botId: { pluginId, ...scope } });
  const readRow = (scope: Scope) => prisma.hostPluginTaskSnapshot.findUnique({ where: key(scope) });
  const preferenceKey = (userId: string) => ({ userId_pluginId: { userId, pluginId } });
  const readDismissals = (userId: string) =>
    prisma.userHostPlugin.findUnique({
      where: preferenceKey(userId),
      select: { enabled: true, dismissedTaskIds: true },
    });
  const notify = (userId: string) =>
    events.publishSpaceChange?.(accountPreferencesChangesScope(userId), "pluginCards");
  const allowed = async (
    scope: Scope,
    db: Pick<PrismaClient, "bot" | "userHostPlugin"> = prisma,
  ) => {
    const [bot, preference] = await Promise.all([
      db.bot.findFirst({
        where: {
          id: scope.botId,
          spaceId: scope.spaceId,
          userId: scope.userId,
          archivedAt: null,
          space: { memberships: { some: { userId: scope.userId } } },
        },
        select: { id: true },
      }),
      db.userHostPlugin.findUnique({
        where: preferenceKey(scope.userId),
        select: { enabled: true },
      }),
    ]);
    return Boolean(bot && preference?.enabled);
  };
  let fetching: Promise<TaskFeedResult> | undefined;
  const list = () => {
    fetching ??= feed.list().finally(() => {
      fetching = undefined;
    });
    return fetching;
  };

  async function refresh(
    scope: Scope,
    binding: TaskFeedBinding,
    load: () => Promise<TaskFeedResult>,
  ) {
    const leaseKey = `plugin-tasks:${JSON.stringify([pluginId, scope.spaceId, scope.userId, scope.botId])}`;
    try {
      return await withLease(prisma, leaseKey, { ttlMs: 20_000 }, async (lease) => {
        const previous = await readRow(scope);
        const cards = savedCards(previous, binding);
        if (previous && cards && now() - previous.checkedAt.getTime() < REFRESH_MS) return cards;
        const result = await load();
        const at = now();
        const next =
          result.kind === "ready"
            ? scopedCards(result.tasks, binding.requestedBy)
            : result.kind === "offline"
              ? (cards ?? []).filter(isFinishedHostPluginTask)
              : [];
        const data = { bindingKey: binding.key, cards: next, checkedAt: new Date(at) };
        await loadSpaceContentKeys(prisma, scope.spaceId);
        const committed = await prisma.$transaction(async (tx) => {
          await assertLeaseHeld(tx, lease);
          if (!(await allowed(scope, tx))) return false;
          if (previous)
            await tx.hostPluginTaskSnapshot.update({ where: { id: previous.id }, data });
          else await tx.hostPluginTaskSnapshot.create({ data: { pluginId, ...scope, ...data } });
          return true;
        });
        if (!committed) return [];
        // A read that saw a stale active snapshot while this lease was held omitted those cards.
        const restoredView =
          previous && (!cards || next.some((card) => !isFinishedHostPluginTask(card)));
        if (restoredView || !isDeepStrictEqual(cards ?? [], next)) {
          await notify(scope.userId);
        }
        return next;
      });
    } catch (error) {
      if (!(error instanceof LeaseHeldError)) throw error;
      if (!(await allowed(scope))) return [];
      const row = await readRow(scope);
      const at = now();
      const fresh = row !== null && at - row.checkedAt.getTime() < REFRESH_MS;
      const cards = savedCards(row, binding) ?? [];
      return fresh ? cards : cards.filter(isFinishedHostPluginTask);
    }
  }

  return {
    pluginId,
    read: (scope) =>
      runAsTenant(scope, async () => {
        const binding = feed.bindingFor(scope.botId);
        if (!binding || !(await allowed(scope))) return [];
        const row = await readRow(scope);
        const cards = savedCards(row, binding);
        const at = now();
        const latest =
          row && cards && at - row.checkedAt.getTime() < REFRESH_MS
            ? cards
            : await refresh(scope, binding, list);
        const preference = await readDismissals(scope.userId);
        return preference?.enabled
          ? pickTaskCards(latest, new Set(preference.dismissedTaskIds))
          : [];
      }),
    dismiss: (scope, taskId) =>
      runAsTenant(scope, async () => {
        const missing = () => new ClientError("NOT_FOUND", "Task card not found");
        const binding = feed.bindingFor(scope.botId);
        if (!binding || !(await allowed(scope))) throw missing();
        const preference = await readDismissals(scope.userId);
        if (!preference?.enabled) throw missing();
        if (!preference.dismissedTaskIds.includes(taskId)) {
          const cards = savedCards(await readRow(scope), binding);
          if (!cards?.some((card) => card.id === taskId && isFinishedHostPluginTask(card))) {
            throw missing();
          }
          const updated = await prisma.userHostPlugin.updateMany({
            where: {
              userId: scope.userId,
              pluginId,
              enabled: true,
              NOT: { dismissedTaskIds: { has: taskId } },
            },
            data: { dismissedTaskIds: { push: taskId } },
          });
          if (
            updated.count === 0 &&
            !(await readDismissals(scope.userId))?.dismissedTaskIds.includes(taskId)
          ) {
            throw missing();
          }
        }
        await notify(scope.userId);
      }),
    async reconcile() {
      const due = await runAsSystem("find due plugin task snapshots", () =>
        prisma.hostPluginTaskSnapshot.findMany({
          where: {
            pluginId,
            botId: { in: [...feed.botIds] },
            checkedAt: { lte: new Date(now() - REFRESH_MS) },
            user: { hostPlugins: { some: { pluginId, enabled: true } } },
            bot: { archivedAt: null },
          },
          select: { spaceId: true, userId: true, botId: true },
          orderBy: [{ checkedAt: "asc" }, { id: "asc" }],
          take: feed.botIds.length,
        }),
      );
      let listing: Promise<TaskFeedResult> | undefined;
      for (const scope of due) {
        const binding = feed.bindingFor(scope.botId);
        if (!binding) continue;
        await bestEffort(
          "refresh plugin task snapshot",
          runAsTenant(scope, async () => {
            if (await allowed(scope)) await refresh(scope, binding, () => (listing ??= list()));
            else await prisma.hostPluginTaskSnapshot.deleteMany({ where: { pluginId, ...scope } });
          }),
        );
      }
    },
  };
}
