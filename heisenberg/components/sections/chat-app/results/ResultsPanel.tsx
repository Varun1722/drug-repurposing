"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { CentralIcon } from "../icons";
import { Collapsible } from "../target/Collapsible";
import { DrugTable, DrugTableSkeleton } from "./DrugTable";
import { ExpansionGate } from "./ExpansionGate";
import { ProteinTable } from "./ProteinTable";
import { ResultsFooter } from "./ResultsFooter";
import {
  closeResultsPanel,
  PANEL_MAX,
  PANEL_MIN,
  resultsPanelWidth,
  setResultsPanelWidth,
  toggleResultsPanelExpanded,
  useResultsPanel,
} from "./results-store";
import type { ResultsPanelProps, ResultsPhase } from "./results-types";
import { ICON_BTN } from "./ui";

const PILL: Record<ResultsPhase, { label: string; tone: string; busy?: boolean }> = {
  loading: { label: "Reviewing literature", tone: "border-primary/40 bg-primary/10 text-foreground", busy: true },
  ready: { label: "Ready to dock", tone: "border-border bg-muted text-foreground" },
  running: { label: "Docking", tone: "border-primary/40 bg-primary/10 text-foreground", busy: true },
  reasoning: { label: "Reviewing results", tone: "border-primary/40 bg-primary/10 text-foreground", busy: true },
  "awaiting-approval": { label: "Needs your approval", tone: "border-amber-500/40 bg-amber-500/10 text-amber-400" },
  expanding: { label: "Searching compounds", tone: "border-primary/40 bg-primary/10 text-foreground", busy: true },
  complete: { label: "Complete", tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400" },
};

function PhasePill({ phase, override }: { phase: ResultsPhase; override?: string }) {
  const p = override ? { label: override, tone: "border-border bg-muted text-muted-foreground", busy: false } : PILL[phase];
  return (
    <span className={`flex min-w-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${p.tone}`}>
      {p.busy && <CentralIcon name="IconLoader" className="size-3 shrink-0 animate-spin" />}
      <span className="truncate font-medium">{p.label}</span>
    </span>
  );
}

/** "Round 2 of 3" with one dot per round the pipeline allows. */
function RoundDots({ round, max }: { round: number; max: number }) {
  return (
    <div className="flex items-center gap-2 text-[10px] text-muted-foreground" aria-label={`Docking round ${round} of ${max}`}>
      <span className="uppercase tracking-wider">
        Round {round} of {max}
      </span>
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`size-1.5 rounded-full ${i < round ? "bg-primary" : "bg-muted"}`} />
        ))}
      </span>
    </div>
  );
}

function Callout({ tone, icon, children }: { tone: "warn" | "info"; icon: "IconExclamationTriangle" | "IconCircleInfo"; children: ReactNode }) {
  const cls = tone === "warn" ? "border-amber-500/30 bg-amber-500/5 text-amber-400" : "border-border bg-muted/40 text-muted-foreground";
  return (
    <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${cls}`}>
      <CentralIcon name={icon} className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  );
}

/**
 * The right-hand results panel of a research run: target proteins, candidate drugs, docking
 * progress and results, the expansion approval, and the report buttons. Presentational only:
 * every piece of state arrives as a prop and every action leaves as a callback, so it can be
 * driven by fixtures today and by the live pipeline later. Layout and behaviour follow the target
 * analysis panel (25–75 % resizable, expandable, closable); below the `sm` breakpoint it takes
 * the full width.
 */
export function ResultsPanel(p: ResultsPanelProps) {
  const panel = useResultsPanel();
  const ref = useRef<HTMLDivElement>(null);
  if (!panel.open) return null;

  const readOnly = !!p.savedRun;
  const loading = p.phase === "loading";
  const drugs = p.drugs ?? [];
  const selectedCount = drugs.filter((d) => p.selectedDrugIds.has(d.id)).length;
  const width = resultsPanelWidth(panel);
  const showRound = !loading && drugs.length > 0 && !readOnly;
  const docked = Object.keys(p.metrics).length;

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function resize(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = ref.current?.parentElement?.getBoundingClientRect();
    if (box) setResultsPanelWidth(((box.right - e.clientX) / box.width) * 100);
  }

  return (
    <div
      ref={ref}
      data-testid="results-panel"
      style={{ "--results-w": `${width}%` } as CSSProperties}
      className="relative flex w-full flex-col overflow-hidden border-border border-l bg-card transition-all duration-300 ease-in-out max-sm:min-h-0 max-sm:flex-1 sm:w-(--results-w)"
    >
      <div
        role="separator"
        aria-label="Resize results panel"
        aria-orientation="vertical"
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        title="Drag to resize"
        onPointerDown={startResize}
        onPointerMove={resize}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setResultsPanelWidth(width + 2);
          if (e.key === "ArrowRight") setResultsPanelWidth(width - 2);
        }}
        className="group absolute inset-y-0 left-0 z-20 hidden w-2.5 cursor-col-resize items-center justify-center transition-colors hover:bg-primary/20 focus-visible:bg-primary/30 focus-visible:outline-none sm:flex"
      />

      <div className="flex items-center justify-between gap-2 border-border border-b px-3 py-2">
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-base leading-tight">{p.title ?? "Results"}</h2>
          {p.subtitle && <p className="truncate text-muted-foreground text-xs">{p.subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PhasePill phase={p.phase} override={p.savedRun?.label ?? (p.phase === "ready" && drugs.length === 0 ? "No candidates" : undefined)} />
          <button
            type="button"
            aria-label={panel.expanded ? "Restore panel width" : "Expand panel"}
            aria-pressed={panel.expanded}
            title={panel.expanded ? "Restore panel width" : "Expand panel"}
            onClick={toggleResultsPanelExpanded}
            className={`${ICON_BTN} h-8 w-8 max-sm:hidden`}
          >
            <CentralIcon name="IconSidebarHiddenRightWide" className="size-4" />
          </button>
          <button type="button" title="Close" aria-label="Close results panel" onClick={closeResultsPanel} className={`${ICON_BTN} h-7 w-7`}>
            <CentralIcon name="IconCrossMedium" className="size-4" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto" style={{ scrollbarGutter: "stable both-edges" }}>
        <div className="space-y-4 px-3 pt-4 pb-6">
          {showRound && <RoundDots round={p.round} max={p.maxRounds} />}

          {p.phase === "awaiting-approval" && p.decision && !readOnly && (
            <ExpansionGate decision={p.decision} round={p.round} maxRounds={p.maxRounds} onApprove={p.onApproveExpansion} onSkip={p.onSkipExpansion} />
          )}

          {p.warnings && p.warnings.length > 0 && (
            <Callout tone="warn" icon="IconExclamationTriangle">
              {p.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </Callout>
          )}

          <Collapsible title="Target proteins" meta={p.proteins?.length ? `${p.proteins.length} identified` : undefined} defaultOpen>
            <ProteinTable proteins={p.proteins} loading={loading} />
          </Collapsible>

          <Collapsible
            title="Candidate drugs"
            meta={
              loading
                ? undefined
                : docked > 0
                  ? `${docked} docked`
                  : `${drugs.length} found`
            }
            actions={
              !readOnly && drugs.length > 0 && p.phase === "ready" ? (
                <button type="button" onClick={selectedCount === drugs.length ? p.onDeselectAll : p.onSelectAll} className="cursor-pointer rounded-sm px-1.5 py-0.5 text-muted-foreground text-xs transition-colors hover:text-foreground">
                  {selectedCount === drugs.length ? "Select none" : "Select all"}
                </button>
              ) : null
            }
            defaultOpen
          >
            {loading && !drugs.length ? (
              <DrugTableSkeleton />
            ) : drugs.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground text-xs">No candidate drugs yet.</p>
            ) : (
              <div className="space-y-3">
                <DrugTable
                  drugs={drugs}
                  phase={p.phase}
                  readOnly={readOnly}
                  metrics={p.metrics}
                  statuses={p.dockStatuses}
                  selected={p.selectedDrugIds}
                  focusedId={p.focusedDrugId}
                  onToggle={p.onToggleDrug}
                  onSelectAll={p.onSelectAll}
                  onDeselectAll={p.onDeselectAll}
                  onFocus={p.onFocusDrug}
                />
                {p.excluded && p.excluded.length > 0 && (
                  <Callout tone="info" icon="IconCircleInfo">
                    <p>
                      {p.excluded.length} drug{p.excluded.length === 1 ? "" : "s"} left out: no structure was found for {p.excluded.length === 1 ? "its" : "their"} targets.
                    </p>
                    <p className="text-[10px]">{p.excluded.join(", ")}</p>
                  </Callout>
                )}
              </div>
            )}
          </Collapsible>
        </div>
      </div>

      <ResultsFooter
        phase={p.phase}
        round={p.round}
        maxRounds={p.maxRounds}
        savedRun={p.savedRun}
        hasReport={p.hasReport}
        reportGenerating={p.reportGenerating}
        statuses={p.dockStatuses}
        selectedCount={selectedCount}
        drugCount={drugs.length}
        onRunDocking={p.onRunDocking}
        onSearchSimilar={p.onSearchSimilar}
        onGenerateReport={p.onGenerateReport}
        onViewReport={p.onViewReport}
      />
    </div>
  );
}
