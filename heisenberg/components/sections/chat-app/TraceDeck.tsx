"use client";

import { useEffect, useState } from "react";
import { BiosMark } from "@/components/icons";
import { formatElapsed, type AssistantMessage, type TraceStep } from "./conversation-store";
import { CentralIcon } from "./icons";

/**
 * Reasoning trace of an assistant reply — class strings verbatim from the
 * source (docs/chat/authed/CONVERSATION-RECON.md § Trace header / Trace deck /
 * Trace expanded). While the agent works the header counts up
 * ("Thinking… 43s"); afterwards it reads "Thought for 48s · 15 steps". The
 * collapsed view is a stacked deck of the last three steps; clicking the header
 * or the deck expands the full step list. The BIOS mark in the step chips is
 * the HOUSE symbol.
 */

const PILL = "flex min-h-12 items-center gap-3 rounded-full border border-border bg-card px-2";

const SLOT_CLASS = [
  "relative -mb-[36px] w-[82%]",
  "relative -mb-[36px] w-[91%]",
  "relative w-full",
] as const;

function StepPill({ step }: { step: TraceStep }) {
  const tone =
    step.status === "failed"
      ? "text-destructive"
      : step.status === "running"
        ? "animate-pulse text-foreground"
        : "text-muted-foreground";
  return (
    <div className={PILL}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
        <span aria-hidden="true" className={`inline-block size-4 ${tone}`}>
          <BiosMark className="h-full w-full" />
        </span>
      </span>
      <span className="min-w-0 flex-1 truncate text-foreground text-sm">{step.label}</span>
      <div className="flex shrink-0 items-center gap-2 pr-3">
        {step.status === "failed" && (
          <span
            data-slot="badge"
            className="inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-transparent bg-destructive px-2 py-0.5 font-medium text-white text-xs dark:bg-destructive/60"
          >
            failed
          </span>
        )}
      </div>
    </div>
  );
}

function ExpandedStep({ step }: { step: TraceStep }) {
  const [showOutput, setShowOutput] = useState(false);
  return (
    <div>
      <StepPill step={step} />
      {(step.input || step.output) && (
        <div className="mt-2 ml-[25px] min-w-0 border-border border-l-2 py-1 pl-[26px]">
          <div className="min-w-0">
            {step.input && (
              <p className="line-clamp-2 text-muted-foreground text-xs">{step.input}</p>
            )}
            {step.output && (
              <div className="mt-1 min-w-0">
                <p
                  className={`whitespace-pre-wrap break-all font-mono text-muted-foreground text-xs ${
                    showOutput ? "" : "line-clamp-2"
                  }`}
                >
                  {step.output}
                </p>
                <button
                  type="button"
                  onClick={() => setShowOutput((v) => !v)}
                  className="mt-0.5 cursor-pointer text-muted-foreground text-xs underline-offset-2 transition-colors hover:text-foreground hover:underline"
                >
                  {showOutput ? "Hide output" : "Show output"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function useElapsed(startedAt: number | undefined, live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);
  return startedAt ? Math.max(0, now - startedAt) : 0;
}

export function TraceDeck({ message }: { message: AssistantMessage }) {
  const [expanded, setExpanded] = useState(false);
  // As in the source, the header keeps counting ("Thinking… 1m 34s") while the
  // answer streams under it and flips to "Thought for …" only when the reply ends.
  const live = message.status !== "done";
  const deckLive = live && message.phase === "working";
  const elapsed = useElapsed(message.traceStartedAt, live);
  const steps = message.trace;
  const shown = steps.slice(-3);
  const n = shown.length;

  const header = live
    ? `Thinking… ${formatElapsed(elapsed)}`
    : message.mode === "Saved run"
      ? `${steps.length} ${steps.length === 1 ? "step" : "steps"} saved` // no thinking time was recorded
      : `Thought for ${formatElapsed(message.thoughtMs ?? 0)} · ${steps.length} ${
          steps.length === 1 ? "step" : "steps"
        }`;

  const toggle = () => setExpanded((v) => !v);

  return (
    <div className="mb-4">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={toggle}
        className="flex cursor-pointer items-center gap-2 pb-3 font-semibold text-foreground text-sm transition-opacity hover:opacity-80"
      >
        {live ? (
          <CentralIcon
            name="IconLoader"
            className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
          />
        ) : (
          <CentralIcon
            name="IconChevronBottom"
            className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        )}
        {header}
      </button>

      {expanded ? (
        <div className="animate-trace-stagger space-y-2">
          {steps.map((s) => (
            <ExpandedStep key={s.id} step={s} />
          ))}
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          onClick={toggle}
          className={`animate-trace-deck flex w-full cursor-pointer flex-col items-center text-left transition-opacity hover:opacity-80 ${
            deckLive ? "trace-deck-live" : ""
          }`}
        >
          {shown.map((s, p) => {
            const slot = 3 - n + p;
            return (
              <div key={`${s.id}-${slot}`} data-deck-slot={slot} className={SLOT_CLASS[slot]}>
                <StepPill step={s} />
              </div>
            );
          })}
        </button>
      )}
    </div>
  );
}
