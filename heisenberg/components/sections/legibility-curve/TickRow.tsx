import { MILESTONES } from "./content";
import { markerX } from "./geometry";

type Props = {
  /** displayed year */
  current: string | null;
  /** columns strictly greater than this are "future" (90 = none) */
  revealCol: number;
};

/** Year labels under the chart (>= 800px only; not clamped, not clickable). */
export function TickRow({ current, revealCol }: Props) {
  return (
    <div className="relative mt-3 hidden h-5 tablet:block" aria-hidden="true">
      {MILESTONES.map((m) => {
        const state =
          m.year === current
            ? "text-[#ff8a3d]"
            : m.col > revealCol
              ? "text-[var(--sci-fg-muted)] opacity-25"
              : "text-[var(--sci-fg-muted)] opacity-60";
        return (
          <span
            key={m.year}
            className={`absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 ${state}`}
            style={{ left: `${markerX(m.col)}%` }}
          >
            {m.year}
          </span>
        );
      })}
    </div>
  );
}
