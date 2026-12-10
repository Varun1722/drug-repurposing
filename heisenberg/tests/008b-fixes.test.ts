// 008b review-fix round (local://008b-fixes.md), storage-level cases: S3 compareOverlap field paths, S4 the envelope with
// zero rows read through outcomes, S5 the worker's answer word, S6 the `unverified` artifact state, S7 the pin values kept,
// S8 the narrowed catches, S9 the overlap record gate on replay, S11 deletion and the job/result pair check.
// (S1, S2, S4's save-time compare and S8's transient error need the workflow harness: tests/stage1-job-workflow-008b.test.ts;
// S10 is tests/candidate-service.test.ts and tests/stage1-routes.test.ts.)
// Written from the fix spec alone by an independent author. Every read-side case edits only the stored side with the row's
// own hashes recomputed, so no earlier check can see it; the message or path is asserted.

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"
import { getRunCandidates, getRunManifest } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { getRunOverlapRecord } from "../lib/overlap-records"
import { createRun, deleteRun, deleteRunsOf } from "../lib/runs"
import { failStageJob, reserveStageJob, sweepStageJobs } from "../lib/stage-jobs"
import { classifyArtifact, compareStoredToArtifact, getRunStageOutcomes, recordNotSaved, saveStageOutput } from "../lib/stage-results"
import { newTestDb } from "./_db"
import { digestOf } from "./_stage1-double"
import {
  EPOCH,
  IN_FLIGHT_MAX,
  OTHER_OWNER,
  OWNER,
  type Obj,
  bytesOf,
  candidatesInput,
  committed,
  candidatesRequest,
  candidatesResult,
  canonical,
  count,
  doneJob,
  keyFor,
  noEvidenceResult,
  overlapInput,
  overlapRequest,
  overlapResult,
  pgCode,
  pgText,
  rowsOf,
  runWithDoneJobs,
  sha256,
  thrown,
  CAND_FIXTURE,
  OVERLAP_FIXTURE,
} from "./_stage1-results"

const MATRIX_SNAPSHOT = "d6b121bf38112cf28e7c813d0a062651757c52a1"
const DISEASE_LIST = "c302a048c4018c94c855635a14849ca4a848e95f"
const DRUG_LIST = "25640b38181d9953566f21aa7d363b13ab4640be"
const TXGNN_TABLE = "txgnn-dev-scores-ebfafbbee312"

const assertsOn = (rule: RegExp) => (err: unknown) => {
  assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
  assert.match(err.message, rule)
  return true
}
const save = (db: Db, runId: string, kind: "candidates" | "treatment_overlap", input: Obj, owner = OWNER) =>
  saveStageOutput(db, owner, keyFor(runId, kind), input as never)
const stageRows = (db: Db, runId: string) => rowsOf<Obj>(db, sql`select * from stage_results where run_id = ${runId} order by step, round`)
const jobId = async (db: Db, runId: string, step: string) =>
  (await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and step = ${step}`))[0].id

async function world(fn: (w: { db: Db; runId: string }) => Promise<void>): Promise<void> {
  const { db, close } = await newTestDb()
  try {
    const { runId } = await runWithDoneJobs(db)
    await fn({ db, runId })
  } finally {
    await close()
  }
}
async function worldFor(kind: "candidates" | "treatment_overlap", result: Obj, request: Obj, fn: (w: { db: Db; runId: string; input: Obj }) => Promise<void>) {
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

// ---------------------------------------------------------------------------------------------------------------------
describe("S3 compareOverlap: each stored field edited alone names its path (the record's own hashes recomputed)", () => {
  const editOverlap = async (db: Db, runId: string, mutate: (result: Obj) => void) => {
    const [r] = await rowsOf<{ id: string; record: Obj }>(db, sql`select id, record from overlap_records where run_id = ${runId}`)
    const rec = structuredClone(r.record)
    mutate(rec.result)
    const json = canonical(rec.result)
    rec.result_sha256 = sha256(json)
    rec.result_bytes = bytesOf(json)
    await db.execute(sql`update overlap_records set record = ${JSON.stringify(rec)}::jsonb, record_sha256 = ${sha256(canonical(rec))} where id = ${r.id}`)
  }
  const cases: [string, RegExp, (r: Obj) => void][] = [
    ["result.status", /result\.status/, (r) => void (r.status = "no_evidence")],
    ["result.reason", /result\.reason/, (r) => void (r.reason = "no_similar_disease_knows_another_drug")],
    ["snapshot.nodes_sha256", /snapshot\.nodes_sha256/, (r) => void (r.snapshot.nodes_sha256 = "0".repeat(64))],
    ["settings.top_k", /settings\.top_k/, (r) => void (r.settings.top_k = 11)],
    ["controls", /controls/, (r) => void (r.controls[0].drug_name = "Edited")],
    ["population", /population/, (r) => void (r.population.n_unsupported += 1)],
    ["common_pool", /common_pool/, (r) => void (r.common_pool.n_pool += 1)],
    ["knowledge", /knowledge/, (r) => void (r.knowledge.n_pairs += 1)],
    ["n_donors", /n_donors/, (r) => void (r.n_donors += 1)],
    ["donors", /donors/, (r) => void (r.donors[0].n_shared += 1)],
    ["rows[1].drug_ec_id", /rows\[1\]\.drug_ec_id/, (r) => void (r.rows[1].drug_ec_id = "EC:99999")],
    ["rows[1].drug_name", /rows\[1\]\.drug_name/, (r) => void (r.rows[1].drug_name = "Edited")],
    ["rows[1].drug_curie", /rows\[1\]\.drug_curie/, (r) => void (r.rows[1].drug_curie = "CHEBI:1")],
    ["rows[1].drugbank_id", /rows\[1\]\.drugbank_id/, (r) => void (r.rows[1].drugbank_id = "DB99999")],
    ["rows[1].score", /rows\[1\]\.score/, (r) => void (r.rows[1].score += 0.000000001)],
    ["rows[1].rank", /rows\[1\]\.rank\b(?!_)/, (r) => void (r.rows[1].rank = 3)],
    ["rows[1].rank_lo", /rows\[1\]\.rank_lo/, (r) => void (r.rows[1].rank_lo = 1)],
    ["rows[1].rank_hi", /rows\[1\]\.rank_hi/, (r) => void (r.rows[1].rank_hi = 5)],
    ["rows[1].tied", /rows\[1\]\.tied/, (r) => void (r.rows[1].tied = !r.rows[1].tied)],
    ["rows[1].in_common_pool", /rows\[1\]\.in_common_pool/, (r) => void (r.rows[1].in_common_pool = !r.rows[1].in_common_pool)],
    ["rows[1].trained_negative_for", /rows\[1\]\.trained_negative_for/, (r) => void r.rows[1].trained_negative_for.push("MONDO:0000001")],
    ["rows[1].donor_group_ids", /rows\[1\]\.donor_group_ids/, (r) => void r.rows[1].donor_group_ids.push("extra")],
  ]
  for (const [name, path, mutate] of cases) {
    it(`${name}`, () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "treatment_overlap", overlapInput())
        await editOverlap(db, runId, mutate)
        const [rec] = (await getRunOverlapRecord(db, OWNER, runId))!
        assert.throws(() => compareStoredToArtifact("treatment_overlap", rec, overlapResult(), committed("treatment_overlap")), assertsOn(path))
      }))
  }

  it("a field no field-by-field check holds (disease.name) is caught last, by the whole-result hash", () =>
    world(async ({ db, runId }) => {
      await save(db, runId, "treatment_overlap", overlapInput())
      await editOverlap(db, runId, (r) => void (r.disease.name = "Edited"))
      const [rec] = (await getRunOverlapRecord(db, OWNER, runId))!
      assert.throws(() => compareStoredToArtifact("treatment_overlap", rec, overlapResult(), committed("treatment_overlap")), assertsOn(/sha256|hash/i))
    }))

  const committedCases: [string, RegExp, (c: Obj) => void][] = [
    ["job_id", /job_id differs from the committed/, (c) => void (c.jobId = "another-job")],
    ["request", /committed request at request\.top_k/, (c) => void (c.request.top_k = 11)],
    ["code", /committed code at code\./, (c) => void (c.code.web = { state: "pinned", value: "f".repeat(40) })],
  ]
  for (const [name, path, mutate] of committedCases) {
    it(`the committed ${name} differs from the stored record's`, () =>
      world(async ({ db, runId }) => {
        await save(db, runId, "treatment_overlap", overlapInput())
        const [rec] = (await getRunOverlapRecord(db, OWNER, runId))!
        const c = structuredClone(committed("treatment_overlap")) as Obj
        mutate(c)
        assert.throws(() => compareStoredToArtifact("treatment_overlap", rec, overlapResult(), c as never), assertsOn(path))
      }))
  }

  it("the sweep saw every row field the recorded result has (a new field cannot slip past this list)", () => {
    const rowFields = Object.keys(OVERLAP_FIXTURE.result.rows[0]).sort()
    const covered = cases.filter(([n]) => n.startsWith("rows[1].")).map(([n]) => n.slice("rows[1].".length)).sort()
    assert.ok(covered.length > 0)
    assert.deepEqual(covered, rowFields)
  })
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S4 a saved candidates stage with zero rows is still checked on read", () => {
  const zeroRows = () => {
    const result = candidatesResult()
    result.candidates = []
    return { result, request: { ...candidatesRequest(), top_k: 0 } }
  }
  const zeroWorld = (fn: (w: { db: Db; runId: string; manifestId: string }) => Promise<void>) => {
    const { result, request } = zeroRows()
    return worldFor("candidates", result, request, async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveState, "saved", JSON.stringify(out))
      assert.equal(out?.nSaved, 0)
      assert.ok(out?.manifestId, "a manifest is saved even with no rows")
      assert.equal(await count(db, "candidate_hypotheses"), 0)
      await fn({ db, runId, manifestId: out.manifestId })
    })
  }
  const editManifest = async (db: Db, id: string, mutate: (m: Obj) => void, rehash = true) => {
    const [r] = await rowsOf<{ manifest: Obj }>(db, sql`select manifest from run_manifests where id = ${id}`)
    const m = structuredClone(r.manifest)
    mutate(m)
    await db.execute(sql`update run_manifests set manifest = ${JSON.stringify(m)}::jsonb, manifest_sha256 = ${rehash ? sha256(canonical(m)) : "e".repeat(64)} where id = ${id}`)
  }

  it("a top_k 0 save works and reads clean", () =>
    zeroWorld(async ({ db, runId }) => {
      const [c] = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.equal((c.artifact as Obj).saveState, "saved")
      assert.equal((c.artifact as Obj).nSaved, 0)
    }))

  const zeroCases: [string, RegExp, (m: Obj) => void][] = [
    ["envelope.status", /envelope\.status/, (m) => void (m.envelope.status = "choose")],
    ["envelope.query", /envelope\.query/, (m) => void (m.envelope.query = "psoriasis")],
    ["envelope.disease.mondo_id", /disease\.mondo_id/, (m) => void (m.envelope.disease.mondo_id = "MONDO:0000001")],
    ["envelope.unscored_known[0].label", /unscored_known/, (m) => void (m.envelope.unscored_known[0].label = "known_negative")],
    ["envelope.txgnn_withheld", /txgnn_withheld/, (m) => void (m.envelope.txgnn_withheld = m.envelope.txgnn_withheld.slice(1))],
    ["request.top_k", /request\.top_k/, (m) => void (m.request.top_k = 5)],
    ["result_sha256", /result_sha256/, (m) => void (m.result_sha256 = "c".repeat(64))],
    ["job_id", /job_id/, (m) => void (m.job_id = "another-job")],
  ]
  for (const [path, rule, mutate] of zeroCases) {
    it(`compare with zero rows: the stored manifest's ${path} edited alone is named`, () => {
      const { result, request } = zeroRows()
      return worldFor("candidates", result, request, async ({ db, runId, input }) => {
        const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
        await editManifest(db, out!.manifestId!, mutate)
        const manifest = (await getRunManifest(db, OWNER, runId, out!.manifestId!))!
        const c = { jobId: input.jobId as string, request: input.request, code: input.code }
        assert.throws(() => compareStoredToArtifact("candidates", { manifest, rows: [] }, result, c as never), assertsOn(rule))
      })
    })
  }

  it("the stored manifest's own hash edited (zero rows): the outcomes read throws, naming the manifest", () =>
    zeroWorld(async ({ db, runId, manifestId }) => {
      await editManifest(db, manifestId, (m) => void (m.envelope.status = "edited"), false)
      await assert.rejects(getRunStageOutcomes(db, OWNER, runId), assertsOn(/manifest/i))
    }))

  it("the committed job hash is not the manifest's result_sha256 (zero rows): the outcomes read throws", () =>
    zeroWorld(async ({ db, runId }) => {
      await db.execute(sql`update stage_jobs set result_sha256 = ${"a".repeat(64)} where step = 'stage1_candidates'`)
      await assert.rejects(getRunStageOutcomes(db, OWNER, runId), assertsOn(/result_sha256|hash|committed/i))
    }))

  it("the manifest is gone while the stage says saved (zero rows): the outcomes read throws instead of reading nothing", () =>
    zeroWorld(async ({ db, runId }) => {
      await db.execute(sql`set session_replication_role = replica`)
      await db.execute(sql`delete from run_manifests`)
      await db.execute(sql`set session_replication_role = origin`)
      await assert.rejects(getRunStageOutcomes(db, OWNER, runId), assertsOn(/manifest|saved/i))
    }))
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S5 the worker's answer word is stored, not an invented one", () => {
  const noAnswer = (status: "choose" | "unresolved" | "not_covered") => {
    const r = candidatesResult()
    Object.assign(r, { status, disease: null, candidates: [], known_controls: [], excluded: [], coverage: null, txgnn: null })
    if (status === "choose") r.choices = [CAND_FIXTURE.result.disease]
    r.matrix.status = "not_checked"
    return r
  }

  it("choose and unresolved are distinguishable: classifyArtifact, the stored column and the outcomes view all carry the word", async () => {
    const seen: string[] = []
    for (const status of ["choose", "unresolved"] as const) {
      const r = noAnswer(status)
      const out = classifyArtifact("candidates", candidatesRequest(), r)
      assert.equal(out.answerStatus, status)
      assert.equal(out.artifactState, "no_answer")
      assert.deepEqual(out.sources, [])
      await worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
        const saved = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
        assert.equal(saved?.saveReason, "no_answer")
        assert.equal(saved?.answerStatus, status)
        assert.equal((await stageRows(db, runId))[0].answer_status, status)
        assert.deepEqual((await stageRows(db, runId))[0].sources, [])
        const [view] = (await getRunStageOutcomes(db, OWNER, runId))!
        assert.equal((view.artifact as Obj).answerStatus, status)
        assert.equal(view.artifact.state, "no_answer")
        seen.push(status)
      })
    }
    assert.deepEqual(seen, ["choose", "unresolved"])
  })

  it("an ok candidates save stores `ok`; an overlap no_evidence save stores `no_evidence` and no sources", () =>
    world(async ({ db, runId }) => {
      assert.equal((await save(db, runId, "candidates", candidatesInput()))?.answerStatus, "ok")
      assert.equal((await stageRows(db, runId))[0].answer_status, "ok")
      await worldFor("treatment_overlap", noEvidenceResult(), overlapRequest(), async (w) => {
        const out = await saveStageOutput(w.db, OWNER, keyFor(w.runId, "treatment_overlap"), w.input as never)
        assert.equal(out?.answerStatus, "no_evidence")
        assert.deepEqual(out?.sources, [])
        assert.equal((await stageRows(w.db, w.runId))[0].answer_status, "no_evidence")
      })
    }))

  it("an ok both-models result with a null txgnn block: {txgnn, absent, block_null}, partial, status ok", () => {
    const r = candidatesResult()
    r.txgnn = null
    const out = classifyArtifact("candidates", candidatesRequest(), r)
    assert.equal(out.artifactState, "partial")
    assert.equal(out.answerStatus, "ok")
    assert.deepEqual(out.sources.find((s) => s.source === "txgnn"), { source: "txgnn", status: "absent", reason: "block_null" })
    assert.equal(out.sources.find((s) => s.source === "matrix")?.status, "ok")
  })

  it("a null txgnn block on a not-ok result invents nothing: sources []", () => {
    const out = classifyArtifact("candidates", candidatesRequest(), noAnswer("unresolved"))
    assert.deepEqual(out.sources, [])
  })

  it("a source pin mismatch read the artifact: the answer word stays `ok`", () => {
    const r = candidatesResult()
    r.matrix.snapshot_id = "0".repeat(40)
    return worldFor("candidates", r, candidatesRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveReason, "source_pin_mismatch")
      assert.equal(out?.answerStatus, "ok")
    })
  })

  it("no artifact read: the word is null for every reason that names none", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "reasons", undefined, { approve: true })
      let round = 1
      for (const reason of ["artifact_gone", "artifact_mismatch", "abandoned", "service_unavailable", "internal_error", "bad_response", "unauthorized", "limit_exceeded"] as const) {
        const out = await recordNotSaved(db, keyFor(runId, "candidates", round++), null, reason)
        assert.equal(out.answerStatus, null, reason)
      }
      assert.equal(round, 9)
    }))

  it("the database refuses an answer word outside the five", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "check", undefined, { approve: true })
      const err = await thrown(() =>
        db.execute(sql`insert into stage_results (run_id, step, round, artifact_state, answer_status, sources, save_state, save_reason, n_saved, acceptance)
          values (${runId}, 'stage1_candidates', 1, 'no_answer', 'weird', '[]'::jsonb, 'not_saved', 'no_answer', 0, 'unreviewed')`)
      )
      assert.equal(pgCode(err), "23514")
    }))
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S6 a not-saved view with no trusted artifact is `unverified`, not `no_answer`", () => {
  const REASONS = ["artifact_gone", "artifact_mismatch", "abandoned", "service_unavailable", "internal_error", "bad_response", "unauthorized", "limit_exceeded"] as const

  it("recordNotSaved with every reason but no_answer: unverified, no word, no sources; the outcomes view equals the stored state", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "unverified", undefined, { approve: true })
      for (const [i, reason] of REASONS.entries()) {
        const key = keyFor(runId, "candidates", i + 1)
        await doneJob(db, key, candidatesRequest(), CAND_FIXTURE.result, `job-${i}`)
        const [{ id }] = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where run_id = ${runId} and round = ${i + 1}`)
        const out = await recordNotSaved(db, key, id, reason)
        assert.equal(out.artifactState, "unverified", reason)
        assert.deepEqual(out.sources, [], reason)
      }
      const stored = await stageRows(db, runId)
      assert.equal(stored.length, REASONS.length)
      const views = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.equal(views.length, REASONS.length)
      for (const row of stored) {
        assert.equal(row.artifact_state, "unverified", row.save_reason)
        assert.equal(row.answer_status, null)
        const view = views.find((v) => v.round === row.round)!
        assert.equal(view.artifact.state, row.artifact_state, `the view is the stored state for ${row.save_reason}`)
      }
    }))

  it("no job row at all: unverified too", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "no job", undefined, { approve: true })
      assert.equal((await recordNotSaved(db, keyFor(runId, "candidates"), null, "service_unavailable")).artifactState, "unverified")
    }))

  it("a failed artifact_mismatch job WITH a result row shows the stored state, not `invalid`; without a result row it is `invalid`", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "mismatch", undefined, { approve: true })
      const request = digestOf("candidates", candidatesRequest())
      const withRow = keyFor(runId, "candidates", 2)
      const row = await reserveStageJob(db, withRow, EPOCH, request, IN_FLIGHT_MAX)
      await failStageJob(db, withRow, "artifact_mismatch")
      await recordNotSaved(db, withRow, row!.id, "artifact_mismatch")
      const noRow = keyFor(runId, "candidates", 3)
      await reserveStageJob(db, noRow, EPOCH, request, IN_FLIGHT_MAX)
      await failStageJob(db, noRow, "artifact_mismatch")
      const views = (await getRunStageOutcomes(db, OWNER, runId))!
      assert.equal(views.find((v) => v.round === 2)?.artifact.state, "unverified")
      assert.deepEqual(views.find((v) => v.round === 3)?.artifact, { state: "invalid", reason: "artifact_mismatch" })
    }))

  it("the sweeper's not_saved abandoned row is unverified", () =>
    world(async ({ db, runId }) => {
      await db.execute(sql`update stage_jobs set finished_at = now() - interval '31 minutes'`)
      assert.equal((await sweepStageJobs(db, 30 * 60 * 1000, 100)).unsavedResults, 2)
      const rows = await stageRows(db, runId)
      assert.equal(rows.length, 2)
      for (const row of rows) {
        assert.equal(row.save_reason, "abandoned")
        assert.equal(row.artifact_state, "unverified")
        assert.equal(row.answer_status, null)
      }
    }))

  it("source_pin_mismatch and record_refused keep the classified state and sources: the artifact was intact", async () => {
    const moved = candidatesResult()
    moved.matrix.snapshot_id = "0".repeat(40)
    await worldFor("candidates", moved, candidatesRequest(), async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveReason, "source_pin_mismatch")
      assert.equal(out?.artifactState, "complete")
      assert.deepEqual(out?.sources.map((s) => [s.source, s.status]), [["matrix", "ok"], ["txgnn", "ok"]])
      assert.equal((await getRunStageOutcomes(db, OWNER, runId))![0].artifact.state, "complete")
    })
    await worldFor("candidates", candidatesResult(), { ...candidatesRequest(), query: "psoriasis" }, async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveReason, "record_refused")
      assert.equal(out?.artifactState, "complete")
      assert.equal((await getRunStageOutcomes(db, OWNER, runId))![0].artifact.state, "complete")
    })
  })

  it("`no_answer` is only a worker answer: a candidates choose is no_answer, an artifact_gone row never is", () =>
    world(async ({ db, runId }) => {
      const gone = await recordNotSaved(db, keyFor(runId, "candidates"), await jobId(db, runId, "stage1_candidates"), "artifact_gone")
      assert.notEqual(gone.artifactState, "no_answer")
      assert.equal(classifyArtifact("treatment_overlap", overlapRequest(), noEvidenceResult()).artifactState, "no_answer")
    }))

  it("the database refuses `unverified` when an answer word is stored, and refuses an unknown state", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "check", undefined, { approve: true })
      const err = await thrown(() =>
        db.execute(sql`insert into stage_results (run_id, step, round, artifact_state, sources, save_state, save_reason, n_saved, acceptance)
          values (${runId}, 'stage1_candidates', 1, 'mostly', '[]'::jsonb, 'not_saved', 'abandoned', 0, 'unreviewed')`)
      )
      assert.equal(pgCode(err), "23514")
      // and accepts the new word
      await db.execute(sql`insert into stage_results (run_id, step, round, artifact_state, sources, save_state, save_reason, n_saved, acceptance)
          values (${runId}, 'stage1_candidates', 1, 'unverified', '[]'::jsonb, 'not_saved', 'abandoned', 0, 'unreviewed')`)
    }))
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S7 the pin values are kept for source_pin_mismatch (save_detail {pinned, received}), null otherwise", () => {
  const text = (v: unknown) => JSON.stringify(v)
  const cases: [string, "candidates" | "treatment_overlap", (r: Obj) => void, string, string][] = [
    ["MATRIX snapshot_id", "candidates", (r) => void (r.matrix.snapshot_id = "0".repeat(40)), MATRIX_SNAPSHOT, "0".repeat(40)],
    ["MATRIX disease_list revision", "candidates", (r) => void (r.matrix.reference_revisions.disease_list = "1".repeat(40)), DISEASE_LIST, "1".repeat(40)],
    ["MATRIX drug_list revision", "candidates", (r) => void (r.matrix.reference_revisions.drug_list = "2".repeat(40)), DRUG_LIST, "2".repeat(40)],
    ["TxGNN table_id", "candidates", (r) => void (r.txgnn.source.table_id = "txgnn-dev-scores-000000000000"), TXGNN_TABLE, "txgnn-dev-scores-000000000000"],
    ["overlap matrix_revision", "treatment_overlap", (r) => void (r.snapshot.matrix_revision = "3".repeat(40)), MATRIX_SNAPSHOT, "3".repeat(40)],
    ["overlap drug_list_revision", "treatment_overlap", (r) => void (r.snapshot.drug_list_revision = "4".repeat(40)), DRUG_LIST, "4".repeat(40)],
    ["overlap disease_list_revision", "treatment_overlap", (r) => void (r.snapshot.disease_list_revision = "5".repeat(40)), DISEASE_LIST, "5".repeat(40)],
    ["overlap nodes_sha256", "treatment_overlap", (r) => void (r.snapshot.nodes_sha256 = "6".repeat(64)), OVERLAP_FIXTURE.result.snapshot.nodes_sha256 as string, "6".repeat(64)],
  ]
  for (const [what, kind, edit, pinned, received] of cases) {
    it(`${what}: save_detail holds the pinned value and the artifact's`, () => {
      const r = kind === "candidates" ? candidatesResult() : overlapResult()
      edit(r)
      return worldFor(kind, r, kind === "candidates" ? candidatesRequest() : overlapRequest(), async ({ db, runId, input }) => {
        const out = await saveStageOutput(db, OWNER, keyFor(runId, kind), input as never)
        assert.equal(out?.saveReason, "source_pin_mismatch")
        const detail = out?.saveDetail as Obj
        assert.ok(detail, "save_detail is set")
        assert.deepEqual(Object.keys(detail).sort(), ["pinned", "received"])
        assert.ok(text(detail.pinned).includes(pinned), `pinned ${text(detail.pinned)}`)
        assert.ok(text(detail.received).includes(received), `received ${text(detail.received)}`)
        assert.ok(!text(detail.pinned).includes(received) && !text(detail.received).includes(pinned))
        assert.deepEqual((await stageRows(db, runId))[0].save_detail, detail, "the stored column is what the save returned")
      })
    })
  }

  it("null for a saved stage, a record_refused, a no_answer and a recordNotSaved row", async () => {
    await world(async ({ db, runId }) => {
      assert.equal((await save(db, runId, "candidates", candidatesInput()))?.saveDetail, null)
      const [{ id }] = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where step = 'stage1_treatment_overlap'`)
      assert.equal((await recordNotSaved(db, keyFor(runId, "treatment_overlap"), id, "artifact_gone")).saveDetail, null)
      for (const row of await stageRows(db, runId)) assert.equal(row.save_detail, null)
    })
    await worldFor("candidates", candidatesResult(), { ...candidatesRequest(), query: "psoriasis" }, async ({ db, runId, input }) => {
      const out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(out?.saveReason, "record_refused")
      assert.equal(out?.saveDetail, null)
      assert.equal((await stageRows(db, runId))[0].save_detail, null)
    })
  })

  it("the database refuses save_detail on any reason but source_pin_mismatch", () =>
    world(async ({ db }) => {
      const runId = await createRun(db, OWNER, "check", undefined, { approve: true })
      const err = await thrown(() =>
        db.execute(sql`insert into stage_results (run_id, step, round, artifact_state, sources, save_state, save_reason, save_detail, n_saved, acceptance)
          values (${runId}, 'stage1_candidates', 1, 'unverified', '[]'::jsonb, 'not_saved', 'abandoned', '{"pinned":"a","received":"b"}'::jsonb, 0, 'unreviewed')`)
      )
      assert.equal(pgCode(err), "23514")
      assert.match(pgText(err), /detail/)
    }))
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S8 only the record's own refusals become record_refused", () => {
  it("a save for a stage with no stage_jobs row throws AssertionError and writes nothing", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "no job", undefined, { approve: true })
      await assert.rejects(save(db, runId, "candidates", candidatesInput()), assertsOn(/stage_jobs/i))
      for (const table of ["stage_results", "run_manifests", "candidate_hypotheses", "overlap_records"]) assert.equal(await count(db, table), 0, table)
    } finally {
      await close()
    }
  })

  it("a classify error that is not a parse failure propagates and writes nothing (swept over which read throws)", async () => {
    let rejected = 0
    const outcomes: string[] = []
    for (let nth = 1; nth <= 12; nth++) {
      await worldFor("candidates", candidatesResult(), candidatesRequest(), async ({ db, runId, input }) => {
        let reads = 0
        const result = input.result as Obj
        const status = result.status
        Object.defineProperty(result, "status", {
          enumerable: true,
          get() {
            if (++reads === nth) throw new RangeError("boom-not-zod")
            return status
          },
        })
        let out: unknown
        try {
          out = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
        } catch (err) {
          rejected++
          assert.ok(err instanceof RangeError || String((err as Error)?.cause ?? err).includes("boom-not-zod") || (err as Error).message.includes("boom-not-zod"), String(err))
          assert.equal(await count(db, "stage_results"), 0, `read ${nth}: nothing written`)
          outcomes.push("rejected")
          return
        }
        assert.notEqual((out as Obj | null)?.saveReason, "record_refused", `read ${nth}: a non-parse error became record_refused`)
        outcomes.push("returned")
      })
    }
    assert.ok(rejected > 0, `saw ${rejected} rejections: ${outcomes.join(",")}`)
  })
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S9 the overlap record is written only by the first writer", () => {
  it("a replay with a new recordedAt (another record hash) returns the same ids and leaves one record", () =>
    world(async ({ db, runId }) => {
      const first = await save(db, runId, "treatment_overlap", overlapInput())
      const again = await save(db, runId, "treatment_overlap", { ...overlapInput(), recordedAt: "2026-12-10T08:00:00+00:00" })
      assert.deepEqual(again, first)
      assert.equal(await count(db, "overlap_records"), 1)
      const [{ record }] = (await getRunOverlapRecord(db, OWNER, runId))!
      assert.equal(record.recorded_at, OVERLAP_FIXTURE.provenance.recorded_at, "the first writer's record stands")
      assert.equal(await count(db, "stage_results"), 1)
    }))

  it("a not_saved row first: a later overlap save returns it and writes no record, whatever its recordedAt", () =>
    world(async ({ db, runId }) => {
      const first = await recordNotSaved(db, keyFor(runId, "treatment_overlap"), await jobId(db, runId, "stage1_treatment_overlap"), "abandoned")
      for (const recordedAt of [OVERLAP_FIXTURE.provenance.recorded_at, "2026-12-10T08:00:00+00:00"]) {
        assert.deepEqual(await save(db, runId, "treatment_overlap", { ...overlapInput(), recordedAt }), first)
      }
      assert.equal(await count(db, "overlap_records"), 0)
      assert.equal(await count(db, "stage_results", `run_id = '${runId}' and step = 'stage1_treatment_overlap'`), 1)
    }))
})

// ---------------------------------------------------------------------------------------------------------------------
describe("S11 deleting a run removes everything it holds; a result's job pair is checked on read", () => {
  const everything = ["candidate_hypotheses", "run_manifests", "overlap_records", "stage_results", "stage_jobs"] as const
  const fill = async (db: Db, owner: string) => {
    const runId = await createRun(db, owner, "rheumatoid arthritis", undefined, { approve: true })
    await doneJob(db, keyFor(runId, "candidates"), candidatesRequest(), CAND_FIXTURE.result, CAND_FIXTURE.job_id)
    await doneJob(db, keyFor(runId, "treatment_overlap"), overlapRequest(), OVERLAP_FIXTURE.result, OVERLAP_FIXTURE.provenance.job_id)
    assert.equal((await saveStageOutput(db, owner, keyFor(runId, "candidates"), candidatesInput() as never))?.saveState, "saved")
    assert.equal((await saveStageOutput(db, owner, keyFor(runId, "treatment_overlap"), overlapInput() as never))?.saveState, "saved")
    return runId
  }
  const held = async (db: Db, runId: string) => {
    const out: Record<string, number> = {}
    for (const t of everything) out[t] = await count(db, t, `run_id = '${runId}'`)
    return out
  }

  it("deleteRun removes candidates, manifest, overlap record, stage results and jobs of that run only", async () => {
    const { db, close } = await newTestDb()
    try {
      const mine = await fill(db, OWNER)
      const theirs = await fill(db, OTHER_OWNER)
      const before = await held(db, mine)
      assert.deepEqual(before, { candidate_hypotheses: 1, run_manifests: 1, overlap_records: 1, stage_results: 2, stage_jobs: 2 })
      assert.equal(await deleteRun(db, OWNER, mine), true)
      assert.deepEqual(await held(db, mine), { candidate_hypotheses: 0, run_manifests: 0, overlap_records: 0, stage_results: 0, stage_jobs: 0 })
      assert.deepEqual(await held(db, theirs), before, "another owner's run is untouched")
    } finally {
      await close()
    }
  })

  it("deleteRunsOf removes the same for every run of the owner and no one else's", async () => {
    const { db, close } = await newTestDb()
    try {
      const a = await fill(db, OWNER)
      const b = await fill(db, OWNER)
      const theirs = await fill(db, OTHER_OWNER)
      assert.equal(await deleteRunsOf(db, OWNER), 2)
      for (const runId of [a, b]) assert.ok(Object.values(await held(db, runId)).every((n) => n === 0), runId)
      assert.equal((await held(db, theirs)).stage_results, 2)
      assert.equal((await getRunCandidates(db, OTHER_OWNER, theirs))!.length, 1)
    } finally {
      await close()
    }
  })

  it("a result row whose stage_job_id is another stage's job: the outcomes read throws, naming the job", () =>
    world(async ({ db, runId }) => {
      await save(db, runId, "candidates", candidatesInput())
      const other = await jobId(db, runId, "stage1_treatment_overlap")
      await db.execute(sql`update stage_results set stage_job_id = ${other} where step = 'stage1_candidates'`)
      await assert.rejects(getRunStageOutcomes(db, OWNER, runId), assertsOn(/job/i))
    }))
})
