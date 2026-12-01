import {
  ENGINE_Y_PCT,
  FILTER_X_PCT,
  GROUP_DIVIDER_X_PCT,
} from "./chartGeometry";
import {
  ACCENT_BG_CLASS,
  ACCENT_TEXT_CLASS,
  CHART_AXIS_LABELS,
  CHART_LEGEND,
  ENGINES,
  FILTERS,
  isEngineId,
  type SelectionId,
} from "./content";

/**
 * pointer-events-none text/number/legend layer, painted above the canvas
 * and the (z-10) hit-target buttons but inert to the pointer (spec:
 * Components §"Critical architecture point" — all text/numbers/dots are
 * HTML, not canvas-drawn).
 *
 * The WHOLE layer is `hidden tablet:block` — confirmed by the spec's own
 * Layout section ("the third [legend item] ... though moot below 800px
 * since the whole overlay is hidden anyway") and Anti-pattern #4 ("no
 * engine/filter labels are even present" on mobile). Below 800px the
 * chart is bare canvas animation only — this also sidesteps the label
 * crowding a 6-column axis would otherwise hit at 390px.
 */
export function ChartOverlay({ selected }: { selected: SelectionId | null }) {
  const selectedEngineIdx = isEngineId(selected)
    ? ENGINES.findIndex((e) => e.id === selected)
    : -1;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 hidden font-mono uppercase tablet:block"
    >
      {/* Column corner labels */}
      <div
        className="absolute left-3 top-[6%] text-[11px] leading-[16.5px] tracking-[1.32px] text-bios-muted"
      >
        {CHART_AXIS_LABELS.engines}
      </div>
      <div
        className="absolute top-[6%] text-[11px] leading-[16.5px] tracking-[1.32px] text-bios-muted"
        style={{ left: "19.5%" }}
      >
        {CHART_AXIS_LABELS.filters}
      </div>
      <div className="absolute right-3 top-[6%] text-[11px] leading-[16.5px] tracking-[1.32px] text-bios-green tablet:right-4">
        {CHART_AXIS_LABELS.shortlist}
      </div>

      {/* Engine lane labels + glow dots */}
      <>
        {ENGINES.map((engine, i) => {
          const isActive = i === selectedEngineIdx;
          const dimmed = selectedEngineIdx !== -1 && !isActive;
          return (
            <div
              key={engine.id}
              className="absolute left-3 flex w-[98px] -translate-y-1/2 items-center gap-1.5"
              style={{ top: `${ENGINE_Y_PCT[i] * 100}%` }}
            >
              <span
                className={`size-1.5 rounded-full ${ACCENT_BG_CLASS[engine.accentVar]}`}
                style={{
                  boxShadow: isActive
                    ? `0 0 6px 0 var(${
                        engine.accentVar === "green"
                          ? "--color-bios-green"
                          : engine.accentVar === "blue"
                            ? "--color-bios-blue"
                            : "--color-bios-purple"
                      })`
                    : undefined,
                  opacity: dimmed ? 0.35 : 1,
                }}
              />
              <span
                className={`text-[10px] leading-[15px] tracking-[1.32px] ${
                  isActive
                    ? ACCENT_TEXT_CLASS[engine.accentVar]
                    : "text-bios-muted"
                }`}
                style={{ opacity: dimmed ? 0.35 : 1 }}
              >
                {engine.name}
              </span>
            </div>
          );
        })}
      </>

      {/* Filter checkpoints: divider + count + axis label */}
      {FILTERS.map((filter, i) => {
        const isSelected = filter.id === selected;
        const countIsGreen = i === 0 || i === FILTERS.length - 1 || isSelected;
        const isLastAxisCount = i === FILTERS.length - 1;
        return (
          <div
            key={filter.id}
            className="absolute top-[44%] -translate-x-1/2 text-center"
            style={{ left: `${FILTER_X_PCT[i]}%` }}
          >
            <p
              className={`tabular-nums text-[13px] tracking-[1.32px] ${
                isLastAxisCount ? "leading-[19.5px]" : "leading-none"
              } ${countIsGreen ? "text-bios-green" : "text-bios-fg"}`}
            >
              {filter.count}
            </p>
            <p
              className={`mt-1 text-[10px] leading-[12.5px] tracking-[1.32px] ${
                isSelected ? "text-bios-fg" : "text-bios-muted"
              }`}
            >
              {filter.axisLabel}
            </p>
          </div>
        );
      })}

      {/* Dashed group divider: separates the fast-core filters (1-4) from the deeper-validation pair (5-6) — spec-confirmed exact position, coincides with Selectivity's own x. */}
      <div
        className="absolute top-[10%] h-[38%] border-l border-dashed border-[var(--de-border)]"
        style={{ left: `${GROUP_DIVIDER_X_PCT}%` }}
      />

      {/* Shortlist convergence glyph + badge */}
      <div
        className="absolute right-3 flex -translate-y-1/2 flex-col items-end gap-0.5 tablet:right-4"
        style={{ top: `${ENGINE_Y_PCT[1] * 100}%` }}
      >
        <div className="h-px w-4 bg-bios-green" />
        <div className="h-px w-[11px] bg-bios-green opacity-60" />
        <div className="h-px w-1.5 bg-bios-green opacity-30" />
        <p className="mt-1 text-[13px] leading-[19.5px] tracking-[1.32px] text-bios-green tabular-nums">
          10
        </p>
      </div>

      {/* Legend */}
      <div className="absolute bottom-2 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 tablet:left-4">
        <span className="inline-flex items-center gap-1 text-[10px] leading-[15px] tracking-[0.8px] text-bios-muted">
          <span className="size-1 rounded-full bg-bios-green" />
          {CHART_LEGEND.passes}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] leading-[15px] tracking-[0.8px] text-bios-muted">
          <span className="h-4 w-px bg-[var(--de-reject)]" />
          {CHART_LEGEND.rejected}
        </span>
        <span className="hidden items-center gap-1 text-[10px] leading-[15px] tracking-[0.8px] text-bios-muted tablet:inline-flex">
          <span className="flex items-center">
            <span className="size-1 rounded-full bg-bios-blue" />
            <span className="-ml-0.5 size-1 rounded-full bg-bios-purple" />
          </span>
          {CHART_LEGEND.engineLanes}
        </span>
      </div>
    </div>
  );
}
