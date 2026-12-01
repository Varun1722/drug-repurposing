import { DescriptionPanel } from "./DescriptionPanel";
import { EngineFilterList, type ListRow } from "./EngineFilterList";
import { MobileOverviewCard } from "./MobileOverviewCard";
import {
  ENGINE_ROW_ARIA,
  ENGINES,
  FILTER_ROW_ARIA,
  FILTERS,
  type SelectionId,
} from "./content";

const ENGINE_ROWS: ListRow[] = ENGINES.map((e) => ({
  id: e.id,
  primary: e.name,
  secondary: e.shortCode,
  rowAriaLabel: ENGINE_ROW_ARIA[e.id],
  accent: e.accentVar,
}));

const FILTER_ROWS: ListRow[] = FILTERS.map((f) => ({
  id: f.id,
  primary: f.axisLabel,
  secondary: f.model,
  rowAriaLabel: FILTER_ROW_ARIA[f.id],
}));

/**
 * Two-column detail explorer below the chart (spec: Layout §"Two-column
 * detail explorer"). Asymmetric columns (1fr / 1.1fr, NOT an even split) —
 * confirmed by measurement (647.6px vs 712.4px @1440).
 */
export function Explorer({
  selected,
  onSelect,
}: {
  selected: SelectionId | null;
  onSelect: (id: SelectionId) => void;
}) {
  return (
    <div className="grid gap-y-10 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:items-stretch tablet:gap-x-12 tablet:gap-y-0">
      <div className="flex flex-col gap-4 tablet:gap-6">
        <MobileOverviewCard />
        <EngineFilterList
          title="ENGINES"
          variant="engine"
          rows={ENGINE_ROWS}
          selected={selected}
          onSelect={onSelect}
        />
        <EngineFilterList
          title="FILTERS"
          variant="filter"
          rows={FILTER_ROWS}
          selected={selected}
          onSelect={onSelect}
        />
      </div>
      <DescriptionPanel selected={selected} />
    </div>
  );
}
