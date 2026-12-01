import { OverviewContent } from "./DescriptionPanel";

/**
 * Below the 800px `tablet` breakpoint the chart, ENGINES/FILTERS lists,
 * and the desktop description panel are all removed from layout — replaced
 * by this one static card. Confirmed live (spec: Cross-Agent Correction
 * #7 / Layout Anti-pattern #6): its content is byte-identical across a
 * 14s idle wait, so it always shows the Overview template, never mirrors
 * chart selection (nothing is even clickable on mobile to select).
 */
export function MobileOverviewCard() {
  return (
    <div className="rounded-[6px] border border-[var(--de-border)] p-4 tablet:hidden">
      <OverviewContent />
    </div>
  );
}
