import type { CSSProperties } from "react";
import type { Milestone } from "./content";
import { markerX, markerY } from "./geometry";
import { MarkerTooltip } from "./MarkerTooltip";

type Props = {
  milestone: Milestone;
  index: number;
  /** year === displayed year (hover ?? selected ?? autoplay) */
  isActive: boolean;
  isSelected: boolean;
  /** col > selected column */
  isFuture: boolean;
  onHover: (year: string | null) => void;
  onSelect: (year: string) => void;
};

/**
 * One year marker: 9x9 dot + (current year only) tooltip + 45x45 hit button.
 * DOM order is dot, tooltip?, button. Hover is mouse-only (touch pointers
 * never preview); focus does not show the tooltip.
 */
export function Marker({
  milestone,
  index,
  isActive,
  isSelected,
  isFuture,
  onHover,
  onSelect,
}: Props) {
  const { year, label, col, level } = milestone;
  const x = markerX(col);
  const y = markerY(level);

  const dotClass = [
    "sci-key-dot block h-[9px] w-[9px] rounded-full transition-[background,box-shadow,opacity] duration-150",
    isActive && "is-active",
    isSelected && "is-selected",
    isFuture && "is-future",
  ]
    .filter(Boolean)
    .join(" ");

  const dotStyle = {
    animationDelay: `${(0.2 + (x / 100) * 0.9).toFixed(2)}s`,
    "--pulse-delay": `${(0.2 * index).toFixed(2)}s`,
  } as CSSProperties;

  return (
    <div
      className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
      style={{
        left: `clamp(22px, ${x}%, calc(100% - 22px))`,
        top: `${y}%`,
      }}
    >
      <span className={dotClass} style={dotStyle} />
      {isActive ? <MarkerTooltip milestone={milestone} /> : null}
      <button
        type="button"
        data-milestone={year}
        aria-pressed={isSelected}
        aria-label={
          isSelected
            ? `${year}: ${label}. Showing this moment; activate to return to present.`
            : `${year}: ${label}. Activate to travel to this moment.`
        }
        className="sci-key-hit absolute inset-[-18px] cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") onHover(year);
        }}
        onPointerLeave={() => onHover(null)}
        onClick={() => onSelect(year)}
      />
    </div>
  );
}
