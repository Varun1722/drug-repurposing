import {
  Database,
  SquareDashedMousePointer,
  Target,
  Video,
  type LucideIcon,
} from "lucide-react";

/**
 * Verbatim copy + data for the "More useful tools for scientists" section
 * (docs/specs/more-tools.spec.md). DOM text is authored exactly as in the
 * source: stat labels lowercase and tile eyebrows capitalised — both render
 * UPPERCASE through the CSS `uppercase` class, never through the strings.
 */
export const TITLE = "More useful tools for scientists";

export const INTRO =
  "Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis.";

export const COMMAND = "bios design --target GLP1R --n 100";

export const STATS = [
  { value: "100", label: "designs" },
  { value: "3", label: "engines" },
  { value: "6", label: "filters" },
  { value: "~35", label: "min" },
  { value: "$8", label: "compute" },
] as const;

export type Tool = {
  eyebrow: string;
  title: string;
  icon: LucideIcon;
  /** Any CSS colour; used for the icon stroke and (22% mixed with #000) the chip fill. */
  color: string;
};

export const TOOLS: readonly Tool[] = [
  {
    eyebrow: "Retrieve",
    title: "Bioinformatic Databases",
    icon: Database,
    color: "var(--de-blue)",
  },
  {
    eyebrow: "Segment",
    title: "Segment Anything",
    icon: SquareDashedMousePointer,
    color: "var(--de-purple)",
  },
  {
    eyebrow: "Track",
    title: "Track Video",
    icon: Video,
    color: "var(--de-green)",
  },
  {
    eyebrow: "Analyze",
    title: "Target Analysis",
    icon: Target,
    // Literal hex in the source (`--de-amber` is undefined there); NOT
    // --color-bios-amber (#f59e0b).
    color: "#e0a44b",
  },
];

export const LINK = {
  label: "Open Science Index",
  href: "https://index.bio.xyz",
} as const;
