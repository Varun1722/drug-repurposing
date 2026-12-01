import type { Milestone } from "./content";
import { tooltipPlacement } from "./geometry";

/**
 * Plain positioned `span`s (not a Radix tooltip): shown only for the single
 * "current" year, hidden below 800px, `pointer-events-none`.
 */
export function MarkerTooltip({ milestone }: { milestone: Milestone }) {
  const { h, v, ah, av } = tooltipPlacement(milestone.col, milestone.level);
  return (
    <span
      className={`pointer-events-none absolute z-30 hidden tablet:block ${h} ${v}`}
    >
      <span className="flex max-w-[min(260px,calc(100vw-1.5rem))] flex-col gap-1 whitespace-normal rounded-[5px] border border-[color:var(--sci-border)] bg-[var(--sci-panel)] px-3 py-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] tablet:max-w-none tablet:whitespace-nowrap">
        <span className="flex items-baseline gap-2 font-mono text-body">
          <span className="text-[#ff8a3d]">{milestone.year}</span>
          <span className="text-[var(--sci-fg)]">{milestone.label}</span>
        </span>
        <span className="text-body text-[var(--sci-fg-muted)]">
          {milestone.chartDetail}
        </span>
      </span>
      <span
        className={`absolute size-1.5 rotate-45 border-[color:var(--sci-border)] bg-[var(--sci-panel)] ${ah} ${av}`}
      />
    </span>
  );
}
