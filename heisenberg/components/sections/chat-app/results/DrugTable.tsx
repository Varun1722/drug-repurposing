import { bindingSiteLabel, dockSettingsDetail, type DockSettings } from "@/lib/dock-settings";
import type { Drug } from "@/lib/display-types";
import { CentralIcon } from "../icons";
import { StageBadge } from "./StageBadge";
import type { DockMetrics, DockStatus, ResultsPhase } from "./results-types";
import { CHECKBOX, CODE } from "./ui";

function StatusIcon({ status }: { status: DockStatus }) {
  if (status === "complete") return <CentralIcon name="IconCircleCheck" aria-label="Docked" className="size-4 text-emerald-400" />;
  if (status === "running") return <CentralIcon name="IconLoader" aria-label="Docking" className="size-4 animate-spin text-primary" />;
  if (status === "waiting") return <CentralIcon name="IconClock" aria-label="Waiting" className="size-4 text-muted-foreground" />;
  return null;
}

/** Pose score 0–1 with a thin bar. A plain number, labelled for what it is. */
function PoseScore({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-1.5" title="GNINA CNN pose score, 0–1. How plausible the docked pose is. It is not a prediction that the drug works.">
      <span className="text-muted-foreground">Pose</span>
      <span className="h-1 w-8 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} />
      </span>
      <span className="font-mono text-foreground tabular-nums">{value.toFixed(2)}</span>
    </span>
  );
}

function Affinity({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-1.5" title="Vina affinity in kcal/mol. More negative means tighter predicted binding.">
      <span className="text-muted-foreground">Affinity</span>
      <span className="font-mono text-foreground tabular-nums">{value.toFixed(1)}</span>
    </span>
  );
}

/** Where the scored pose was docked (slice 002c). Hover for the box and run parameters. */
function BindingSite({ settings }: { settings: DockSettings | null }) {
  return (
    <p className="text-[11px] text-muted-foreground" title={dockSettingsDetail(settings)}>
      {bindingSiteLabel(settings)}
    </p>
  );
}

const RANKED = new Set<ResultsPhase>(["reasoning", "awaiting-approval", "expanding", "complete"]);

interface Props {
  drugs: Drug[];
  phase: ResultsPhase;
  readOnly: boolean;
  metrics: Record<string, DockMetrics>;
  statuses: Record<string, DockStatus>;
  selected: ReadonlySet<string>;
  focusedId?: string | null;
  onToggle?: (id: string) => void;
  onSelectAll?: () => void;
  onDeselectAll?: () => void;
  onFocus?: (id: string) => void;
}

/**
 * Candidate drugs, one two-line row each so every number stays visible at any panel width
 * (a wide table pushed the docking scores off-screen in a 25–50 % panel). Selection is open while
 * the run is `ready` (or finished and waiting for a next step) and locked while a round runs,
 * because a round submits a fixed batch to the docking service and later edits would not reach
 * it. After docking, drugs with a result are ranked by pose score; the rest follow in their
 * original order.
 */
export function DrugTable({ drugs, phase, readOnly, metrics, statuses, selected, focusedId, onToggle, onSelectAll, onDeselectAll, onFocus }: Props) {
  const locked = phase === "running" || phase === "reasoning" || phase === "expanding";
  const selectable = !readOnly && phase !== "loading";
  const hasMetrics = Object.keys(metrics).length > 0;
  const showStatus = !readOnly && Object.values(statuses).some((s) => s !== "idle");

  const ranked = hasMetrics && (RANKED.has(phase) || readOnly);
  const rows =
    ranked
      ? [...drugs].sort((a, b) => (metrics[b.id]?.poseScore ?? -1) - (metrics[a.id]?.poseScore ?? -1))
      : drugs;
  const allSelected = drugs.length > 0 && drugs.every((d) => selected.has(d.id));

  return (
    <div>
      {(selectable || hasMetrics) && (
        <div className="flex items-center gap-2.5 border-border border-b px-2 pb-2 text-[10px] text-muted-foreground uppercase tracking-wider">
          {selectable && (
            <input
              type="checkbox"
              aria-label="Select all drugs"
              className={CHECKBOX}
              checked={allSelected}
              disabled={locked}
              onChange={() => (allSelected ? onDeselectAll?.() : onSelectAll?.())}
            />
          )}
          <span className="min-w-0 flex-1 truncate normal-case tracking-normal">
            {selectable ? `${drugs.filter((d) => selected.has(d.id)).length} of ${drugs.length} selected` : `${drugs.length} drugs`}
            {ranked && " · ranked by pose score"}
          </span>
          {locked && (
            <span className="flex items-center gap-1 normal-case tracking-normal">
              <CentralIcon name="IconLock" className="size-3" />
              Locked
            </span>
          )}
        </div>
      )}
      <ul>
        {rows.map((d) => {
          const status = statuses[d.id] ?? "idle";
          const m = metrics[d.id];
          const focusable = !!onFocus && (status === "complete" || !!m);
          const tone =
            status === "running" ? "bg-primary/10" : focusedId === d.id ? "bg-primary/5" : focusable ? "cursor-pointer hover:bg-accent/50" : "";
          return (
            <li
              key={d.id}
              onClick={() => focusable && onFocus?.(d.id)}
              className={`flex items-start gap-2.5 border-border border-b px-2 py-2.5 text-xs transition-colors last:border-0 ${tone}`}
            >
              {selectable && (
                <input
                  type="checkbox"
                  aria-label={`Select ${d.name}`}
                  className={`${CHECKBOX} mt-0.5`}
                  checked={selected.has(d.id)}
                  disabled={locked}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => onToggle?.(d.id)}
                />
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {showStatus && (
                      <span className="inline-flex size-4 shrink-0 items-center justify-center">
                        <StatusIcon status={status} />
                      </span>
                    )}
                    <span className={`truncate font-medium ${status === "running" ? "text-primary" : "text-foreground"}`}>{d.name}</span>
                    {d.round > 1 && (
                      <span
                        className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-medium text-[9px] text-primary leading-none"
                        title={`Added in round ${d.round}`}
                      >
                        R{d.round}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {d.trialStatusForTargets && (
                      <span title={d.trialStatusForTargets} className="inline-flex text-amber-400">
                        <CentralIcon name="IconLab" aria-label="Trial note" className="size-3.5" />
                      </span>
                    )}
                    <StageBadge stage={d.stage} />
                  </div>
                </div>
                <p className="line-clamp-2 text-muted-foreground">{d.mechanism}</p>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                  <div className="flex flex-wrap gap-1">
                    {d.targetProteins.map((t) => (
                      <code key={t} className={`${CODE} text-primary`}>
                        {t}
                      </code>
                    ))}
                  </div>
                  {m && (
                    <div className="flex items-center gap-3 text-[11px]">
                      <PoseScore value={m.poseScore} />
                      {m.vinaAffinity != null && <Affinity value={m.vinaAffinity} />}
                    </div>
                  )}
                </div>
                {m && <BindingSite settings={m.settings} />}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function DrugTableSkeleton() {
  return (
    <div className="space-y-2.5" aria-busy="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="h-7 w-28 animate-pulse rounded bg-muted" />
          <div className="h-5 w-40 animate-pulse rounded bg-muted" />
          <div className="h-5 w-14 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
