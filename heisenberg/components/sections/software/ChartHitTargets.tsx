import { ENGINE_Y_PCT, FILTER_X_PCT } from "./chartGeometry";
import { ENGINES, FILTERS, type SelectionId } from "./content";

/**
 * The 9 real, invisible click targets layered over the canvas (spec:
 * Layout/Components §"Hit-target overlay") — a separate DOM layer from the
 * canvas, not canvas hit-testing. `hidden tablet:block`: click-isolate is
 * desktop/tablet-only, matching the chart's own
 * `pointer-events-none …tablet:pointer-events-auto` gate below 800px.
 *
 * No hover state exists on these live (spec confirmed: full class list has
 * no `hover:` utility, only `focus-visible:ring-2`) — none is added here.
 */
const RING_CLASSES =
  "outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-bios-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bios-ink)]";

export function ChartHitTargets({
  onSelect,
}: {
  onSelect: (id: SelectionId) => void;
}) {
  return (
    <div className="absolute inset-0 z-10 hidden select-none tablet:block">
      {ENGINES.map((engine, i) => (
        <button
          key={engine.id}
          type="button"
          aria-label={engine.isolateLabel}
          data-de-select={engine.id}
          onClick={() => onSelect(engine.id)}
          className={`absolute left-0 h-[50px] w-[130px] -translate-y-1/2 cursor-pointer rounded-md bg-transparent ${RING_CLASSES}`}
          style={{ top: `${ENGINE_Y_PCT[i] * 100}%` }}
        />
      ))}
      {FILTERS.map((filter, i) => (
        <button
          key={filter.id}
          type="button"
          aria-label={filter.isolateLabel}
          data-de-select={filter.id}
          onClick={() => onSelect(filter.id)}
          className={`absolute top-[12%] bottom-[18%] w-10 -translate-x-1/2 cursor-pointer rounded-md bg-transparent ${RING_CLASSES}`}
          style={{ left: `${FILTER_X_PCT[i]}%` }}
        />
      ))}
    </div>
  );
}
