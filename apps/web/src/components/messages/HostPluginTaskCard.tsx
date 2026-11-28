import { useLingui } from "@lingui/react/macro";
import { useNow } from "@rakazo/chat-ui/hooks";
import { useExternalLinkOpener } from "@rakazo/chat-ui/web";
import type { HostPluginTaskCard } from "@rakazo/contracts";
import { formatCompactDuration, isFinishedHostPluginTask } from "@rakazo/core";
import { cn } from "@rakazo/ui-web";
import { Card, CardContent, CardTitle } from "@rakazo/ui-web/components/ui/card";
import { Progress } from "@rakazo/ui-web/components/ui/progress";
import { ArrowUpRight } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { memo } from "react";

const statusDot: Record<HostPluginTaskCard["status"], string> = {
  starting: "bg-muted-foreground",
  staged: "bg-muted-foreground",
  running: "bg-success",
  waiting: "bg-warning",
  awaitingApproval: "bg-warning",
  done: "bg-success",
  failed: "bg-destructive",
  lost: "bg-destructive",
};

export const HostPluginTaskCardView = memo(function HostPluginTaskCardView({
  task,
  children,
  className,
}: {
  task: HostPluginTaskCard;
  children?: ReactNode;
  className?: string;
}) {
  const { t } = useLingui();
  const finished = isFinishedHostPluginTask(task);
  const now = useNow(finished ? null : 1000);
  const end = finished ? task.endedAt : now;
  const elapsed =
    end === undefined ? null : formatCompactDuration(Math.max(0, end - task.startedAt));
  const needsApproval = task.status === "awaitingApproval";
  const labels = {
    starting: t`Starting`,
    staged: t`Staged`,
    running: t`Running`,
    waiting: t`Waiting`,
    awaitingApproval: t`Awaiting approval`,
    done: t`Done`,
    failed: t`Failed`,
    lost: t`Stopped responding`,
  };
  const { open, dialog } = useExternalLinkOpener({
    title: t`Leave Rakazo?`,
    description: t`This task opens in a new tab.`,
    open: t`Open task`,
  });
  const openTask = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    event.preventDefault();
    open(task.href);
  };
  return (
    <>
      <Card
        size="sm"
        className={cn(
          "max-h-[min(7.5rem,25dvh)] w-full flex-row items-center gap-0 overflow-y-auto py-0",
          needsApproval && "ring-warning/40",
          className,
        )}
      >
        <a
          href={task.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={openTask}
          onAuxClick={openTask}
          className="group/task block min-w-0 flex-1 rounded-xl py-2 no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <CardContent className="flex flex-col gap-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <CardTitle
                className="truncate group-hover/task:underline"
                dir="auto"
                title={task.title}
              >
                {task.title}
              </CardTitle>
              <ArrowUpRight
                aria-hidden="true"
                size={13}
                className="shrink-0 text-muted-foreground"
              />
            </div>
            <div className="flex min-w-0 items-center gap-2 text-body-sm text-muted-foreground">
              <span className="flex shrink-0 items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`size-1.5 shrink-0 rounded-full ${statusDot[task.status]}`}
                />
                {labels[task.status]}
              </span>
              {elapsed === null ? null : (
                <span className="shrink-0" dir="auto">
                  {elapsed}
                </span>
              )}
              {task.box ? (
                <span className="truncate" dir="auto">
                  {task.box}
                </span>
              ) : null}
              {task.model ? (
                <span className="truncate" dir="auto">
                  {task.model}
                </span>
              ) : null}
            </div>
            {task.status === "running" ? (
              <Progress
                aria-label={t`Task progress`}
                value={task.progress === undefined ? null : task.progress * 100}
                className={`[&_[data-slot=progress-track]]:bg-border ${task.progress === undefined ? "motion-safe:animate-pulse" : ""}`}
              />
            ) : null}
          </CardContent>
        </a>
        {children}
      </Card>
      {dialog}
    </>
  );
});
