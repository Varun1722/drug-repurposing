import { MILESTONES } from "./content";

type Props = {
  current: string | null;
  onHover: (year: string | null) => void;
};

/**
 * Caption region, state A (nothing selected): a `ul` with exactly one `li`
 * for the displayed year (empty before the first activation, so SSR keeps the
 * `min-h-12` height). Hovering the row hovers that year.
 */
export function MomentList({ current, onHover }: Props) {
  const m = current === null ? undefined : MILESTONES.find((x) => x.year === current);
  return (
    <div className="max-w-xl">
      <ul className="flex flex-col gap-2 ">
        {m ? (
          <li
            className="flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100"
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") onHover(m.year);
            }}
            onPointerLeave={() => onHover(null)}
          >
            <span className="w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]">
              {m.year}
            </span>
            <span className="flex flex-1 flex-wrap items-baseline gap-x-2">
              <span className="transition-colors duration-150 text-[var(--ml-fg)]">
                {m.label}
              </span>
              <span className="text-body text-[var(--ml-fg-muted)]">
                {m.listDetail}
              </span>
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
