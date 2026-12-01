import { STAGES } from "./content";

const ROW_BASE =
  "flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0";

/**
 * `<800px` rendering of the nine stages: a plain vertical list. Rows 04-09
 * (the iterative loop) are full-bleed green-tinted (`-mx-3 px-3`, matching
 * the panel padding so the tint ends at the panel's inner border edge).
 * No arrows, no dashed loop box, no canvas at this size.
 */
export function MobileStageList() {
  return (
    <div className="p-3 phone:p-4 tablet:hidden">
      <ul className="flex flex-col">
        {STAGES.map((stage) => {
          const inLoop = stage.phase === "loop";
          return (
            <li
              key={stage.n}
              className={
                inLoop
                  ? `${ROW_BASE} -mx-3 bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))] px-3 phone:-mx-4 phone:px-4`
                  : ROW_BASE
              }
            >
              <span
                className={
                  inLoop
                    ? "w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-green)]"
                    : "w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]"
                }
              >
                {stage.n}
              </span>
              <span className="text-sm font-light leading-snug text-[var(--pl-fg)]">
                {stage.label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
