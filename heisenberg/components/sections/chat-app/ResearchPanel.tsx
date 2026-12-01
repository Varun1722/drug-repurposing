"use client";

import { useState } from "react";
import type { ResearchRun } from "./conversation-store";
import { CentralIcon, type CentralIconName } from "./icons";
import { formatClock, RESEARCH_FLOW } from "./research-content";

/**
 * Right-hand progress panel of a finished (failed) Scientific Report chat: an
 * Overview tab plus one "Literature N" tab per task. Class strings verbatim from
 * docs/chat/authed/RESEARCH-FLOW-RECON.md § 8. No result cards: the source's run
 * failed before producing any.
 */

const OVERVIEW = "overview";
const TAB_BASE =
  "relative flex cursor-pointer items-center gap-2 whitespace-nowrap px-4 py-3 font-medium text-sm transition-colors";
const SECTION_LABEL = "text-xs font-medium uppercase tracking-wider";
const CARD = "rounded-xl bg-muted/50 p-4 text-base text-foreground leading-relaxed";

function ObjectiveSection({ icon, label, text }: { icon: CentralIconName; label: string; text: string }) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10">
          <CentralIcon name={icon} className="h-3.5 w-3.5 text-primary" />
        </span>
        <h3 className={`${SECTION_LABEL} text-muted-foreground`}>{label}</h3>
      </div>
      <div className={`${CARD} whitespace-pre-wrap break-words`}>{text}</div>
    </section>
  );
}

export function ResearchPanel({ run }: { run: ResearchRun }) {
  const { panel } = RESEARCH_FLOW;
  const [active, setActive] = useState<string>(OVERVIEW);
  const task = run.tasks.find((t) => t.id === active);

  return (
    <aside
      aria-label="Research progress"
      className="hidden w-1/2 flex-col overflow-hidden border-border border-l bg-card transition-all duration-300 ease-in-out sm:flex"
    >
      <div className="border-border border-b">
        <div role="tablist" className="flex overflow-x-auto">
          <TabButton
            selected={active === OVERVIEW}
            icon="IconSparklesTwo"
            label={panel.overview}
            onSelect={() => setActive(OVERVIEW)}
          />
          {run.tasks.map((t, i) => (
            <TabButton
              key={t.id}
              selected={active === t.id}
              icon="IconBook"
              label={`${panel.literature} ${i + 1}`}
              onSelect={() => setActive(t.id)}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-muted/20 p-4">
        {task ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                <CentralIcon name="IconBook" className="h-5 w-5 text-muted-foreground" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground text-sm">{panel.literatureTitle}</span>
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-[10px] text-primary">
                    {panel.depth}
                  </span>
                </div>
                <p className="text-muted-foreground text-xs">
                  {panel.started} {formatClock(run.startedAt)}
                </p>
              </div>
            </div>
            <div className="h-px bg-border" />
            <section>
              <h3 className={`${SECTION_LABEL} mb-3 text-primary`}>{panel.researchObjective}</h3>
              <div className={`${CARD} whitespace-pre-wrap break-words`}>{task.text}</div>
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            <ObjectiveSection icon="IconCompassRound" label={panel.overallObjective} text={run.objective} />
            <ObjectiveSection icon="IconTarget" label={panel.currentObjective} text={run.objective} />
          </div>
        )}
      </div>
    </aside>
  );
}

function TabButton({
  selected,
  icon,
  label,
  onSelect,
}: {
  selected: boolean;
  icon: CentralIconName;
  label: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      className={`${TAB_BASE} ${selected ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
    >
      <CentralIcon name={icon} className="h-4 w-4" />
      {label}
      {selected && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" />}
    </button>
  );
}
