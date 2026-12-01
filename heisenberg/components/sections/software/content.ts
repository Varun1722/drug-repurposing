/**
 * Verbatim content + typed data for the #software "Generate → Filter →
 * Shortlist" design-engine chart. Pulled 1:1 from
 * docs/specs/software.spec.md → Content / DOM Structure sections (live
 * `outerHTML`/`textContent` captures against https://ai.bio.xyz/, not
 * paraphrased). Kept as plain data (not fetched/CMS-driven) on purpose —
 * this is a one-off pixel clone of one specific page, not a reusable
 * component library.
 */

export type EngineId = "rfd" | "boltz" | "px";
export type FilterId = "g1" | "g2" | "g3" | "g4" | "g5" | "g6";
export type SelectionId = EngineId | FilterId;

export interface TextSegment {
  text: string;
  href?: string;
}

export type AccentColor = "green" | "blue" | "purple";

/**
 * The source's `--de-green`/`--de-blue`/`--de-purple` are confirmed
 * exact-hex duplicates of tokens this clone already exposes as
 * `--color-bios-green/blue/purple` (spec: Colors §CSS Custom Properties).
 * Rather than add `--de-*` aliases to the shared globals.css for values
 * already available under a different name, this component references
 * the clone's existing tokens/utilities directly — identical pixels, no
 * shared-file edits.
 */
export const ACCENT_VAR: Record<AccentColor, string> = {
  green: "--color-bios-green",
  blue: "--color-bios-blue",
  purple: "--color-bios-purple",
};
export const ACCENT_TEXT_CLASS: Record<AccentColor, string> = {
  green: "text-bios-green",
  blue: "text-bios-blue",
  purple: "text-bios-purple",
};
export const ACCENT_BG_CLASS: Record<AccentColor, string> = {
  green: "bg-bios-green",
  blue: "bg-bios-blue",
  purple: "bg-bios-purple",
};

export interface Engine {
  id: EngineId;
  /** Display name, e.g. "RFdiffusion3". */
  name: string;
  /** Right-aligned list tag / chart lane tag, e.g. "diffusion". */
  shortCode: string;
  /** One of the 3 fixed lane accent colors. */
  accentVar: AccentColor;
  /** `aria-label` on both the chart-overlay button and the list-row button. */
  isolateLabel: string;
  panel: {
    eyebrow: string;
    description: string;
    /** Only RFdiffusion3 links out on the live site. */
    href?: string;
  };
}

export interface FilterItem {
  id: FilterId;
  /** Chart axis label + filter-list name, e.g. "Structural". */
  axisLabel: string;
  /** Funnel count shown above the axis label, e.g. 50. */
  count: number;
  /** Right-aligned list tag / chart lane tag, e.g. "Boltz-2". */
  model: string;
  /** `aria-label` on both the chart-overlay button and the list-row button. */
  isolateLabel: string;
  panel: {
    heading: string;
    badge: string;
    /** Only Structural carries this extra callout line. */
    subtitle?: string;
    modelsTools: TextSegment[];
    keyMetrics: string;
    catches: string;
  };
}

const RESOURCE_HREFS = {
  rfdiffusion3: "https://index.bio.xyz/resources/rfdiffusion3",
  boltz: "https://index.bio.xyz/resources/boltz",
  esmfold: "https://index.bio.xyz/resources/esmfold",
  mmseqs2: "https://index.bio.xyz/resources/mmseqs2",
  foldseek: "https://index.bio.xyz/resources/foldseek",
} as const;

export const ENGINES: Engine[] = [
  {
    id: "rfd",
    name: "RFdiffusion3",
    shortCode: "diffusion",
    accentVar: "green",
    isolateLabel: "Isolate RFdiffusion3",
    panel: {
      eyebrow: "Generator · diffusion",
      description:
        "De novo backbone diffusion: explores structural space in parallel with other engines.",
      href: RESOURCE_HREFS.rfdiffusion3,
    },
  },
  {
    id: "boltz",
    name: "BoltzGen",
    shortCode: "generative",
    accentVar: "blue",
    isolateLabel: "Isolate BoltzGen",
    panel: {
      eyebrow: "Generator · generative",
      description:
        "Generative binder proposals conditioned on the resolved target structure.",
    },
  },
  {
    id: "px",
    name: "PXDesign",
    shortCode: "transformer",
    accentVar: "purple",
    isolateLabel: "Isolate PXDesign",
    panel: {
      eyebrow: "Generator · transformer",
      description:
        "Transformer-based design: sequence–structure co-design for peptide binders.",
    },
  },
];

/** Screen-reader-only copy for the ENGINES list rows — distinct phrasing from the panel. */
export const ENGINE_ROW_ARIA: Record<EngineId, string> = {
  rfd:
    "RFdiffusion3. De novo backbone diffusion: explores structural space in parallel with other engines.",
  boltz:
    "BoltzGen. Generative binder proposals conditioned on the resolved target structure.",
  px:
    "PXDesign. Transformer-based design: sequence–structure co-design for peptide binders.",
};

export const FILTERS: FilterItem[] = [
  {
    id: "g1",
    axisLabel: "Structural",
    count: 50,
    model: "Boltz-2",
    isolateLabel: "Isolate Structural filter",
    panel: {
      heading: "Structural confidence",
      badge: "GPU",
      subtitle: "ipSAE · primary gate",
      modelsTools: [{ text: "Boltz-2", href: RESOURCE_HREFS.boltz }],
      keyMetrics: "ipSAE (primary), iPTM, pLDDT, refold RMSD, PAE",
      catches: "Designs that don't fold or form a coherent interface.",
    },
  },
  {
    id: "g2",
    axisLabel: "Agreement",
    count: 31,
    model: "ESMFold2",
    isolateLabel: "Isolate Agreement filter",
    panel: {
      heading: "Cross-model agreement",
      badge: "GPU",
      modelsTools: [
        { text: "ESMFold2-Fast", href: RESOURCE_HREFS.esmfold },
        { text: " · 3-seed ensemble" },
      ],
      keyMetrics: "Interface RMSD vs Boltz-2 pose",
      catches:
        "Boltz-2 hallucinations: e.g. a GLP-1R binder placed +22Å away.",
    },
  },
  {
    id: "g3",
    axisLabel: "Physics",
    count: 22,
    model: "PRODIGY",
    isolateLabel: "Isolate Physics filter",
    panel: {
      heading: "Physics energetics",
      badge: "CPU",
      modelsTools: [{ text: "PRODIGY + FreeSASA" }],
      keyMetrics: "ΔG, buried ΔSASA, ΔG/ΔSASA",
      catches: "Shallow, nonspecific interfaces with no driving force.",
    },
  },
  {
    id: "g4",
    axisLabel: "Selectivity",
    count: 16,
    model: "Boltz-2 ×8",
    isolateLabel: "Isolate Selectivity filter",
    panel: {
      heading: "Selectivity",
      badge: "GPU",
      modelsTools: [
        { text: "Boltz-2", href: RESOURCE_HREFS.boltz },
        { text: " × 8 paralogs (" },
        { text: "mmseqs2", href: RESOURCE_HREFS.mmseqs2 },
        { text: " + " },
        { text: "Foldseek", href: RESOURCE_HREFS.foldseek },
        { text: ", 398-GPCR DB)" },
      ],
      keyMetrics: "Δ-ipSAE ≥ 0",
      catches: "Binders that hit the whole receptor family.",
    },
  },
  {
    id: "g5",
    axisLabel: "Dynamics",
    count: 12,
    model: "MD",
    isolateLabel: "Isolate Dynamics filter",
    panel: {
      heading: "MD simulation",
      badge: "GPU · HEAVY",
      modelsTools: [{ text: "Dynamic physics · membrane-embedded" }],
      keyMetrics: "Complex stability over time",
      catches:
        "Complexes that look right statically but fall apart dynamically.",
    },
  },
  {
    id: "g6",
    axisLabel: "Developability",
    count: 10,
    model: "ADMET",
    isolateLabel: "Isolate Developability filter",
    panel: {
      heading: "ADMET / developability",
      badge: "CPU · LIGHT",
      modelsTools: [
        {
          text:
            "Solubility · aggregation · half-life · immunogenicity · protease stability",
        },
      ],
      keyMetrics: "Per-property developability flags",
      catches: "Peptides that don't survive the body.",
    },
  },
];

/** Screen-reader-only copy for the FILTERS list rows — distinct phrasing from the panel. */
export const FILTER_ROW_ARIA: Record<FilterId, string> = {
  g1:
    "Structural · Boltz-2. ipSAE gate: folds must be coherent and interfaces plausible. Catches: won't fold.",
  g2:
    "Agreement · ESMFold2. Cross-model check: disagreement flags poses Boltz-2 invents. Catches: hallucinations.",
  g3:
    "Physics · PRODIGY. Buried surface and ΔG: shallow contacts drop here. Catches: weak interface.",
  g4:
    "Selectivity · Boltz-2 ×8. Family-wide Δ-ipSAE margin against the target's paralogs, reported per design. Catches: binds everything.",
  g5:
    "Dynamics · MD. Membrane-embedded stability over time: survivors only. Catches: falls apart.",
  g6:
    "Developability · ADMET. Solubility, aggregation, immunogenicity: body-ready candidates. Catches: undruggable.",
};

/** Idle / mount default, shown before any interaction and between autoplay cycles. */
export const OVERVIEW_CONTENT = {
  eyebrow: "The design engine",
  tagline: "Generate → 6 orthogonal filters → shortlist → wet lab",
  paragraph:
    "The core gate follows the Overath architecture: one DL confidence metric plus one orthogonal physicochemical descriptor, with cross-model agreement as the false-positive filter. Filters 1–4 are the fast core (<1 hr, <$7, mostly CPU). MD and ADMET are deeper validation that runs on the survivors.",
  hint: "Select an engine or filter for detail.",
};

export const CHART_HEADER = {
  legend: "GENERATE → FILTER → SHORTLIST",
  counter: "100 → 10",
};

export const CHART_AXIS_LABELS = {
  engines: "engines",
  filters: "filters",
  shortlist: "shortlist",
};

export const CHART_LEGEND = {
  passes: "passes",
  rejected: "rejected",
  engineLanes: "engine lanes",
};

/** Autoplay / list order — matches DOM order used for the 9 real hit-targets. */
export const SELECTION_ORDER: SelectionId[] = [
  "rfd",
  "boltz",
  "px",
  "g1",
  "g2",
  "g3",
  "g4",
  "g5",
  "g6",
];

export function isEngineId(id: SelectionId | null): id is EngineId {
  return id === "rfd" || id === "boltz" || id === "px";
}

export function findEngine(id: SelectionId | null): Engine | undefined {
  return ENGINES.find((e) => e.id === id);
}

export function findFilter(id: SelectionId | null): FilterItem | undefined {
  return FILTERS.find((f) => f.id === id);
}
