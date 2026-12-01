// Saved docking scores, read under their scientific names (slice 002a).
//
// GNINA's CNN pose score (0 to 1) was saved as `confidence`: in the docking_results column and in
// runs.summary.top[]. It is not a confidence in anything. The column keeps its old name until the
// storage change in 002b, so every saved score is read through here and nothing else in the app has
// to know the old name. New summaries are written as `poseScore`; old ones are read the same way.

import type { RunSummary } from "./db-schema"

/** What a screen needs from one saved docking row. A missing affinity is null, never 0. */
export interface SavedScores {
  poseScore: number
  /** Vina affinity of the best pose, kcal/mol (more negative = tighter predicted binding). */
  affinity: number | null
}

/** A saved docking row as GET /api/runs/[id] returns it. `confidence` is the stored name of the pose score. */
export function readSavedScores(row: { confidence: number; affinity?: number | null }): SavedScores {
  return { poseScore: row.confidence, affinity: row.affinity ?? null }
}

/** The run's summary with every `top` entry under `poseScore`. An entry with neither name is left out. */
export function readSummary(summary: RunSummary): RunSummary {
  if (!summary.top) return summary
  return {
    ...summary,
    top: summary.top.flatMap(({ drug, protein, poseScore, confidence }) => {
      const score = poseScore ?? confidence
      return score === undefined ? [] : [{ drug, protein, poseScore: score }]
    }),
  }
}
