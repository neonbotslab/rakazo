import { useLingui } from "@lingui/react/macro";
import type { HostPluginTaskCard } from "@rakazo/contracts";
import { isFinishedHostPluginTask } from "@rakazo/core";
import { Button, cn } from "@rakazo/ui-web";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useLayoutEffect, useRef, useState } from "react";
import { HostPluginTaskCardView } from "../../../components/messages/HostPluginTaskCard";
import { COMPOSER_CONTENT_PADDING } from "../../../lib/chat/transcript-layout";
import { useMedia } from "../../../lib/pages/pages";

type Selection = { id: string; index: number; slide?: "previous" | "next" };

export function PinnedTaskCard({
  tasks,
  dismissal,
  onDismissedLast,
}: {
  tasks: readonly HostPluginTaskCard[];
  dismissal: {
    run: (taskId: string) => void;
    pending: boolean;
    error: Error | null;
    taskId?: string;
  };
  onDismissedLast?: () => void;
}) {
  const { t } = useLingui();
  const size = useMedia("(pointer: coarse)") ? "icon-xl" : "icon-sm";
  const container = useRef<HTMLDivElement>(null);
  const focusAfterDismiss = useRef<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const count = tasks.length;
  const match = tasks.findIndex(({ id }) => id === selection?.id);
  const index = match < 0 ? Math.min(selection?.index ?? 0, count - 1) : match;
  const task = tasks[index];

  useLayoutEffect(() => {
    const id = focusAfterDismiss.current;
    if (id === null || tasks.some((task) => task.id === id)) return;
    focusAfterDismiss.current = null;
    if (document.activeElement !== document.body) return;
    const target =
      container.current?.querySelector<HTMLButtonElement>('button[aria-current="true"]') ??
      container.current?.querySelector<HTMLAnchorElement>("a");
    if (target) target.focus({ preventScroll: true });
    else onDismissedLast?.();
  }, [tasks, onDismissedLast]);

  if (!task) return null;

  const slide = selection?.id === task.id ? selection.slide : undefined;
  if (selection?.id !== task.id || selection.index !== index) {
    setSelection({ id: task.id, index, slide });
  }

  function select(nextIndex: number) {
    const next = tasks[nextIndex];
    if (next && nextIndex !== index) {
      setSelection({
        id: next.id,
        index: nextIndex,
        slide: nextIndex < index ? "previous" : "next",
      });
    }
  }

  function onPagerKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
    ) {
      return;
    }
    event.preventDefault();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const forward = (event.key === "ArrowRight") !== rtl;
    select(index + (forward ? 1 : -1));
  }

  return (
    <div
      ref={container}
      data-pinned-task
      className={cn("pointer-events-auto min-w-0 pb-2", COMPOSER_CONTENT_PADDING)}
    >
      <HostPluginTaskCardView
        key={task.id}
        task={task}
        className={cn(
          slide && "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150 ease-out",
          slide === "next" && "slide-in-from-right-2 rtl:slide-in-from-left-2",
          slide === "previous" && "slide-in-from-left-2 rtl:slide-in-from-right-2",
        )}
      >
        {isFinishedHostPluginTask(task) ? (
          <Button
            variant="ghost"
            size={size}
            aria-label={t`Dismiss task`}
            className="me-1 text-muted-foreground"
            disabled={dismissal.pending}
            focusableWhenDisabled
            onClick={() => {
              focusAfterDismiss.current = task.id;
              dismissal.run(task.id);
            }}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </HostPluginTaskCardView>
      {dismissal.taskId === task.id && dismissal.error ? (
        <p role="alert" className="mt-1 text-body-sm text-destructive">
          {t`Could not dismiss this task. Try again.`}
        </p>
      ) : null}
      {count > 1 ? (
        <nav
          aria-label={t`Task pages`}
          className="flex items-center justify-center"
          onKeyDownCapture={onPagerKeyDown}
        >
          <Button
            variant="ghost"
            size={size}
            aria-label={t`Previous task`}
            disabled={index === 0}
            focusableWhenDisabled
            className="text-muted-foreground aria-disabled:opacity-50"
            onClick={() => select(index - 1)}
          >
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          {count <= 7 ? (
            <div className="flex min-w-0 flex-wrap justify-center">
              {tasks.map((item, itemIndex) => {
                const page = itemIndex + 1;
                const selected = itemIndex === index;
                return (
                  <Button
                    key={item.id}
                    variant="ghost"
                    size={size}
                    aria-current={selected ? "true" : undefined}
                    aria-label={t`Task ${page} of ${count}: ${item.title}`}
                    onClick={() => select(itemIndex)}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 rounded-full",
                        selected ? "bg-foreground" : "ring-1 ring-muted-foreground ring-inset",
                      )}
                    />
                  </Button>
                );
              })}
            </div>
          ) : (
            <span aria-hidden="true" className="px-2 text-label text-muted-foreground tabular-nums">
              {t`${index + 1} of ${count}`}
            </span>
          )}
          <Button
            variant="ghost"
            size={size}
            aria-label={t`Next task`}
            disabled={index === count - 1}
            focusableWhenDisabled
            className="text-muted-foreground aria-disabled:opacity-50"
            onClick={() => select(index + 1)}
          >
            <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <span role="status" aria-atomic="true" className="sr-only">
            {t`Task ${index + 1} of ${count}: ${task.title}`}
          </span>
        </nav>
      ) : null}
    </div>
  );
}
