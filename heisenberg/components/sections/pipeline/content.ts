/**
 * Verbatim copy for the Pipeline section (docs/specs/pipeline.spec.md,
 * "Content (verbatim)"). The nine stage names render twice — once in the
 * `<800px` list and once in the `>=800px` flow.
 */

export const TITLE = "From prompt to vial, one pipeline";
export const SUBTITLE = "Nine stages, learning from every run.";

/** `pre` = before the iterative loop (yellow numerals), `loop` = inside it (green). */
export type StagePhase = "pre" | "loop";

export interface Stage {
  n: string;
  label: string;
  phase: StagePhase;
}

export const STAGES: readonly Stage[] = [
  { n: "01", label: "Target definition", phase: "pre" },
  { n: "02", label: "Data retrieval", phase: "pre" },
  { n: "03", label: "Annotation", phase: "pre" },
  { n: "04", label: "Binder generation", phase: "loop" },
  { n: "05", label: "Scoring & filtering", phase: "loop" },
  { n: "06", label: "Validation", phase: "loop" },
  { n: "07", label: "Candidate selection", phase: "loop" },
  { n: "08", label: "Wet-lab synthesis", phase: "loop" },
  { n: "09", label: "Feedback loop", phase: "loop" },
] as const;

export const PRE_LOOP_STAGES: readonly Stage[] = STAGES.filter(
  (s) => s.phase === "pre",
);
export const LOOP_STAGES: readonly Stage[] = STAGES.filter(
  (s) => s.phase === "loop",
);

/** DOM text is lowercase; the label is uppercased with CSS (`uppercase`). */
export const LOOP_LABEL = "iterative loop";
