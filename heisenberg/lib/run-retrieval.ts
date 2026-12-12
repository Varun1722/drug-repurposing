// The only callers of searchTrials (010a) and traceLiterature (010b) inside a run (slice 010c1). Each refuses a disease
// the Gate B guard refuses before anything is sent, reads the run's halt (cancel, deadline, budget, approval) before
// every attempt, and a trace discovers only through the gated Exa call: no live retrieval in a run skips these.

import { assert } from "./assert"
import { searchTrials, TRIAL_ATTEMPTS_MAX, TRIAL_STUDIES_MAX, type SearchDeps, type TrialCapture, type TrialSearchOptions } from "./ctgov"
import type { Db } from "./db"
import { CEILINGS, DOSSIER_CTGOV_ATTEMPTS_MAX, DOSSIER_PUBMED_ATTEMPTS_MAX, DOSSIER_TRACES_PER_CANDIDATE } from "./estimates"
import { exaDiscover } from "./exa"
import { requireRunPurpose } from "./gate-b-guard"
import { LIT_ATTEMPTS_MAX, LIT_RECORDS_MAX, LIT_REQUESTS_MAX, LIT_SEARCH_IDS_MAX, traceLiterature, type LiteratureCapture, type LiteratureOptions, type TraceDeps } from "./pubmed"
import { isRunId } from "./runs"
import { readRunHalt } from "./spend"

/** Id pages a dossier's trial search reads (010c's pinned pages_max): what DOSSIER_CTGOV_ATTEMPTS_MAX assumes. */
const DOSSIER_TRIAL_PAGES_MAX = 2
// The run estimate's attempt caps are 010a's and 010b's own caps times the dossiers a Deep run may hold; each wrapper
// asserts its options stay within the values these are computed from.
assert(
  DOSSIER_CTGOV_ATTEMPTS_MAX === CEILINGS.deep.dossiersMax * (1 + DOSSIER_TRIAL_PAGES_MAX + TRIAL_STUDIES_MAX) * TRIAL_ATTEMPTS_MAX,
  "run-retrieval: DOSSIER_CTGOV_ATTEMPTS_MAX is not one trial search per dossier at 010a's caps"
)
assert(
  DOSSIER_PUBMED_ATTEMPTS_MAX === CEILINGS.deep.dossiersMax * DOSSIER_TRACES_PER_CANDIDATE * LIT_REQUESTS_MAX * LIT_ATTEMPTS_MAX,
  "run-retrieval: DOSSIER_PUBMED_ATTEMPTS_MAX is not two traces per dossier at 010b's caps"
)

/** The disease a retrieval is for: its MONDO id and its PrimeKG group's node id (primekgGroupIdOf; null: none). */
export interface RunDisease {
  mondoId: string
  primekgGroupId: string | null
}

/** The run's halt, read before every attempt; a non-uuid id is a bug, refused before anything is sent. */
function runHalt(db: Db, runId: string): SearchDeps["halt"] {
  assert(isRunId(runId), "run-retrieval: runId is not a uuid")
  return () => readRunHalt(db, runId)
}

/**
 * One ClinicalTrials.gov search for a run, for product work only (no caller can name another purpose). Throws
 * GateBGuardError (nothing sent) for a disease the guard refuses, and AssertionError for options past the caps the
 * run estimate assumes.
 */
export async function searchTrialsForRun(
  input: { db: Db; runId: string; disease: RunDisease; options: TrialSearchOptions },
  deps: Omit<SearchDeps, "halt">
): Promise<TrialCapture> {
  requireRunPurpose(input.disease, "product")
  const o = input.options
  assert(o.pages_max <= DOSSIER_TRIAL_PAGES_MAX, "searchTrialsForRun: pages_max above the run estimate's")
  assert(o.studies_max <= TRIAL_STUDIES_MAX && o.attempts_max <= TRIAL_ATTEMPTS_MAX, "searchTrialsForRun: studies_max or attempts_max above the run estimate's")
  return searchTrials(o, { ...deps, halt: runHalt(input.db, input.runId) })
}

/**
 * One literature trace for a run, for product work only; on a gap it discovers through exaDiscover under
 * `discoveryStep` (null: no discovery, recorded `discover_not_injected`). Throws GateBGuardError (nothing sent) for a
 * disease the guard refuses, and AssertionError for options past the caps the run estimate assumes.
 */
export async function traceLiteratureForRun(
  input: { db: Db; runId: string; disease: RunDisease; options: LiteratureOptions; discoveryStep: string | null },
  deps: Omit<TraceDeps, "halt" | "discover">
): Promise<LiteratureCapture> {
  requireRunPurpose(input.disease, "product")
  const o = input.options
  // LIT_REQUESTS_MAX is computed from LIT_RECORDS_MAX; search_ids_max bounds what the records come from.
  assert(o.search_ids_max <= LIT_SEARCH_IDS_MAX && o.records_max <= LIT_RECORDS_MAX, "traceLiteratureForRun: search_ids_max or records_max above the run estimate's")
  assert(o.attempts_max <= LIT_ATTEMPTS_MAX, "traceLiteratureForRun: attempts_max above the run estimate's")
  const halt = runHalt(input.db, input.runId)
  const discover = input.discoveryStep === null ? null : exaDiscover({ db: input.db, runId: input.runId, step: input.discoveryStep })
  return traceLiterature(o, { ...deps, halt, discover })
}
