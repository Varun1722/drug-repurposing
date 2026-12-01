"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Conversation, ResearchRun } from "./conversation-store";
import { CHAT_APP } from "./content";
import { CentralIcon, type CentralIconName } from "./icons";
import { ResearchHeader } from "./ResearchHeader";
import { ResearchPanel } from "./ResearchPanel";
import { ResearchRunning } from "./ResearchRunning";
import { RESEARCH_FLOW } from "./research-content";

/**
 * Body of `/chat/[id]` for a Scientific Report chat: header, left column (user
 * bubble, running block or failed block, follow-up composer) and — once the run
 * has failed — the right progress panel. Markup verbatim from
 * docs/chat/authed/RESEARCH-FLOW-RECON.md § 7-8.
 */
export function ResearchView({ conversation }: { conversation: Conversation }) {
  const run = conversation.research;
  const [panelOpen, setPanelOpen] = useState(true);
  if (!run) return null;

  const failed = run.status === "failed";
  const showPanel = failed && panelOpen;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ResearchHeader
        conversation={conversation}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((open) => !open)}
      />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className={`flex min-w-0 flex-1 flex-col transition-all duration-300 ease-in-out ${showPanel ? "sm:w-1/2" : ""}`}
        >
          <div className="flex-1 overflow-y-auto">
            <div className="px-4 sm:px-6">
              <div className="mx-auto max-w-4xl py-4">
                <UserBubble text={run.objective} />
                {failed ? <FailedBlock /> : <ResearchRunning run={run} />}
              </div>
            </div>
          </div>
          <FollowUpComposer run={run} />
        </div>
        {showPanel && <ResearchPanel run={run} />}
      </div>
    </div>
  );
}

/** Right-aligned bubble with the "Deep research" pill; clamps to 240px with a Show more toggle when it overflows. */
function UserBubble({ text }: { text: string }) {
  const { user } = RESEARCH_FLOW.run;
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Only measure while clamped; once expanded the toggle must stay available.
    const measure = () => {
      if (!expanded) setOverflowing(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  return (
    <div className="flex w-full flex-col items-end">
      <div className="mb-1.5 flex flex-wrap items-center justify-end gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-[11px] text-primary">
          <CentralIcon name="IconSparklesTwo" className="h-3 w-3" />
          {user.pill}
        </span>
      </div>
      <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-3 sm:max-w-[75%]">
        <div
          ref={ref}
          className={`overflow-hidden whitespace-pre-wrap break-words text-base text-foreground leading-relaxed ${expanded ? "" : "max-h-60"}`}
        >
          {text}
        </div>
        {(overflowing || expanded) && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="mt-1.5 cursor-pointer font-medium text-muted-foreground text-sm transition-colors hover:text-foreground"
          >
            {expanded ? user.showLess : user.showMore}
          </button>
        )}
      </div>
    </div>
  );
}

function FailedBlock() {
  const { run } = RESEARCH_FLOW;
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10 text-destructive">
        <CentralIcon name="IconExclamationTriangle" className="h-5 w-5" />
      </div>
      <p className="font-medium text-foreground text-sm">{run.failedTitle}</p>
      <p className="mt-1 max-w-md text-muted-foreground text-sm">{run.failedBody}</p>
    </div>
  );
}

const PILL =
  "flex shrink-0 cursor-default items-center gap-1 rounded-lg border border-border/50 bg-muted/50 px-2 py-1.5 font-medium text-muted-foreground text-xs transition-all duration-200";

/** Non-interactive depth / autonomy pill reflecting what was chosen before sending. */
function ChoicePill({
  kind,
  label,
  icon,
  iconClass,
}: {
  kind: "Literature" | "Autonomy";
  label: string;
  icon: CentralIconName;
  iconClass: string;
}) {
  return (
    <button type="button" aria-label={`${kind} mode: ${label}`} className={PILL}>
      <CentralIcon name={icon} className={`h-3.5 w-3.5 ${iconClass}`} />
      <span className="hidden sm:inline">{label}</span>
      <CentralIcon name="IconChevronBottom" className="h-3 w-3 opacity-60" />
    </button>
  );
}

/** Follow-up input row: disabled while running, enabled-but-inert (send disabled) once failed. */
function FollowUpComposer({ run }: { run: ResearchRun }) {
  const running = run.status === "running";
  const [text, setText] = useState("");
  const { depth, autonomy } = CHAT_APP.research;
  const depthOpt = depth.options.find((o) => o.id === run.depth) ?? depth.options[0];
  const autonomyOpt = autonomy.options.find((o) => o.id === run.autonomy) ?? autonomy.options[0];

  return (
    <div className="bg-card px-4 py-4 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center gap-2">
          <div
            className={`flex flex-1 items-center gap-1 rounded-2xl border border-border/60 bg-card shadow-sm transition-all duration-200 focus-within:border-primary/40 focus-within:shadow-md focus-within:shadow-primary/5 hover:border-primary/30 ${running ? "opacity-60" : ""}`}
          >
            <button
              type="button"
              title="Attach files"
              aria-label="Attach files"
              className="ml-1.5 shrink-0 cursor-pointer rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
            >
              <CentralIcon name="IconPaperclip1" className="h-4 w-4" />
            </button>
            <textarea
              rows={1}
              value={text}
              disabled={running}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) e.preventDefault();
              }}
              aria-label="Follow-up question"
              placeholder={running ? RESEARCH_FLOW.run.composerRunning : RESEARCH_FLOW.run.composerDone}
              className="max-h-40 min-h-[40px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-sm outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed"
            />
            <div className="shrink-0 pr-1">
              <span className="flex items-center gap-0.5 whitespace-nowrap text-muted-foreground text-xs">
                <CentralIcon name="IconZap" className="h-3 w-3" />
                {run.cost}
              </span>
            </div>
            <ChoicePill kind="Literature" label={depthOpt.label} icon={depthOpt.icon} iconClass={depthOpt.iconClass} />
            <ChoicePill kind="Autonomy" label={autonomyOpt.label} icon={autonomyOpt.icon} iconClass={autonomyOpt.iconClass} />
            <button
              type="button"
              disabled
              title="Send message"
              aria-label="Send message"
              className="mr-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground disabled:cursor-not-allowed"
            >
              <CentralIcon name="IconPaperPlane" className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
