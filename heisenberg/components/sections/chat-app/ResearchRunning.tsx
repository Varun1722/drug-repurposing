"use client";

import type { ResearchRun } from "./conversation-store";
import { RESEARCH_FLOW } from "./research-content";
import { CentralIcon } from "./icons";

/**
 * Centre block of a Scientific Report chat while it is running: spinning ring
 * around the lab tile, "Planning research", the current-activity card and the
 * five stage icons (docs/chat/authed/RESEARCH-FLOW-RECON.md § 7). The stage and
 * activity line are driven by `run.stage` / `run.activityIndex`.
 */
export function ResearchRunning({ run }: { run: ResearchRun }) {
  const { run: copy } = RESEARCH_FLOW;
  const activity = copy.activity[run.activityIndex % copy.activity.length];

  return (
    <div className="flex flex-col items-center px-4 py-12">
      <div className="relative flex h-[88px] w-[88px] items-center justify-center" aria-hidden="true">
        <div className="absolute inset-0 rounded-full border-2 border-border" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-primary" />
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card">
          <CentralIcon name="IconLab" className="h-5 w-5 text-primary" />
        </div>
      </div>

      <h2 className="mt-6 font-semibold text-foreground text-lg">{copy.planning}</h2>

      <div
        role="status"
        aria-live="polite"
        className="mt-6 w-full max-w-sm rounded-2xl border border-border bg-card px-5 py-4"
      >
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground uppercase tracking-[0.18em]">
          <span>{copy.activityEyebrow}</span>
          <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
          <span>{copy.activityPhase}</span>
        </div>
        <p key={run.activityIndex} className="mt-2 animate-fade-in text-foreground text-sm">
          {activity}
        </p>
      </div>

      <div className="mt-6 flex items-center gap-3">
        {copy.stages.map((stage, i) => {
          const tone =
            i === run.stage
              ? "border-primary/60 bg-primary/10 text-primary"
              : i < run.stage
                ? "border-border text-primary"
                : "border-border text-muted-foreground/50";
          return (
            <button
              key={stage.id}
              type="button"
              aria-label={stage.label}
              aria-current={i === run.stage ? "step" : undefined}
              className={`flex h-8 w-8 cursor-default items-center justify-center rounded-full border transition-colors duration-300 ${tone}`}
            >
              <CentralIcon name={stage.icon} className="h-3.5 w-3.5" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
