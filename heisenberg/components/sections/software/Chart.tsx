import { ChartCanvas } from "./ChartCanvas";
import { ChartHitTargets } from "./ChartHitTargets";
import { ChartOverlay } from "./ChartOverlay";
import { CHART_HEADER, type SelectionId } from "./content";

/**
 * The chart card: header row + the 3-layer relative box (canvas -> z-10
 * hit-targets -> pointer-events-none text overlay), per spec: Layout
 * §"Chart block" / Components §"Critical architecture point".
 */
export function Chart({
  selected,
  onSelect,
}: {
  selected: SelectionId | null;
  onSelect: (id: SelectionId) => void;
}) {
  return (
    <div className="rounded-[6px] border border-[var(--de-border)] p-4 tablet:p-5">
      <div className="mb-4 flex flex-col items-start gap-1 tablet:flex-row tablet:items-baseline tablet:justify-between tablet:gap-4">
        <span className="font-mono text-[12px] leading-[18px] tracking-[1.68px] uppercase text-bios-muted">
          {CHART_HEADER.legend}
        </span>
        <span className="font-mono text-[12px] leading-[18px] tracking-[1.68px] uppercase text-bios-muted">
          {CHART_HEADER.counter}
        </span>
      </div>
      <div className="relative -mx-1 h-[min(300px,46vw)] min-h-[220px] pointer-events-none tablet:h-[min(360px,40vw)] tablet:min-h-[260px] tablet:pointer-events-auto">
        <ChartCanvas selected={selected} />
        <ChartHitTargets onSelect={onSelect} />
        <ChartOverlay selected={selected} />
      </div>
    </div>
  );
}
