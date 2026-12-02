// Docking scores read under their scientific names (slices 002a and 002b).
//
// GNINA gives each pose three numbers: a CNN pose score (0 to 1), a CNN affinity and a Vina-style
// affinity (services/docking/gnina_worker.py says what each one measures). Until 002b they were called
// `confidence` and `confidenceRaw`, the CNN affinity was thrown away, and a number GNINA did not write
// became 0. Old names still exist in three places that cannot change in the same instant:
//   - rows saved before migration 0004 (`confidence`, `affinity` columns), and the rollout window in
//     which a web build from before it still writes only those;
//   - runs.summary.top[] saved as `confidence`;
//   - events from a worker that was not yet redeployed (`confidenceScore`, `confidenceRaw`).
// Every one of them is read through this file and nothing else in the app has to know an old name.
// An absent number is null, never 0.

import type { RunSummary } from "./db-schema"
import type { DockingResult, DockJobEvent, DockStatusResponse } from "./types"

/** What a screen needs from one saved docking row. */
export interface SavedScores {
  poseScore: number
  cnnAffinity: number | null
  vinaAffinity: number | null
}

/**
 * A saved docking row as GET /api/runs/[id] returns it. The first three fields are the real names; the
 * last two are the legacy columns, which hold the same numbers for the pose score and the Vina affinity.
 */
export interface StoredScores {
  poseScore?: number | null
  cnnAffinity?: number | null
  vinaAffinity?: number | null
  confidence: number
  affinity?: number | null
}

/** The row's scores: the real columns when they are filled in, otherwise the legacy ones. */
export function readSavedScores(row: StoredScores): SavedScores {
  return {
    poseScore: row.poseScore ?? row.confidence,
    cnnAffinity: row.cnnAffinity ?? null,
    vinaAffinity: row.vinaAffinity ?? row.affinity ?? null,
  }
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

/**
 * One docking result as a producer sent it: the worker in an event, or a browser tab in a request body.
 * It has the real names, or the pre-002b ones, or a mix.
 */
export type WorkerResult = Omit<DockingResult, "poseScore" | "cnnAffinity" | "vinaAffinity"> & {
  poseScore?: number | null
  cnnAffinity?: number | null
  vinaAffinity?: number | null
  confidenceScore?: number | null
  confidenceRaw?: number | null
}

/** A status response as the worker sends it: like DockStatusResponse, but its results may use the old names. */
export type RawDockStatus = Omit<DockStatusResponse, "events"> & {
  events: (
    | Exclude<DockJobEvent, { type: "target_complete" | "complete" }>
    | { type: "target_complete"; protein: string; results: WorkerResult[] }
    | { type: "complete"; allResults: WorkerResult[] }
  )[]
}

/**
 * Docking results under the real names. A result with no pose score, under either name, is left out
 * rather than given one: the pose score is what the results are ranked by. A page opened before this
 * change still sends the old names in its requests, so the routes read their bodies through this too.
 */
export function readDockingResults(results: WorkerResult[]): DockingResult[] {
  return results.flatMap(({ confidenceScore, confidenceRaw, ...result }) => {
    const poseScore = result.poseScore ?? confidenceScore
    if (poseScore === undefined || poseScore === null) return []
    return [
      {
        ...result,
        poseScore,
        cnnAffinity: result.cnnAffinity ?? null,
        vinaAffinity: result.vinaAffinity ?? confidenceRaw ?? null,
      },
    ]
  })
}

/** A worker status response with every result under the real names, whichever worker version sent it. */
export function readDockStatus(raw: RawDockStatus): DockStatusResponse {
  return {
    ...raw,
    events: raw.events.map((event): DockJobEvent => {
      if (event.type === "target_complete") return { ...event, results: readDockingResults(event.results) }
      if (event.type === "complete") return { ...event, allResults: readDockingResults(event.allResults) }
      return event
    }),
  }
}
