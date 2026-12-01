import type { Stage } from "./content";

const CARD_BASE =
  "relative flex h-full w-full min-w-0 flex-col gap-1.5 rounded-md border px-3 py-3 text-left transition-colors duration-150 hover:border-[color:var(--pl-border-strong)] phone:px-3.5 phone:py-3 tablet:gap-1.5 tablet:px-2.5 tablet:py-2.5";

/**
 * One stage card of the desktop flow. A static <div> (not a button/link):
 * the only interaction is the border fading to `--pl-border-strong` on
 * hover. In-loop cards start with a transparent border (the dashed outline
 * around them is painted by the canvas, not by CSS).
 */
export function StageCard({ n, label, phase }: Stage) {
  const inLoop = phase === "loop";
  return (
    <div className="relative min-w-0 flex-1">
      <div
        className={
          inLoop
            ? `${CARD_BASE} border-transparent bg-transparent`
            : `${CARD_BASE} border-[color:var(--pl-border)] bg-[var(--pl-bg)]`
        }
      >
        <span
          className={
            inLoop
              ? "font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-green)]"
              : "font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]"
          }
        >
          {n}
        </span>
        <span className="text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs">
          {label}
        </span>
      </div>
    </div>
  );
}
