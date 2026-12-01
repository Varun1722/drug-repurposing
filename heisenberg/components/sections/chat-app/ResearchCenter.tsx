"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Popover } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP } from "./content";
import {
  deleteConversation,
  useConversationStore,
  type Conversation,
} from "./conversation-store";
import { CentralIcon } from "./icons";
import { PAGE_ICON_BUTTON, PAGE_INPUT, PAGE_ROW_ACTION } from "./page-styles";
import { runProgress } from "./run-conversation";

/**
 * `/research-center` — "Research Center" (the sidebar's Studies page), class
 * strings verbatim from chat.bio.xyz (docs/specs/chat-nav-pages.spec.md).
 *
 * The source lists the account's research runs; the clone derives them from the
 * mock store — every chat whose reply was requested in Deep Research or
 * Scientific Report mode (Fast chats are not research, matching the source,
 * where the Fast "ferritin" chat is absent). Status comes from the last reply:
 * streaming → running, error → failed, otherwise completed. Filter tabs and the
 * title search behave as on the source (counts ignore the search). Row click
 * opens the chat; the "…" menu holds a single Delete.
 *
 * Only the Failed state was observable live; the Running / Completed / Stopped
 * badge colours follow the header counts (`text-blue-500`, `text-primary`) and
 * are inferred. Delete removes the chat from the mock store (the source's
 * handler was not exercised — it destroys data).
 */

type Status = "running" | "completed" | "error" | "cancelled";

type Run = { id: string; title: string; status: Status; createdAt: number };

const BADGE: Record<Status, { dot: string; badge: string; icon: "IconLoader" | "IconCheckmark1" | "IconExclamationCircle" | "IconStop" }> = {
  running: { dot: "bg-blue-500", badge: "text-blue-500 bg-blue-500/10", icon: "IconLoader" },
  completed: { dot: "bg-primary", badge: "text-primary bg-primary/10", icon: "IconCheckmark1" },
  error: { dot: "bg-destructive", badge: "text-destructive bg-destructive/10", icon: "IconExclamationCircle" },
  cancelled: { dot: "bg-muted-foreground", badge: "text-muted-foreground bg-muted", icon: "IconStop" },
};

function toRun(c: Conversation): Run | null {
  // A saved run is listed from its row, before its thread is loaded.
  if (c.run) return { id: c.id, title: c.title, status: runProgress(c.run, Date.now()), createdAt: c.createdAt };
  const replies = c.messages.filter((m) => m.role === "assistant");
  const first = replies[0];
  if (!first || first.role !== "assistant" || first.mode === "Fast") return null;
  const last = replies[replies.length - 1];
  const status: Status =
    last.role === "assistant" && last.status === "streaming"
      ? "running"
      : last.role === "assistant" && last.status === "error"
        ? "error"
        : "completed";
  return { id: c.id, title: c.title, status, createdAt: c.createdAt };
}

function when(createdAt: number): string {
  const day = new Date(createdAt);
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((startOfDay(now) - startOfDay(day)) / 86_400_000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  return day.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function RunRow({ run }: { run: Run }) {
  const router = useRouter();
  const { portalContainer } = useChatShell();
  const [open, setOpen] = useState(false);
  const { researchCenter: c } = CHAT_APP;
  const look = BADGE[run.status];

  return (
    <div className="group flex items-center gap-3 rounded-lg px-4 py-3 transition-colors hover:bg-muted/40">
      <div className={`h-2 w-2 flex-shrink-0 rounded-full ${look.dot}`} />
      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <CentralIcon name="IconLab" className="h-4 w-4 text-primary" />
      </div>
      <button
        type="button"
        aria-label={`Open research: ${run.title}`}
        onClick={() => router.push(`/chat/${run.id}`)}
        className="min-h-11 min-w-0 flex-1 cursor-pointer rounded-md text-left outline-none"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate font-medium text-foreground text-sm">{run.title}</span>
          <span
            className={`flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-[10px] uppercase tracking-wide ${look.badge}`}
          >
            <CentralIcon
              name={look.icon}
              className={`h-3 w-3${run.status === "running" ? " animate-spin" : ""}`}
            />
            {c.status[run.status]}
          </span>
        </span>
      </button>
      <div className="hidden flex-shrink-0 items-center gap-4 text-muted-foreground text-xs sm:flex">
        <span className="w-16 text-right tabular-nums">{when(run.createdAt)}</span>
      </div>
      <div className="flex flex-shrink-0 items-center gap-0.5">
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={`Actions for ${run.title}`}
              className={PAGE_ROW_ACTION}
            >
              <CentralIcon name="IconDotGrid1x3Horizontal" className="h-4 w-4" />
            </button>
          </Popover.Trigger>
          <Popover.Portal container={portalContainer}>
            <Popover.Content
              align="end"
              sideOffset={8}
              updatePositionStrategy="always"
              className="z-50 rounded-xl border border-border bg-card shadow-xl outline-none fade-in-0 zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 animate-in data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 w-36 p-1"
            >
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  deleteConversation(run.id);
                }}
                className="inline-flex items-center whitespace-nowrap text-sm transition-all cursor-pointer outline-none h-8 rounded-md px-3 dark:hover:bg-accent/50 w-full justify-start gap-2 font-normal text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <CentralIcon name="IconTrashCan" className="h-4 w-4" />
                {c.delete}
              </button>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </div>
  );
}

export function ResearchCenter() {
  const { order, byId } = useConversationStore();
  const { researchCenter: c } = CHAT_APP;
  const [filter, setFilter] = useState<string>("all");
  const [query, setQuery] = useState("");

  const runs = useMemo(
    () =>
      order.flatMap((id) => {
        const run = toRun(byId[id]);
        return run ? [run] : [];
      }),
    [order, byId],
  );
  const count = (status: Status) => runs.filter((r) => r.status === status).length;
  const counts: Record<string, number> = {
    all: runs.length,
    running: count("running"),
    completed: count("completed"),
    error: count("error"),
    cancelled: count("cancelled"),
  };
  const needle = query.trim().toLowerCase();
  const shown = runs.filter(
    (r) =>
      (filter === "all" || r.status === filter) && r.title.toLowerCase().includes(needle),
  );

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-6 sm:px-8 sm:pt-12">
        <div className="mb-6 flex flex-col justify-between gap-4 px-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-semibold text-2xl tracking-tight">{c.title}</h1>
            <div className="mt-1 flex items-center gap-4 text-muted-foreground text-sm">
              <span>{counts.all} total</span>
              <span className="text-blue-500">{counts.running} running</span>
              <span className="text-primary">{counts.completed} completed</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" aria-label={c.refreshLabel} className={PAGE_ICON_BUTTON}>
              <CentralIcon name="IconArrowRotateClockwise" className="h-4 w-4" />
            </button>
            <div className="relative">
              <CentralIcon
                name="IconMagnifyingGlass"
                className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                aria-label={c.searchLabel}
                placeholder={c.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={PAGE_INPUT}
              />
            </div>
          </div>
        </div>

        <div
          role="group"
          aria-label={c.filterLabel}
          className="flex flex-wrap items-center gap-1 px-4"
        >
          {c.filters.map((f) => (
            <button
              key={f.value}
              type="button"
              value={f.value}
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`min-h-11 cursor-pointer rounded-md px-3 py-1.5 font-medium text-sm outline-none transition-colors ${
                filter === f.value
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              {f.label} <span className="ml-1.5 text-xs opacity-60">({counts[f.value]})</span>
            </button>
          ))}
        </div>

        <div className="mt-4">
          {shown.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-muted-foreground text-sm">{c.empty}</p>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                {shown.map((run) => (
                  <RunRow key={run.id} run={run} />
                ))}
              </div>
              {/* The source's (empty) pagination footer: no height, but its mt-6 counts. */}
              <div className="mt-6" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
