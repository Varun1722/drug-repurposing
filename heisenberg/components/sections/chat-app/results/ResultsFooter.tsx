import { CentralIcon } from "../icons";
import type { DockStatus, ResultsPanelProps } from "./results-types";
import { BTN_OUTLINE, BTN_PRIMARY } from "./ui";

type Props = Pick<
  ResultsPanelProps,
  "phase" | "round" | "maxRounds" | "savedRun" | "hasReport" | "reportGenerating" | "onRunDocking" | "onSearchSimilar" | "onGenerateReport" | "onViewReport"
> & { statuses: Record<string, DockStatus>; selectedCount: number; drugCount: number };

function ReportButton({ hasReport, generating, onGenerate, onView }: { hasReport: boolean; generating: boolean; onGenerate?: () => void; onView?: () => void }) {
  if (hasReport) {
    return (
      <button type="button" className={BTN_PRIMARY} onClick={onView}>
        <CentralIcon name="IconFileText" />
        View report
      </button>
    );
  }
  if (!onGenerate) return null;
  return (
    <button type="button" className={BTN_PRIMARY} disabled={generating} onClick={onGenerate}>
      <CentralIcon name={generating ? "IconLoader" : "IconFileText"} className={generating ? "animate-spin" : ""} />
      {generating ? "Generating report…" : "Generate full report"}
    </button>
  );
}

function Busy({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-2 text-muted-foreground text-xs">
      <CentralIcon name="IconLoader" className="size-4 shrink-0 animate-spin text-primary" />
      {children}
    </div>
  );
}

/** The panel's sticky action bar. What it offers depends on the phase; see ResultsPhase. */
export function ResultsFooter(p: Props) {
  const total = Object.values(p.statuses).filter((s) => s !== "idle").length;
  const done = Object.values(p.statuses).filter((s) => s === "complete").length;

  if (p.savedRun) {
    return (
      <Bar>
        <p className="text-muted-foreground text-xs">{p.savedRun.label}. Saved runs are read-only: docking and expansion need the original structures.</p>
        {p.hasReport && <ReportButton hasReport generating={false} onView={p.onViewReport} />}
      </Bar>
    );
  }

  switch (p.phase) {
    case "loading":
      return null;
    case "ready":
      if (p.drugCount === 0) return null;
      return (
        <Bar>
          <button type="button" className={BTN_PRIMARY} disabled={p.selectedCount === 0} onClick={p.onRunDocking}>
            <CentralIcon name="IconZap" />
            Run GNINA on {p.selectedCount} drug{p.selectedCount === 1 ? "" : "s"}
          </button>
          <p className="text-center text-[10px] text-muted-foreground">Docks each selected drug against its targets on the docking service.</p>
        </Bar>
      );
    case "running":
      return (
        <Bar>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">Docking round {p.round}</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {done}/{total}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
            </div>
          </div>
          <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <CentralIcon name="IconLock" className="size-3" />
            Selection is locked until the round finishes.
          </p>
        </Bar>
      );
    case "reasoning":
      return (
        <Bar>
          <Busy>Reading the docking results…</Busy>
        </Bar>
      );
    case "expanding":
      return (
        <Bar>
          <Busy>Searching for new compounds…</Busy>
        </Bar>
      );
    case "awaiting-approval":
      return (
        <Bar>
          <p className="text-center text-muted-foreground text-xs">Approve or skip the expansion above to continue.</p>
        </Bar>
      );
    case "complete":
      return (
        <Bar>
          <div className="flex items-center gap-1.5 text-xs">
            <CentralIcon name="IconCircleCheck" className="size-4 shrink-0 text-emerald-400" />
            <span className="font-medium text-emerald-400">Round {p.round} complete</span>
            {p.round >= p.maxRounds && <span className="ml-auto text-[10px] text-muted-foreground">Last round</span>}
          </div>
          {p.onSearchSimilar && p.selectedCount > 0 && p.round < p.maxRounds && (
            <button type="button" className={BTN_OUTLINE} onClick={p.onSearchSimilar}>
              <CentralIcon name="IconMagnifyingGlass" />
              Search similar compounds ({p.selectedCount})
            </button>
          )}
          <ReportButton hasReport={p.hasReport} generating={p.reportGenerating} onGenerate={p.onGenerateReport} onView={p.onViewReport} />
        </Bar>
      );
  }
}

function Bar({ children }: { children: React.ReactNode }) {
  return <div className="flex shrink-0 flex-col gap-2 border-border border-t bg-card px-3 py-3">{children}</div>;
}
