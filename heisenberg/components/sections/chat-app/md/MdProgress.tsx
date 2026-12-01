"use client";

import { CentralIcon } from "../icons";
import { formatDuration } from "./md-format";
import { MdLogTrace } from "./MdLogTrace";
import { MdRmsdChart } from "./MdRmsdChart";
import { MD_STABLE_RMSD, type MdPhase, type MdRunState } from "./useMdRun";

export const PHASE_LABEL: Record<MdPhase, string> = {
  input: "",
  submitting: "Submitting…",
  preparing: "Preparing docked complex",
  equilibrating: "Setting up & equilibrating on Modal",
  producing: "Running production dynamics",
  finalizing: "Analyzing interface + rendering movie",
  complete: "Complete",
  error: "Error",
};

/** Running state of the card: phase, elapsed/ETA, progress bar, live RMSD, chart, log (MD-RECON.md § Progress). */
export function MdProgress({ state, onStop }: { state: MdRunState; onStop: () => void }) {
  const { phase, nsCompleted, productionNs, elapsedSec, etaSec, rmsdSeries, replicas, logs } = state;
  const producing = phase === "producing" || phase === "finalizing";
  const pct = producing && productionNs ? Math.min(100, Math.round(((nsCompleted ?? 0) / productionNs) * 100)) : null;
  const latest = rmsdSeries.length ? rmsdSeries[rmsdSeries.length - 1][1] : undefined;
  const holding = latest != null && latest < MD_STABLE_RMSD;

  return (
    <div className="space-y-2.5" data-testid="md-progress">
      <div className="flex items-center gap-2 text-[12px] text-foreground">
        <CentralIcon name="IconLoader" className="h-3.5 w-3.5 animate-spin text-sky-400" />
        <span className="font-medium">{PHASE_LABEL[phase]}</span>
        {replicas ? (
          <span className="text-[10px] text-muted-foreground">
            · {replicas} × {productionNs ?? "?"} ns
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[10px] text-muted-foreground">
        <span>
          elapsed <span className="tabular-nums text-foreground">{formatDuration(elapsedSec)}</span>
        </span>
        {etaSec != null ? (
          <span data-testid="md-eta">
            ETA ~<span className="tabular-nums text-foreground">{formatDuration(etaSec)}</span>
          </span>
        ) : (
          <span data-testid="md-eta">ETA estimating…</span>
        )}
        {producing && productionNs ? (
          <span>
            <span className="tabular-nums text-foreground">{(nsCompleted ?? 0).toFixed(1)}</span> /{" "}
            {productionNs.toFixed(0)} ns
          </span>
        ) : null}
      </div>
      {pct != null ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/50">
          <div className="h-full rounded-full bg-sky-500 transition-all" data-testid="md-progress-bar" style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/40">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-sky-500/40" />
        </div>
      )}
      {latest != null ? (
        <p className="text-[11px] text-muted-foreground" data-testid="md-live-rmsd">
          interface RMSD{" "}
          <span className={`tabular-nums ${holding ? "text-emerald-400" : "text-amber-400"}`}>{latest.toFixed(2)} Å</span>{" "}
          {holding ? "holding ✓" : "drifting"}
        </p>
      ) : null}
      {rmsdSeries.length > 1 ? <MdRmsdChart productionNs={productionNs} series={rmsdSeries} /> : null}
      <MdLogTrace logs={logs} />
      <button type="button" onClick={onStop} className="text-[10px] text-rose-400 hover:underline">
        Stop
      </button>
    </div>
  );
}
