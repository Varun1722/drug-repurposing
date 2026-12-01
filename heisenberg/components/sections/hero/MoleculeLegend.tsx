/**
 * Key for the HeroMolecule layer: what the ribbons and the ball-and-stick
 * stand for. Colours must stay in sync with CHAIN_A / CHAIN_B / LIGAND_CARBON
 * in HeroMolecule.tsx. Server component; purely presentational, so it takes no
 * pointer events. Visibility is driven from hero.css (`:has(...[data-ready])`)
 * so it only appears once the molecule has actually loaded, and it is hidden
 * below 768px, where the molecule itself doesn't mount.
 */

const ITEMS = [
  {
    kind: "ribbon" as const,
    color: "#8edc87",
    label: "Chain A",
    detail: "HIV-1 protease",
  },
  {
    kind: "ribbon" as const,
    color: "#42a8d4",
    label: "Chain B",
    detail: "HIV-1 protease",
  },
  {
    kind: "ligand" as const,
    color: "#f59e0b",
    label: "Indinavir",
    detail: "bound drug (ball & stick)",
  },
];

export function MoleculeLegend() {
  return (
    <div
      className="hero-molecule-legend pointer-events-none absolute right-3 top-[58px] hidden flex-col items-start gap-2 min-[768px]:flex tablet:right-8 lg:right-4"
      aria-hidden="true"
    >
      <p className="font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]">
        PDB 1HSG · HIV-1 protease + indinavir
      </p>
      <ul className="flex flex-col gap-1.5">
        {ITEMS.map((item) => (
          <li
            key={item.label}
            className="flex items-center gap-3 font-mono text-label-mono uppercase text-[var(--glass-stage-fg)]"
          >
            {item.kind === "ribbon" ? (
              // Ribbon swatch: a short rounded band, like the cartoon.
              <span
                className="block h-[6px] w-6 rounded-full"
                style={{ backgroundColor: item.color, opacity: 0.85 }}
              />
            ) : (
              // Ball-and-stick swatch: two atoms joined by a bond.
              <svg width="24" height="10" viewBox="0 0 24 10" fill="none">
                <line
                  x1="5"
                  y1="5"
                  x2="19"
                  y2="5"
                  stroke={item.color}
                  strokeWidth="2"
                />
                <circle cx="5" cy="5" r="3.5" fill={item.color} />
                <circle cx="19" cy="5" r="3.5" fill={item.color} />
              </svg>
            )}
            <span>
              {item.label}
              <span className="text-[var(--glass-stage-muted)]">
                {" "}
                — {item.detail}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
