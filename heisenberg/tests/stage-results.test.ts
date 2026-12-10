// 008b, lib/stage-results.ts: classify (the artifact state and the sources), compare (the pair check against the
// worker's output), save (ONE statement, records and the stage_results row together), not-saved, and the three-state
// outcomes read; and invariant I2: acceptance is written by no path. Failure cases (5), (6), (7), (11), (14), (15), (16).
// Written from the slice contract (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008b) and
// local://008b-interfaces.md by an independent author. Expected values are computed or typed here from the recorded
// cases (tests/fixtures), never taken from the code under test. A real Postgres (PGlite) with the real migrations;
// drizzle's production driver (neon-http) over it where a test counts statements.
//
// Every read-side assert gets a test that edits only the stored side (the row's own hash recomputed, so no earlier
// check can see it) and expects an AssertionError whose message names the rule.

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"
import { getRunCandidates } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { getRunOverlapRecord } from "../lib/overlap-records"
import { createRun } from "../lib/runs"
import { failStageJob, recordPoll, recordSubmitted, reserveStageJob, sweepStageJobs } from "../lib/stage-jobs"
import {
  STAGE1_SOURCE_PINS,
  classifyArtifact,
  compareStoredToArtifact,
  getRunStageOutcomes,
  recordNotSaved,
  saveStageOutput,
} from "../lib/stage-results"
import { newNeonHttpTestDb } from "./_neon-http"
import { newTestDb } from "./_db"
import { digestOf } from "./_stage1-double"
import {
  EPOCH,
  LIMITS,
  OTHER_OWNER,
  OWNER,
  type Obj,
  bytesOf,
  candidatesInput,
  candidatesRequest,
  candidatesResult,
  canonical,
  committed,
  count,
  doneJob,
  keyFor,
  matrixOnlyResult,
  noEvidenceResult,
  overlapInput,
  overlapRequest,
  overlapResult,
  pgCode,
  pgText,
  resultWithRows,
  rowsOf,
  runWithDoneJobs,
  sha256,
  thrown,
  txgnnMissingResult,
  CAND_FIXTURE,
  OVERLAP_FIXTURE,
} from "./_stage1-results"

// The pins of the recorded fixtures, typed by hand.
const MATRIX_SNAPSHOT = "d6b121bf38112cf28e7c813d0a062651757c52a1"
const DISEASE_LIST = "c302a048c4018c94c855635a14849ca4a848e95f"
const DRUG_LIST = "25640b38181d9953566f21aa7d363b13ab4640be"
const TXGNN_TABLE = "txgnn-dev-scores-ebfafbbee312"
const NODES_SHA = "18ebcf24887e8529b95c7a7c96c81089cc7c5ba22d53a5c05d56480331961af8"

const save = (db: Db, runId: string, kind: "candidates" | "treatment_overlap", input: Obj, owner = OWNER) =>
  saveStageOutput(db, owner, keyFor(runId, kind), input as never)

const assertsOn = (rule: RegExp) => (err: unknown) => {
  assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
  assert.match(err.message, rule)
  return true
}

interface World {
  db: Db
  runId: string
}
async function world(fn: (w: World) => Promise<void>): Promise<void> {
  const { db, close } = await newTestDb()
  try {
    const { runId } = await runWithDoneJobs(db)
    await fn({ db, runId })
  } finally {
    await close()
  }
}

/** A run whose stage has a done job committed for exactly `result`, ready to save it. */
async function worldFor(kind: "candidates" | "treatment_overlap", result: Obj, request: Obj, fn: (w: World & { input: Obj }) => Promise<void>) {
  const { db, close } = await newTestDb()
  try {
    const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
    const input = kind === "candidates" ? candidatesInput(result, request) : overlapInput(result, request)
    await doneJob(db, keyFor(runId, kind), request, result, input.jobId)
    await fn({ db, runId, input })
  } finally {
    await close()
  }
}

const stageRows = (db: Db, runId: string) =>
  rowsOf<Obj>(db, sql`select * from stage_results where run_id = ${runId} order by step, round`)

describe("STAGE1_SOURCE_PINS", () => {
  it("holds the pins of the recorded fixtures: MATRIX snapshot and reference revisions, TxGNN table, the overlap snapshot", () => {
    const text = JSON.stringify(STAGE1_SOURCE_PINS)
    for (const pin of [MATRIX_SNAPSHOT, DISEASE_LIST, DRUG_LIST, TXGNN_TABLE, NODES_SHA]) assert.ok(text.includes(pin), pin)
    // and the fixtures themselves carry them, so a fixture edit cannot drift from the pin silently
    assert.equal(CAND_FIXTURE.result.matrix.snapshot_id, MATRIX_SNAPSHOT)
    assert.equal(OVERLAP_FIXTURE.result.snapshot.nodes_sha256, NODES_SHA)
  })
})

describe("classifyArtifact (pure)", () => {
  it("(5) candidates, every requested source ok: complete, each source with its status and no reason", () => {
    const out = classifyArtifact("candidates", candidatesRequest(), candidatesResult())
    assert.equal(out.artifactState, "complete")
    assert.equal(out.answerStatus, "ok")
    assert.deepEqual(out.sources, [
      { source: "matrix", status: "ok", reason: null },
      { source: "txgnn", status: "ok", reason: null },
    ])
  })

  for (const status of ["not_in_txgnn_graph", "not_in_frozen_table"] as const) {
    it(`(5) TxGNN ${status}: partial, the worker's status word kept verbatim, MATRIX still ok`, () => {
      const out = classifyArtifact("candidates", candidatesRequest(), txgnnMissingResult(status))
      assert.equal(out.artifactState, "partial")
      assert.deepEqual(out.sources.map((s) => [s.source, s.status]), [["matrix", "ok"], ["txgnn", status]])
    })
  }

  it("(5) MATRIX not_covered with an ok result: partial", () => {
    const r = candidatesResult()
    r.matrix.status = "not_covered"
    const out = classifyArtifact("candidates", candidatesRequest(), r)
    assert.equal(out.artifactState, "partial")
    assert.deepEqual(out.sources.map((s) => [s.source, s.status]), [["matrix", "not_covered"], ["txgnn", "ok"]])
  })

  it("(5) a matrix_only request: TxGNN is not_run with reason matrix_only_request and the artifact is still complete", () => {
    const out = classifyArtifact("candidates", { ...candidatesRequest(), matrix_only: true }, matrixOnlyResult())
    assert.equal(out.artifactState, "complete")
    assert.deepEqual(out.sources, [
      { source: "matrix", status: "ok", reason: null },
      { source: "txgnn", status: "not_run", reason: "matrix_only_request" },
    ])
  })

  it("(5) TxGNN not_run for a request that did not switch it off is a missing source: partial", () => {
    const out = classifyArtifact("candidates", candidatesRequest(), matrixOnlyResult())
    assert.equal(out.artifactState, "partial")
    assert.equal(out.sources.find((s) => s.source === "txgnn")?.status, "not_run")
    assert.notEqual(out.sources.find((s) => s.source === "txgnn")?.reason, "matrix_only_request")
  })

  for (const status of ["choose", "unresolved", "not_covered"] as const) {
    it(`(5) a candidates result whose own status is ${status}: no_answer`, () => {
      const r = candidatesResult()
      Object.assign(r, { status, disease: null, candidates: [], known_controls: [], excluded: [], coverage: null, txgnn: null })
      r.matrix.status = "not_checked"
      const out = classifyArtifact("candidates", candidatesRequest(), r)
      assert.equal(out.artifactState, "no_answer")
      assert.equal(out.answerStatus, status)
      assert.deepEqual(out.sources, [], "no source ran: none is invented")
    })
  }

  it("(5) overlap ok: complete, one source with the worker's status and its null reason", () => {
    const out = classifyArtifact("treatment_overlap", overlapRequest(), overlapResult())
    assert.equal(out.artifactState, "complete")
    assert.deepEqual(out.sources, [{ source: "treatment_overlap", status: "ok", reason: null }])
  })

  it("(5) overlap no_evidence: no_answer, the worker's status and reason kept verbatim", () => {
    const out = classifyArtifact("treatment_overlap", overlapRequest(), noEvidenceResult())
    assert.equal(out.artifactState, "no_answer")
    assert.equal(out.answerStatus, "no_evidence")
    assert.deepEqual(out.sources, [])
  })

  for (const status of ["choose", "unresolved"] as const) {
    it(`(5) overlap ${status}: no_answer`, () => {
      const r = overlapResult()
      Object.assign(r, { status, reason: null, disease: null, group: null, population: null, common_pool: null, n_donors: null, donors: [], rows: [], controls: [] })
      const out = classifyArtifact("treatment_overlap", overlapRequest(), r)
      assert.equal(out.artifactState, "no_answer")
      assert.equal(out.answerStatus, status)
      assert.deepEqual(out.sources, [])
    })
  }

  it("does not modify its input", () => {
    const request = candidatesRequest()
    const result = txgnnMissingResult("not_in_txgnn_graph")
    const before = canonical([request, result])
    classifyArtifact("candidates", request, result)
    assert.equal(canonical([request, result]), before)
  })
})

describe("saveStageOutput: candidates", () => {
  it("(16) the recorded case: saved complete, one manifest, one row, teriflunomide EC:01600 with the worker's own ranks", () =>
    world(async ({ db, runId }) => {
      const out = await save(db, runId, "candidates", candidatesInput())
      assert.ok(out)
      assert.equal(out.runId, runId)
      assert.equal(out.step, "stage1_candidates")
      assert.equal(out.round, 1)
      assert.equal(out.artifactState, "complete")
      assert.equal(out.saveState, "saved")
      assert.equal(out.saveReason, null)
      assert.equal(out.overlapRecordId, null)
      assert.ok(out.manifestId)
      assert.equal(out.nSaved, 1)
      assert.equal(out.acceptance, "unreviewed")
      const job = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and step = 'stage1_candidates'`)
      assert.equal(out.stageJobId, job[0].id)

      const saved = await getRunCandidates(db, OWNER, runId)
      assert.ok(saved)
      assert.equal(saved.length, 1)
      const [c] = saved
      assert.equal(c.manifestId, out.manifestId)
      assert.equal(c.row.drug_ec_id, "EC:01600")
      assert.equal(c.row.drug_name, "Teriflunomide")
      assert.equal(c.row.matrix?.rank_in_disease, 6)
      assert.equal(c.row.matrix?.rank_among_candidates, 1)
      assert.equal(c.row.matrix?.percentile, 99.7)
      assert.equal(c.row.txgnn?.rank_native, 2862)
      assert.equal(c.row.txgnn?.rank_eligible, 477)
      assert.equal(c.row.txgnn?.rank_among_candidates, 423)
      assert.equal(canonical(c.row), canonical(CAND_FIXTURE.result.candidates[0]), "the stored row is the worker's row, byte for byte")
      assert.equal(c.manifest.envelope.coverage?.candidates.total, 1774)
      assert.equal(c.manifest.job_id, CAND_FIXTURE.job_id)
      assert.equal(c.manifest.result_sha256, sha256(canonical(CAND_FIXTURE.result)))
      assert.equal(c.manifest.result_bytes, bytesOf(canonical(CAND_FIXTURE.result)))
      const stages = await stageRows(db, runId)
      assert.equal(stages.length, 1, "one stage_results row, only for the saved stage")
      assert.deepEqual(stages[0].sources, [
        { source: "matrix", status: "ok", reason: null },
        { source: "txgnn", status: "ok", reason: null },
      ])
    }))

  it("(2)(16) a replay returns the same ids and writes nothing more: one manifest, one row, one stage_results row", () =>
    world(async ({ db, runId }) => {
      const first = await save(db, runId, "candidates", candidatesInput())
      const ids = (await getRunCandidates(db, OWNER, runId))!.map((c) => c.candidateId)
      const again = await save(db, runId, "candidates", candidatesInput())
      assert.deepEqual(again, first)
      assert.deepEqual((await getRunCandidates(db, OWNER, runId))!.map((c) => c.candidateId), ids)
      assert.equal(await count(db, "run_manifests"), 1)
      assert.equal(await count(db, "candidate_hypotheses"), 1)
      assert.equal(await count(db, "stage_results"), 1)
    }))

  it("(15) one SQL statement per save (a first save, a replay, a refusal and another owner's run), and one per read", async () => {
    const { db, counter, close } = await newNeonHttpTestDb()
    try {
      const { runId } = await runWithDoneJobs(db)
      const calls = async (body: () => Promise<unknown>) => {
        const before = counter.calls
        await body()
        return counter.calls - before
      }
      assert.equal(await calls(() => save(db, runId, "candidates", candidatesInput())), 1, "first save")
      assert.equal(await calls(() => save(db, runId, "candidates", candidatesInput())), 1, "replay")
      assert.equal(await calls(() => save(db, runId, "treatment_overlap", overlapInput())), 1, "overlap save")
      assert.equal(await calls(() => save(db, runId, "treatment_overlap", overlapInput(), OTHER_OWNER)), 1, "another owner")
      assert.equal(await calls(() => getRunCandidates(db, OWNER, runId)), 1, "candidates read")
      assert.equal(await calls(() => getRunOverlapRecord(db, OWNER, runId)), 1, "overlap read")
      const outcomes = await calls(() => getRunStageOutcomes(db, OWNER, runId))
      assert.ok(outcomes >= 1 && outcomes <= 2, `outcomes read cost ${outcomes} statements (one per table at most)`)
      const refused = candidatesInput(candidatesResult(), { ...candidatesRequest(), query: "psoriasis" })
      const other = keyFor(runId, "candidates", 2)
      await doneJob(db, other, refused.request, CAND_FIXTURE.result, "job-2")
      assert.equal(await calls(() => saveStageOutput(db, OWNER, other, refused as never)), 1, "a refusal writes its not_saved row in the same one call")
    } finally {
      await close()
    }
  })

  it("(8)(I8) another owner's run and a missing run: null, nothing written, no manifest, no stage_results row", () =>
    world(async ({ db, runId }) => {
      assert.equal(await save(db, runId, "candidates", candidatesInput(), OTHER_OWNER), null)
      const missing = keyFor("11111111-2222-4333-8444-555555555555", "candidates")
      assert.equal(await saveStageOutput(db, OWNER, missing, candidatesInput() as never), null)
      for (const table of ["run_manifests", "candidate_hypotheses", "stage_results", "overlap_records"]) assert.equal(await count(db, table), 0, table)
    }))

  it("(5) TxGNN missing: partial; the sources keep the worker's status word; the null TxGNN side stays null, no zero, no rank", () =>
    worldFor("candidates", txgnnMissingResult("not_in_txgnn_graph"), candidatesRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveState, "saved")
      assert.equal(out?.artifactState, "partial")
      const [c] = (await getRunCandidates(db, OWNER, runId))!
      assert.equal(c.row.txgnn, null)
      assert.equal(c.row.txgnn_status, "not_available")
      assert.equal(canonical(c.row), canonical(input.result.candidates[0]))
      assert.equal(c.manifest.envelope.txgnn?.status, "not_in_txgnn_graph")
      const sources = (await stageRows(db, runId))[0].sources as Obj[]
      assert.deepEqual(sources.map((s) => [s.source, s.status]), [["matrix", "ok"], ["txgnn", "not_in_txgnn_graph"]])
    }))

  it("(5) MATRIX not_covered: partial, the MATRIX side stays null and keeps its status words", () => {
    const r = candidatesResult()
    r.matrix.status = "not_covered"
    const row = r.candidates[0]
    row.matrix = null
    row.matrix_status = "no_score"
    row.n_models = 1
    return worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveState, "saved")
      assert.equal(out?.artifactState, "partial")
      const [c] = (await getRunCandidates(db, OWNER, runId))!
      assert.equal(c.row.matrix, null)
      assert.equal(c.row.matrix_status, "no_score")
      assert.equal(c.manifest.envelope.matrix.status, "not_covered")
      assert.equal(c.row.txgnn?.rank_native, 2862, "the other source's rank is the worker's, unchanged")
    })
  })

  it("(5) a matrix_only request: saved complete; TxGNN not_run with reason matrix_only_request on the stage", () =>
    worldFor("candidates", matrixOnlyResult(), { ...candidatesRequest(), matrix_only: true }, async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveState, "saved")
      assert.equal(out?.artifactState, "complete")
      const sources = (await stageRows(db, runId))[0].sources as Obj[]
      assert.deepEqual(sources.find((s) => s.source === "txgnn"), { source: "txgnn", status: "not_run", reason: "matrix_only_request" })
      assert.equal((await getRunCandidates(db, OWNER, runId))![0].row.txgnn, null)
    }))

  for (const status of ["choose", "unresolved", "not_covered"] as const) {
    it(`(14) a candidates result with status ${status}: no_answer, not_saved with reason no_answer, no manifest, no row, no choices kept`, () => {
      const r = candidatesResult()
      Object.assign(r, { status, disease: null, candidates: [], known_controls: [], excluded: [], coverage: null, txgnn: null })
      if (status === "choose") r.choices = [CAND_FIXTURE.result.disease]
      r.matrix.status = "not_checked"
      return worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
        const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
        assert.equal(out?.saveState, "not_saved")
        assert.equal(out?.saveReason, "no_answer")
        assert.equal(out?.artifactState, "no_answer")
        assert.equal(out?.manifestId, null)
        assert.equal(out?.nSaved, 0)
        assert.equal(await count(db, "run_manifests"), 0)
        assert.equal(await count(db, "candidate_hypotheses"), 0)
        assert.equal(await count(db, "stage_results"), 1)
        assert.ok(!JSON.stringify(await stageRows(db, runId)).includes(CAND_FIXTURE.result.disease.mondo_id), "the choices are not kept")
      })
    })
  }

  it("(14) a result for another query than the request: not_saved record_refused, nothing written but the stage result", () =>
    worldFor("candidates", candidatesResult(), { ...candidatesRequest(), query: "psoriasis" }, async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveState, "not_saved")
      assert.equal(out?.saveReason, "record_refused")
      assert.equal(await count(db, "run_manifests"), 0)
      assert.equal(await count(db, "candidate_hypotheses"), 0)
    }))

  for (const [what, edit] of [
    ["a NUL character in a drug name", (r: Obj) => void (r.candidates[0].drug_name = "Tera\u0000flunomide")],
    ["a lone surrogate in a drug name", (r: Obj) => void (r.candidates[0].drug_name = "Tera\ud800flunomide")],
    ["a result with more rows than top_k", (r: Obj) => void (r.candidates = resultWithRows(101).candidates)],
    ["a stray field the schema does not know", (r: Obj) => void (r.candidates[0].invented_rank = 1)],
  ] as const) {
    it(`(14) ${what}: not_saved record_refused, no manifest, never an exception`, () => {
      const r = candidatesResult()
      edit(r)
      return worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
        const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
        assert.equal(out?.saveState, "not_saved")
        assert.equal(out?.saveReason, "record_refused")
        assert.equal(await count(db, "run_manifests"), 0)
      })
    })
  }

  it("(14) a result that violates a stated invariant (a merged TxGNN node with one member): record_refused", () => {
    const r = candidatesResult()
    Object.assign(r.txgnn.node, { merged: true, subtype_resolvable: false })
    return worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveReason, "record_refused")
    })
  })

  describe("source pins", () => {
    const cases: [string, (r: Obj) => void][] = [
      ["MATRIX snapshot_id", (r) => void (r.matrix.snapshot_id = "0".repeat(40))],
      ["MATRIX reference disease_list revision", (r) => void (r.matrix.reference_revisions.disease_list = "0".repeat(40))],
      ["MATRIX reference drug_list revision", (r) => void (r.matrix.reference_revisions.drug_list = "0".repeat(40))],
      ["TxGNN table_id", (r) => void (r.txgnn.source.table_id = "txgnn-dev-scores-000000000000")],
    ]
    for (const [what, edit] of cases) {
      it(`(14) a worker that moved to other data (${what}): not_saved source_pin_mismatch, no records`, () => {
        const r = candidatesResult()
        edit(r)
        return worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
          const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
          assert.equal(out?.saveState, "not_saved")
          assert.equal(out?.saveReason, "source_pin_mismatch")
          assert.equal(await count(db, "run_manifests"), 0)
          assert.equal(await count(db, "candidate_hypotheses"), 0)
        })
      })
    }

    it("the pins are an explicit option: the recorded artifact against moved pins is refused, against the same pins saved", () =>
      world(async ({ db, runId }) => {
        const moved = JSON.parse(JSON.stringify(STAGE1_SOURCE_PINS).replaceAll(MATRIX_SNAPSHOT, "f".repeat(40)))
        const out = await save(db, runId, "candidates", { ...candidatesInput(), pins: moved })
        assert.equal(out?.saveReason, "source_pin_mismatch")
        const same = await save(db, runId, "candidates", { ...candidatesInput(), pins: JSON.parse(JSON.stringify(STAGE1_SOURCE_PINS)) })
        assert.deepEqual(same, out, "the first writer won: the refusal stands, no record appears later")
        assert.equal(await count(db, "run_manifests"), 0)
      }))
  })

  it("the first writer wins: a not_saved result already written keeps its words and no record appears", () =>
    world(async ({ db, runId }) => {
      const job = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and step = 'stage1_candidates'`)
      const first = await recordNotSaved(db, keyFor(runId, "candidates"), job[0].id, "artifact_gone")
      const out = await save(db, runId, "candidates", candidatesInput())
      assert.deepEqual(out, first)
      assert.equal(out?.saveReason, "artifact_gone")
      assert.equal(await count(db, "run_manifests"), 0)
      assert.equal(await count(db, "candidate_hypotheses"), 0)
      assert.equal(await count(db, "stage_results"), 1)
    }))

  it("the first writer wins the other way: a saved result is returned unchanged by recordNotSaved", () =>
    world(async ({ db, runId }) => {
      const saved = await save(db, runId, "candidates", candidatesInput())
      const job = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and step = 'stage1_candidates'`)
      const out = await recordNotSaved(db, keyFor(runId, "candidates"), job[0].id, "abandoned")
      assert.deepEqual(out, saved)
      assert.equal(out.saveState, "saved")
      assert.equal(await count(db, "stage_results"), 1)
    }))
})

describe("saveStageOutput: treatment overlap", () => {
  it("(12)(16) the recorded case: saved as record version 1, reopened identical", () =>
    world(async ({ db, runId }) => {
      const out = await save(db, runId, "treatment_overlap", overlapInput())
      assert.ok(out)
      assert.equal(out.step, "stage1_treatment_overlap")
      assert.equal(out.artifactState, "complete")
      assert.equal(out.saveState, "saved")
      assert.equal(out.saveReason, null)
      assert.equal(out.manifestId, null)
      assert.ok(out.overlapRecordId)
      assert.equal(out.acceptance, "unreviewed")
      assert.equal(await count(db, "run_manifests"), 0, "an overlap result makes no candidate manifest")
      const records = await getRunOverlapRecord(db, OWNER, runId)
      assert.ok(records)
      assert.equal(records.length, 1)
      assert.equal(records[0].id, out.overlapRecordId)
      const { record } = records[0]
      assert.equal(record.record_version, 1)
      assert.equal(record.job_id, OVERLAP_FIXTURE.provenance.job_id)
      assert.equal(canonical(record.result), canonical(OVERLAP_FIXTURE.result), "the whole result, verbatim")
      assert.equal(record.result_sha256, sha256(canonical(OVERLAP_FIXTURE.result)))
      assert.equal(record.result_bytes, bytesOf(canonical(OVERLAP_FIXTURE.result)))
      assert.deepEqual(record.request, { query: "rheumatoid arthritis", top_k: 10 })
      assert.equal(record.result.rows[0].drug_ec_id, "EC:01335")
      assert.equal(record.result.rows[0].score, 14.134490735)
      assert.equal(record.result.population?.n_unsupported, 742)
    }))

  it("(2)(16) a replay returns the same ids and adds nothing", () =>
    world(async ({ db, runId }) => {
      const first = await save(db, runId, "treatment_overlap", overlapInput())
      const again = await save(db, runId, "treatment_overlap", overlapInput())
      assert.deepEqual(again, first)
      assert.equal(await count(db, "overlap_records"), 1)
      assert.equal(await count(db, "stage_results"), 1)
    }))

  it("(5)(12) no_evidence is a saved record with no rows and its reason, classified no_answer, never a row of zeros", () =>
    worldFor("treatment_overlap", noEvidenceResult(), overlapRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), input as never)
      assert.equal(out?.saveState, "saved")
      assert.equal(out?.artifactState, "no_answer")
      const [{ record }] = (await getRunOverlapRecord(db, OWNER, runId))!
      assert.deepEqual(record.result.rows, [])
      assert.equal(record.result.reason, "no_similar_disease_knows_another_drug")
      assert.equal(record.result.population?.n_unsupported, 1869)
      const sources = (await stageRows(db, runId))[0].sources as Obj[]
      assert.deepEqual(sources, [], "a status that is not ok has no sources")
      assert.equal((await stageRows(db, runId))[0].answer_status, "no_evidence")
    }))

  for (const [what, edit] of [
    ["MATRIX revision", (r: Obj) => void (r.snapshot.matrix_revision = "0".repeat(40))],
    ["drug list revision", (r: Obj) => void (r.snapshot.drug_list_revision = "0".repeat(40))],
    ["disease list revision", (r: Obj) => void (r.snapshot.disease_list_revision = "0".repeat(40))],
    ["nodes_sha256", (r: Obj) => void (r.snapshot.nodes_sha256 = "0".repeat(64))],
  ] as const) {
    it(`(14) an overlap snapshot with another ${what}: not_saved source_pin_mismatch, no record`, () => {
      const r = overlapResult()
      edit(r)
      return worldFor("treatment_overlap", r, overlapRequest(), async ({ db, runId, input }) => {
        const out = await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), input as never)
        assert.equal(out?.saveState, "not_saved")
        assert.equal(out?.saveReason, "source_pin_mismatch")
        assert.equal(await count(db, "overlap_records"), 0)
      })
    })
  }

  it("(12)(14) a result for another query than the request: not_saved record_refused, no record", () =>
    worldFor("treatment_overlap", overlapResult(), { ...overlapRequest(), query: "psoriasis" }, async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), input as never)
      assert.equal(out?.saveReason, "record_refused")
      assert.equal(await count(db, "overlap_records"), 0)
    }))

  it("(12) a result over OVERLAP_RECORD_BYTES_MAX: not_saved record_refused, refused and never truncated", () => {
    const r = overlapResult()
    r.disease.name = "x".repeat(700 * 1024)
    return worldFor("treatment_overlap", r, overlapRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), input as never)
      assert.equal(out?.saveReason, "record_refused")
      assert.equal(await count(db, "overlap_records"), 0)
    })
  })

  it("(14) a result the strict parser refuses (an unknown field): record_refused", () => {
    const r = overlapResult()
    r.rows[0].invented_rank = 1
    return worldFor("treatment_overlap", r, overlapRequest(), async ({ db, runId, input }) => {
      assert.equal((await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), input as never))?.saveReason, "record_refused")
    })
  })

  it("(8) another owner's run: null, nothing written", () =>
    world(async ({ db, runId }) => {
      assert.equal(await save(db, runId, "treatment_overlap", overlapInput(), OTHER_OWNER), null)
      assert.equal(await count(db, "overlap_records"), 0)
      assert.equal(await count(db, "stage_results"), 0)
    }))
})

describe("recordNotSaved", () => {
  it("(10) with no job row: a stage_results row with no job, no_answer, no sources, not_saved with the reason word", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "no job here", undefined, { approve: true })
      const out = await recordNotSaved(db, keyFor(runId, "candidates"), null, "service_unavailable")
      assert.equal(out.stageJobId, null)
      assert.equal(out.saveState, "not_saved")
      assert.equal(out.saveReason, "service_unavailable")
      assert.equal(out.artifactState, "unverified")
      assert.equal(out.answerStatus, null)
      assert.deepEqual(out.sources, [])
      assert.equal(out.manifestId, null)
      assert.equal(out.overlapRecordId, null)
      assert.equal(out.nSaved, 0)
      assert.equal(out.acceptance, "unreviewed")
    }))

  it("first writer wins: a second call with another reason returns the first row, writes nothing", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "no job here", undefined, { approve: true })
      const first = await recordNotSaved(db, keyFor(runId, "candidates"), null, "service_unavailable")
      const second = await recordNotSaved(db, keyFor(runId, "candidates"), null, "internal_error")
      assert.deepEqual(second, first)
      assert.equal(await count(db, "stage_results", `run_id = '${runId}'`), 1)
    }))

  it("with a done job: the row links the job and keeps the reason", () =>
    world(async ({ db, runId }) => {
      const [{ id }] = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and step = 'stage1_treatment_overlap'`)
      const out = await recordNotSaved(db, keyFor(runId, "treatment_overlap"), id, "artifact_mismatch")
      assert.equal(out.stageJobId, id)
      assert.equal(out.saveReason, "artifact_mismatch")
      assert.equal(out.saveState, "not_saved")
      assert.equal(await count(db, "overlap_records"), 0)
    }))
})

describe("the storage rules of stage_results (database checks on write)", () => {
  const base = (runId: string, round: number, set: Obj = {}) => {
    const v = { artifact_state: "unverified", sources: "[]", save_state: "not_saved", save_reason: "abandoned", n_saved: 0, acceptance: "unreviewed", ...set }
    return sql`insert into stage_results (run_id, step, round, artifact_state, sources, save_state, save_reason, n_saved, acceptance)
      values (${runId}, 'stage1_candidates', ${round}, ${v.artifact_state}, ${v.sources}::jsonb, ${v.save_state}, ${v.save_reason}, ${v.n_saved}, ${v.acceptance})`
  }

  it("accepts the baseline not_saved row, and refuses a second row for the same (run, step, round)", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "checks", undefined, { approve: true })
      await db.execute(base(runId, 1))
      const err = await thrown(() => db.execute(base(runId, 1)))
      assert.equal(pgCode(err), "23505", pgText(err))
      assert.match(pgText(err), /stage_results_key_uq/)
    }))

  const refused: [string, Obj, RegExp?][] = [
    ["an unknown artifact_state", { artifact_state: "mostly" }],
    ["an unknown save_state", { save_state: "half_saved" }],
    ["an unknown save reason", { save_reason: "because" }],
    ["not_saved without a reason", { save_reason: null }],
    ["saved with a reason", { save_state: "saved", save_reason: "abandoned" }],
    ["saved without a record id", { save_state: "saved", save_reason: null }],
    ["n_saved over 100", { n_saved: 101 }, /nsaved/],
    ["acceptance outside the three words", { acceptance: "maybe" }, /acceptance/],
  ]
  for (const [what, set, name] of refused) {
    it(`refuses ${what}`, () =>
      world(async ({ db }) => {
        const runId = await createRun(db, OWNER, "checks", undefined, { approve: true })
        const err = await thrown(() => db.execute(base(runId, 1, set)))
        assert.equal(pgCode(err), "23514", pgText(err))
        if (name) assert.match(pgText(err), name)
      }))
  }

  it("refuses a saved row with no job row: a stage without a job can only be not_saved", () =>
    world(async ({ db, runId }) => {
      const saved = await save(db, runId, "candidates", candidatesInput())
      const err = await thrown(() =>
        db.execute(sql`insert into stage_results (run_id, step, round, stage_job_id, artifact_state, sources, save_state, save_reason, manifest_id, n_saved)
          values (${runId}, 'stage1_candidates', 7, null, 'complete', '[]'::jsonb, 'saved', null, ${saved!.manifestId}, 1)`)
      )
      assert.equal(pgCode(err), "23514", pgText(err))
    }))

  it("overlap_records: unique (run_id, record_sha256)", () =>
    world(async ({ db, runId }) => {
      await save(db, runId, "treatment_overlap", overlapInput())
      const err = await thrown(() =>
        db.execute(sql`insert into overlap_records (run_id, record, record_sha256) select run_id, record, record_sha256 from overlap_records`)
      )
      assert.equal(pgCode(err), "23505", pgText(err))
      assert.match(pgText(err), /overlap_records_key_uq/)
    }))
})

describe("(I2) acceptance is written by no path", () => {
  it("every path a save, a refusal, a not-saved row and the sweeper runs leaves `unreviewed`; no statement carries another word", async () => {
    const { db, counter, close } = await newNeonHttpTestDb()
    try {
      const { runId } = await runWithDoneJobs(db)
      await save(db, runId, "candidates", candidatesInput())
      await save(db, runId, "candidates", candidatesInput()) // replay
      await save(db, runId, "treatment_overlap", overlapInput())
      // not_saved by a refusal, by a pin, by recordNotSaved with and without a job, and by the sweeper
      const bad = candidatesResult()
      bad.matrix.snapshot_id = "0".repeat(40)
      for (const [round, input] of [
        [2, candidatesInput(bad)],
        [3, candidatesInput(candidatesResult(), { ...candidatesRequest(), query: "psoriasis" })],
      ] as const) {
        const key = keyFor(runId, "candidates", round)
        await doneJob(db, key, input.request, input.result, `job-${round}`)
        await saveStageOutput(db, OWNER, key, input as never)
      }
      await recordNotSaved(db, keyFor(runId, "candidates", 4), null, "service_unavailable")
      const swept = keyFor(runId, "candidates", 5)
      await doneJob(db, swept, candidatesRequest(), CAND_FIXTURE.result, "job-5")
      await db.execute(sql`update stage_jobs set finished_at = now() - interval '31 minutes' where round = 5`)
      assert.equal((await sweepStageJobs(db, 30 * 60 * 1000, 100)).unsavedResults, 1)
      await getRunStageOutcomes(db, OWNER, runId)

      const rows = await rowsOf<{ acceptance: string }>(db, sql`select acceptance from stage_results`)
      assert.ok(rows.length >= 6, `saw ${rows.length} stage results`)
      assert.deepEqual([...new Set(rows.map((r) => r.acceptance))], ["unreviewed"])
      assert.ok(counter.statements.length > 20, "saw the statements")
      for (const s of counter.statements) {
        const text = `${s.sql} ${JSON.stringify(s.params)}`
        assert.ok(!/'?\baccepted\b|'?\brejected\b/.test(text), `a statement carries an acceptance word: ${s.sql.slice(0, 120)}`)
      }
    } finally {
      await close()
    }
  })
})

describe("compareStoredToArtifact", () => {
  const editRow = async (db: Db, runId: string, drug: string, mutate: (row: Obj) => void) => {
    const [r] = await rowsOf<{ id: string; row: Obj }>(db, sql`select id, row from candidate_hypotheses where run_id = ${runId} and drug_ec_id = ${drug}`)
    const row = structuredClone(r.row)
    mutate(row)
    await db.execute(sql`update candidate_hypotheses set row = ${JSON.stringify(row)}::jsonb, row_sha256 = ${sha256(canonical(row))} where id = ${r.id}`)
  }
  const editManifest = async (db: Db, runId: string, mutate: (m: Obj) => void) => {
    const [r] = await rowsOf<{ id: string; manifest: Obj }>(db, sql`select id, manifest from run_manifests where run_id = ${runId}`)
    const m = structuredClone(r.manifest)
    mutate(m)
    await db.execute(sql`update run_manifests set manifest = ${JSON.stringify(m)}::jsonb, manifest_sha256 = ${sha256(canonical(m))} where id = ${r.id}`)
  }
  const stored = async (db: Db, runId: string) => (await getRunCandidates(db, OWNER, runId))!

  it("(11) what was just saved equals the artifact: no throw (and a 3-row artifact in its order)", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "rows", undefined, { approve: true })
      const result = resultWithRows(3)
      const input = candidatesInput(result, { ...candidatesRequest(), top_k: 100 })
      await doneJob(db, keyFor(runId, "candidates"), input.request, result, input.jobId)
      await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      const rows = await stored(db, runId)
      assert.equal(rows.length, 3)
      compareStoredToArtifact("candidates", { manifest: rows[0].manifest, rows }, result, { ...committed("candidates"), request: input.request })
      // an order change in the artifact is a difference: the stored list is in the artifact's order
      const swapped = structuredClone(result)
      swapped.candidates.reverse()
      assert.throws(() => compareStoredToArtifact("candidates", { manifest: rows[0].manifest, rows }, swapped, committed("candidates")), assertsOn(/./))
    } finally {
      await close()
    }
  })

  // Each break edits only the stored side and keeps the row's own hash right, so getRunCandidates reads it clean.
  const rowBreaks: [string, (row: Obj) => void, RegExp][] = [
    ["a MATRIX rank_in_disease", (r) => void (r.matrix.rank_in_disease = 7), /rank_in_disease|EC:01600|candidate|row/i],
    ["a MATRIX rank_among_candidates", (r) => void (r.matrix.rank_among_candidates = 2), /rank_among_candidates|EC:01600|candidate|row/i],
    ["a TxGNN rank_native", (r) => void (r.txgnn.rank_native = 2863), /rank_native|EC:01600|candidate|row/i],
    ["a TxGNN rank_eligible", (r) => void (r.txgnn.rank_eligible = 478), /rank_eligible|EC:01600|candidate|row/i],
    ["a TxGNN rank_among_candidates", (r) => void (r.txgnn.rank_among_candidates = 424), /rank_among_candidates|EC:01600|candidate|row/i],
    ["a status word", (r) => void (r.matrix_status = "no_score"), /matrix_status|EC:01600|candidate|row/i],
    ["a null side filled in (the TxGNN side removed)", (r) => void (r.txgnn = null), /txgnn|EC:01600|candidate|row/i],
    ["a null contraindication turned into a zero", (r) => void (r.txgnn.contraindication = 0), /contraindication|EC:01600|candidate|row/i],
  ]
  for (const [what, mutate, rule] of rowBreaks) {
    it(`(11) the stored row has ${what}: the read-side assert names the row`, () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "candidates", candidatesInput())
        await editRow(db, runId, "EC:01600", mutate)
        const rows = await stored(db, runId)
        assert.throws(() => compareStoredToArtifact("candidates", { manifest: rows[0].manifest, rows }, candidatesResult(), committed("candidates")), assertsOn(rule))
      }))
  }

  const manifestBreaks: [string, (m: Obj) => void, RegExp][] = [
    ["one coverage count", (m) => void (m.envelope.coverage.candidates.total = 1775), /coverage/i],
    ["a coverage label count", (m) => void (m.envelope.coverage.txgnn_only_matrix_labels.known_positive = 46), /coverage/i],
    ["the TxGNN block's status", (m) => void (m.envelope.txgnn.status = "not_run"), /txgnn/i],
    ["the MATRIX block's status", (m) => void (m.envelope.matrix.status = "not_covered"), /matrix/i],
  ]
  for (const [what, mutate, rule] of manifestBreaks) {
    it(`(11) the stored manifest has ${what}: the read-side assert names it`, () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "candidates", candidatesInput())
        await editManifest(db, runId, mutate)
        const rows = await stored(db, runId)
        assert.throws(() => compareStoredToArtifact("candidates", { manifest: rows[0].manifest, rows }, candidatesResult(), committed("candidates")), assertsOn(rule))
      }))
  }

  it("(11) the number of saved rows differs from the artifact's candidates length", () =>
    world(async ({ db, runId }) => {
      await save(db, runId, "candidates", candidatesInput())
      const rows = await stored(db, runId)
      assert.throws(() => compareStoredToArtifact("candidates", { manifest: rows[0].manifest, rows: [] }, candidatesResult(), committed("candidates")), assertsOn(/count|length|rows|candidates/i))
    }))

  // The overlap record is re-hashed on read (its own hash and its result's), so each break below also rewrites both.
  const editOverlap = async (db: Db, runId: string, mutate: (result: Obj) => void) => {
    const [r] = await rowsOf<{ id: string; record: Obj }>(db, sql`select id, record from overlap_records where run_id = ${runId}`)
    const rec = structuredClone(r.record)
    mutate(rec.result)
    const json = canonical(rec.result)
    rec.result_sha256 = sha256(json)
    rec.result_bytes = bytesOf(json)
    await db.execute(sql`update overlap_records set record = ${JSON.stringify(rec)}::jsonb, record_sha256 = ${sha256(canonical(rec))} where id = ${r.id}`)
  }
  const overlapBreaks: [string, (r: Obj) => void][] = [
    ["a score", (r) => void (r.rows[0].score = 14.134490736)],
    ["a rank", (r) => void (r.rows[1].rank = 3)],
    ["a rank_lo", (r) => void (r.rows[2].rank_lo = 2)],
    ["a rank_hi", (r) => void (r.rows[2].rank_hi = 4)],
    ["a tied flag", (r) => void (r.rows[3].tied = true)],
    ["an in_common_pool flag", (r) => void (r.rows[0].in_common_pool = false)],
    ["n_unsupported", (r) => void (r.population.n_unsupported = 743)],
    ["the common pool", (r) => void (r.common_pool.n_pool = 1668)],
    ["the knowledge counts", (r) => void (r.knowledge.n_pairs = 19325)],
    ["n_donors", (r) => void (r.n_donors = 791)],
  ]
  for (const [what, mutate] of overlapBreaks) {
    it(`(11) the stored overlap record has ${what}: the read-side assert fires (naming the field or the result hash)`, () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "treatment_overlap", overlapInput())
        await editOverlap(db, runId, mutate)
        const [rec] = (await getRunOverlapRecord(db, OWNER, runId))!
        assert.throws(() => compareStoredToArtifact("treatment_overlap", rec, overlapResult(), committed("treatment_overlap")), assertsOn(/score|rank|tied|pool|population|knowledge|donors|result|hash|sha256/i))
      }))
  }

  it("(11) an unedited overlap record equals the artifact: no throw", () =>
    world(async ({ db, runId }) => {
      await save(db, runId, "treatment_overlap", overlapInput())
      const [rec] = (await getRunOverlapRecord(db, OWNER, runId))!
      compareStoredToArtifact("treatment_overlap", rec, overlapResult(), committed("treatment_overlap"))
    }))
})

describe("getRunStageOutcomes", () => {
  it("null for another owner's run and for a run that does not exist; [] for a run with no stage", () =>
    world(async ({ db, runId }) => {
      assert.equal(await getRunStageOutcomes(db, OTHER_OWNER, runId), null)
      assert.equal(await getRunStageOutcomes(db, OWNER, "11111111-2222-4333-8444-555555555555"), null)
      const empty = await createRun(db, OWNER, "nothing started", undefined, { approve: true })
      assert.deepEqual(await getRunStageOutcomes(db, OWNER, empty), [])
    }))

  it("the three states are separate: a reserved, a submitted-with-polls and a failed stage, with no result row yet", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "states", undefined, { approve: true })
      const cand = keyFor(runId, "candidates")
      await reserveStageJob(db, cand, EPOCH, digestOf("candidates", candidatesRequest()), 4)
      let out = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.deepEqual(out, [
        {
          kind: "candidates",
          step: "stage1_candidates",
          round: 1,
          execution: { state: "reserved", reason: null, remoteJobId: null, submitAttempts: 0, polls: 0, remoteError: null },
          artifact: { state: "absent" },
          acceptance: null,
        },
      ])
      await recordSubmitted(db, cand, { kind: "job", jobId: "job-a" })
      await recordPoll(db, cand, "job-a", { state: "running" }, LIMITS)
      out = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.deepEqual(out[0].execution, { state: "submitted", reason: null, remoteJobId: "job-a", submitAttempts: 1, polls: 1, remoteError: null })
      assert.deepEqual(out[0].artifact, { state: "absent" })
      assert.equal(out[0].acceptance, null)

      const overlap = keyFor(runId, "treatment_overlap")
      await reserveStageJob(db, overlap, EPOCH, digestOf("treatment_overlap", overlapRequest()), 4)
      await recordSubmitted(db, overlap, { kind: "job", jobId: "job-b" })
      await recordPoll(db, overlap, "job-b", { state: "failed", error: { code: "runner_error", exception: "ValueError" } }, LIMITS)
      out = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.deepEqual(out.map((o) => o.kind), ["candidates", "treatment_overlap"], "order: candidates, then treatment_overlap")
      assert.deepEqual(out[1].execution, {
        state: "failed",
        reason: "job_failed",
        remoteJobId: "job-b",
        submitAttempts: 1,
        polls: 0,
        remoteError: { code: "runner_error", exception: "ValueError" },
      })
      assert.deepEqual(out[1].artifact, { state: "absent" })

      const mismatch = keyFor(runId, "candidates", 2)
      await reserveStageJob(db, mismatch, EPOCH, digestOf("candidates", candidatesRequest()), 4)
      await failStageJob(db, mismatch, "artifact_mismatch")
      out = (await getRunStageOutcomes(db, OWNER, runId))!
      const bad = out.find((o) => o.round === 2)
      assert.deepEqual(bad?.artifact, { state: "invalid", reason: "artifact_mismatch" })
      assert.equal(bad?.execution.state, "failed")
    } finally {
      await close()
    }
  })

  it("(4)(16) a saved run: execution done, artifact complete and saved with its record ids and counts, acceptance unreviewed", () =>
    world(async ({ db, runId }) => {
      const cand = await save(db, runId, "candidates", candidatesInput())
      const over = await save(db, runId, "treatment_overlap", overlapInput())
      const out = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.deepEqual(out.map((o) => o.kind), ["candidates", "treatment_overlap"])
      const [c, o] = out
      assert.equal(c.step, "stage1_candidates")
      assert.equal(c.round, 1)
      assert.deepEqual(c.execution, { state: "done", reason: null, remoteJobId: CAND_FIXTURE.job_id, submitAttempts: 1, polls: 0, remoteError: null })
      assert.deepEqual(c.artifact, {
        state: "complete",
        answerStatus: "ok",
        sources: [
          { source: "matrix", status: "ok", reason: null },
          { source: "txgnn", status: "ok", reason: null },
        ],
        saveState: "saved",
        saveReason: null,
        manifestId: cand?.manifestId,
        overlapRecordId: null,
        nSaved: 1,
      })
      assert.equal(c.acceptance, "unreviewed")
      assert.equal(o.execution.state, "done")
      assert.equal(o.artifact.state, "complete")
      assert.equal((o.artifact as Obj).saveState, "saved")
      assert.equal((o.artifact as Obj).overlapRecordId, over?.overlapRecordId)
      assert.equal((o.artifact as Obj).manifestId, null)
      assert.equal(o.acceptance, "unreviewed")
    }))

  it("a done job whose result is a not_saved row: the artifact says why; the job stays done", () =>
    world(async ({ db, runId }) => {
      const [{ id }] = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and step = 'stage1_candidates'`)
      await recordNotSaved(db, keyFor(runId, "candidates"), id, "artifact_gone")
      const [c] = (await getRunStageOutcomes(db, OWNER, runId))!.filter((o) => o.kind === "candidates")
      assert.equal(c.execution.state, "done")
      assert.equal(c.artifact.state, "unverified")
      assert.equal((c.artifact as Obj).saveState, "not_saved")
      assert.equal((c.artifact as Obj).saveReason, "artifact_gone")
      assert.equal((c.artifact as Obj).manifestId, null)
      assert.equal((c.artifact as Obj).nSaved, 0)
      assert.equal(c.acceptance, "unreviewed")
    }))

  it("a stage with no job row and a not_saved result is listed with the reason (case 10's read side)", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "no job", undefined, { approve: true })
      await recordNotSaved(db, keyFor(runId, "candidates"), null, "service_unavailable")
      const [c] = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.equal(c.kind, "candidates")
      assert.equal(c.execution.state, "not_started")
      assert.equal((c.artifact as Obj).saveReason, "service_unavailable")
    }))

  describe("read asserts (each edits only the stored side)", () => {
    const outcomesFail = (db: Db, runId: string, rule: RegExp) => assert.rejects(getRunStageOutcomes(db, OWNER, runId), assertsOn(rule))

    it("(11) a candidate row exists for a stage whose result says not_saved", () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "candidates", candidatesInput())
        await db.execute(sql`update stage_results set save_state = 'not_saved', save_reason = 'abandoned', artifact_state = 'unverified', answer_status = null, sources = '[]'::jsonb, manifest_id = null, n_saved = 0 where step = 'stage1_candidates'`)
        await outcomesFail(db, runId, /candidate|saved|stage/i)
      }))

    it("(11) saved, but the manifest's job result hash is not the committed one (the stage_jobs row edited)", () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "candidates", candidatesInput())
        await db.execute(sql`update stage_jobs set result_sha256 = ${"a".repeat(64)} where step = 'stage1_candidates'`)
        await outcomesFail(db, runId, /result_sha256|hash|committed/i)
      }))

    it("(11) saved overlap, but the record's result hash is not the committed one", () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "treatment_overlap", overlapInput())
        await db.execute(sql`update stage_jobs set result_sha256 = ${"b".repeat(64)} where step = 'stage1_treatment_overlap'`)
        await outcomesFail(db, runId, /result_sha256|hash|committed/i)
      }))

    it("(11) saved, but the record is gone (the overlap record deleted: its reference must not dangle silently)", () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "treatment_overlap", overlapInput())
        await db.execute(sql`set session_replication_role = replica`) // lets the delete past the foreign key: only the stored side is broken
        await db.execute(sql`delete from overlap_records`)
        await db.execute(sql`set session_replication_role = origin`)
        await outcomesFail(db, runId, /record|overlap|saved/i)
      }))

    // The stored rules are CHECKs; they are re-asserted on read, so drop every CHECK and break one rule at a time.
    const checkBreaks: [string, string, RegExp, "saved"?][] = [
      ["acceptance outside the three words", "acceptance = 'maybe'", /acceptance/i],
      ["an unknown artifact_state", "artifact_state = 'mostly'", /artifact_state|artifact/i],
      ["an unknown save_state", "save_state = 'half'", /save_state|saved/i],
      ["not_saved without a reason", "save_reason = null", /reason/i],
      ["n_saved over 100", "n_saved = 101", /n_saved|100/i],
      ["a stage that says saved with no record id", "save_state = 'saved', save_reason = null, manifest_id = null, overlap_record_id = null", /saved|record/i],
      ["a saved stage with a reason", "save_reason = 'abandoned'", /reason|saved/i, "saved"],
    ]
    for (const [what, set, rule, base] of checkBreaks) {
      it(`(11) ${what}`, () =>
        world(async ({ db, runId }) => {
          if (base === "saved") await save(db, runId, "treatment_overlap", overlapInput())
          else {
            const [{ id }] = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where step = 'stage1_treatment_overlap'`)
            await recordNotSaved(db, keyFor(runId, "treatment_overlap"), id, "artifact_gone")
          }
          const checks = await rowsOf<{ conname: string }>(db, sql`select conname from pg_constraint where conrelid = 'stage_results'::regclass and contype = 'c'`)
          assert.ok(checks.length > 0, "stage_results has CHECKs")
          for (const { conname } of checks) await db.execute(sql.raw(`alter table stage_results drop constraint "${conname}"`))
          await db.execute(sql.raw(`update stage_results set ${set}`))
          await outcomesFail(db, runId, rule)
        }))
    }
  })
})
