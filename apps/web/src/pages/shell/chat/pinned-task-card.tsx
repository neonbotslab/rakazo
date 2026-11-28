import { useLingui } from "@lingui/react/macro";
import { useNow } from "@rakazo/chat-ui/hooks";
import { useExternalLinkOpener } from "@rakazo/chat-ui/web";
import type { HostPluginTaskCard } from "@rakazo/contracts";
import { cn } from "@rakazo/ui-web";
import { Progress } from "@rakazo/ui-web/components/ui/progress";
import { ArrowUpRight, ChevronDown, X } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { COMPOSER_CONTENT_PADDING } from "../../../lib/chat/transcript-layout";
import { hasOpenDialog } from "../../../lib/platform/has-open-dialog";
import { pickTaskCards } from "../../../lib/plugin-host/pinned-task-cards";
import { useEventListener } from "../../../lib/use-event-listener";
import { isComposingKey } from "../shell-shortcuts";

const statusColors: Record<HostPluginTaskCard["status"], string> = {
  starting: "text-muted-foreground",
  running: "text-primary",
  waiting: "text-warning",
  awaitingApproval: "text-warning",
  done: "text-success",
  failed: "text-destructive",
  lost: "text-destructive",
};

const rowControl =
  "min-h-8 cursor-pointer outline-none hover:bg-accent active:bg-accent/70 focus-visible:relative focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:min-h-12 motion-safe:transition-colors disabled:cursor-default disabled:opacity-50";

function isEnded(task: HostPluginTaskCard) {
  return task.status === "done" || task.status === "failed" || task.status === "lost";
}

function OpenTaskLink({
  href,
  onOpen,
  quick,
}: {
  href: string;
  onOpen: (href: string) => void;
  quick?: boolean;
}) {
  const { t } = useLingui();
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    event.preventDefault();
    onOpen(href);
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={open}
      onAuxClick={open}
      className={cn(
        rowControl,
        "inline-flex shrink-0 items-center gap-1 rounded-lg px-2 text-body-sm whitespace-nowrap text-primary hover:underline",
        quick ? "me-1" : "-ms-2",
      )}
    >
      {t`Open task`}
      {quick ? null : <ArrowUpRight aria-hidden="true" className="size-3.5" />}
    </a>
  );
}

function TaskEntry({
  task,
  now,
  count = 0,
  list,
  onOpen,
  onDismiss,
}: {
  task: HostPluginTaskCard;
  now: number;
  count?: number;
  list?: ReactNode;
  onOpen: (href: string) => void;
  onDismiss?: () => void;
}) {
  const { t, i18n } = useLingui();
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const moreTasks = count - 1;
  const color = statusColors[task.status];
  const ended = isEnded(task);
  const elapsedAt = ended ? task.endedAt : now;
  const totalSeconds =
    elapsedAt === undefined ? null : Math.max(0, Math.floor((elapsedAt - task.startedAt) / 1000));
  const minutes = totalSeconds === null ? null : Math.floor(totalSeconds / 60);
  const seconds = totalSeconds === null ? null : String(totalSeconds % 60).padStart(2, "0");
  const duration = minutes === null || seconds === null ? null : t`${minutes}m ${seconds}s`;
  const label = {
    starting: t`Starting`,
    running: t`Working`,
    waiting: t`Waiting for you`,
    awaitingApproval: t`Needs your approval`,
    done: t`Done`,
    failed: t`Failed`,
    lost: t`Stopped responding`,
  }[task.status];
  const description = {
    starting: t`Starting.`,
    running: duration === null ? label : t`Working for ${duration}.`,
    waiting: label,
    awaitingApproval: t`Needs your approval to continue.`,
    done: duration === null ? label : t`Finished in ${duration}.`,
    failed: duration === null ? label : t`Stopped with an error after ${duration}.`,
    lost: t`Warden lost track of this task.`,
  }[task.status];
  const pinned = onDismiss !== undefined;
  const progress = pinned && (task.status === "starting" || task.status === "running");
  const quickOpen = task.status === "waiting" || task.status === "awaitingApproval";

  function closeOnEscape(event: KeyboardEvent) {
    if (
      !expanded ||
      event.key !== "Escape" ||
      event.defaultPrevented ||
      isComposingKey(event) ||
      hasOpenDialog(document, true)
    ) {
      return;
    }
    event.preventDefault();
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useEventListener(pinned && expanded ? window : null, "keydown", closeOnEscape);

  return (
    <article
      className={cn(
        "flex min-w-0 flex-col",
        pinned && "rounded-xl bg-card ring-1 ring-inset ring-border",
      )}
      onKeyDown={(event) => closeOnEscape(event.nativeEvent)}
    >
      <div className="relative flex min-w-0 items-center">
        <button
          ref={trigger}
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          className={cn(
            rowControl,
            "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 text-start",
          )}
          onClick={(event) => {
            setExpanded(!expanded);
            event.currentTarget.focus({ preventScroll: true });
          }}
        >
          <span
            className={cn("flex shrink-0 items-center gap-1 text-label whitespace-nowrap", color)}
          >
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
            {label}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <span className="truncate text-body-sm font-semibold" dir="auto" title={task.title}>
              {task.title}
            </span>
            {count > 1 ? (
              <span className="shrink-0 text-label text-muted-foreground">{t`+${moreTasks}`}</span>
            ) : null}
          </span>
          {duration !== null ? (
            <span className="shrink-0 text-label whitespace-nowrap text-muted-foreground tabular-nums">
              {duration}
            </span>
          ) : null}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform",
              expanded && "rotate-180",
            )}
          />
        </button>
        {quickOpen ? <OpenTaskLink href={task.href} onOpen={onOpen} quick /> : null}
        {ended && onDismiss ? (
          <button
            type="button"
            aria-label={t`Dismiss task`}
            className={cn(
              rowControl,
              "grid w-8 shrink-0 place-items-center rounded-lg text-muted-foreground pointer-coarse:w-12",
            )}
            onClick={onDismiss}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        ) : null}
        {progress ? (
          <Progress
            aria-label={t`Task progress`}
            value={task.progress === undefined ? null : task.progress * 100}
            className={cn(
              "pointer-events-none absolute inset-x-2 bottom-0 [&_[data-slot=progress-indicator]]:bg-current [&_[data-slot=progress-track]]:h-0.5",
              task.progress === undefined &&
                "[&_[data-slot=progress-indicator]]:w-full motion-safe:[&_[data-slot=progress-indicator]]:animate-pulse",
              color,
            )}
          />
        ) : null}
      </div>
      <section
        id={panelId}
        aria-label={list ? t`Active tasks` : t`Task details`}
        hidden={!expanded}
        className={cn(
          "order-first min-w-0 overflow-y-auto p-3",
          pinned ? "max-h-[50dvh] border-b border-border" : "rounded-lg bg-background",
        )}
      >
        {expanded
          ? (list ?? (
              <div className="grid justify-items-start gap-1 wrap-anywhere">
                <h2 className="text-body font-semibold" dir="auto">
                  {task.title}
                </h2>
                <p className={cn("text-body-sm", color)}>{description}</p>
                <div className="flex flex-wrap items-center gap-1 text-label text-muted-foreground">
                  <span>
                    {t`Started ${new Date(task.startedAt).toLocaleTimeString(i18n.locale || "en", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}`}
                  </span>
                  {Object.entries({ box: task.box, model: task.model }).map(([field, value]) =>
                    value ? (
                      <span key={field} className="inline-flex items-center gap-1">
                        <span
                          aria-hidden="true"
                          className="size-0.5 shrink-0 rounded-full bg-current"
                        />
                        <span>{value}</span>
                      </span>
                    ) : null,
                  )}
                </div>
                <OpenTaskLink href={task.href} onOpen={onOpen} />
              </div>
            ))
          : null}
      </section>
    </article>
  );
}

export function PinnedTaskCard({
  tasks,
  onDismissedLast,
}: {
  tasks: readonly HostPluginTaskCard[];
  onDismissedLast?: () => void;
}) {
  const { t } = useLingui();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissing, setDismissing] = useState<string | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const ordered = useMemo(() => pickTaskCards(tasks, dismissed), [tasks, dismissed]);
  const task = ordered[0];
  const now = useNow(ordered.some((entry) => !isEnded(entry)) ? 1000 : null);
  const { open, dialog } = useExternalLinkOpener({
    title: t`Leave Rakazo?`,
    description: t`This task opens in a new tab.`,
    open: t`Open task`,
  });

  const finishDismissal = useEffectEvent((id: string) => {
    setDismissed((previous) => new Set(previous).add(id));
    setDismissing(null);
    if (!ordered.some((entry) => entry.id !== id) && document.activeElement === document.body) {
      onDismissedLast?.();
    }
  });

  useEffect(() => {
    if (dismissing === null) return;
    const animations = slot.current?.getAnimations?.() ?? [];
    if (animations.length === 0) {
      finishDismissal(dismissing);
      return;
    }
    let active = true;
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (active) finishDismissal(dismissing);
    });
    return () => {
      active = false;
    };
  }, [dismissing]);

  if (!task) return null;

  return (
    <div data-pinned-task className={cn("pointer-events-auto min-w-0", COMPOSER_CONTENT_PADDING)}>
      <div
        ref={slot}
        inert={dismissing !== null}
        className={cn(
          "grid grid-cols-1 grid-rows-[1fr] motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-150 motion-safe:ease-out",
          dismissing !== null && "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 min-w-0 overflow-clip">
          <div className="pb-2">
            <TaskEntry
              key={task.id}
              task={task}
              now={now}
              count={ordered.length}
              onOpen={open}
              onDismiss={() => setDismissing(task.id)}
              list={
                ordered.length > 1 ? (
                  <ul className="grid gap-1">
                    {ordered.map((entry) => (
                      <li key={entry.id}>
                        <TaskEntry task={entry} now={now} onOpen={open} />
                      </li>
                    ))}
                  </ul>
                ) : undefined
              }
            />
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}
