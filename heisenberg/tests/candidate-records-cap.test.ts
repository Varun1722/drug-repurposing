// 008b failure case (7): the per-run cap on saved candidate rows (CANDIDATES_PER_RUN_MAX = 100, Deep's cap), by the
// pure preparation, by the database trigger `candidate_hypotheses_run_cap` (AFTER INSERT, so a replayed save on a full
// run is not refused), and by the read assert. Written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 008-durable-workflow.md, 008b) by an independent author, against a real Postgres (PGlite) with the real migrations.

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"
import {
  CANDIDATES_PER_RUN_MAX,
  CandidateRecordError,
  getRunCandidates,
  prepareCandidateRecords,
  saveRecordedCandidate,
} from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import { saveStageOutput } from "../lib/stage-results"
import { newTestDb } from "./_db"
import {
  CAND_FIXTURE,
  OTHER_OWNER,
  OWNER,
  type Obj,
  WEB_PIN,
  candidatesInput,
  candidatesRequest,
  canonical,
  count,
  doneJob,
  keyFor,
  pgCode,
  pgText,
  resultWithRows,
  rowsOf,
  sha256,
  thrown,
} from "./_stage1-results"

const kind = (expected: string) => (err: unknown) => {
  assert.ok(err instanceof CandidateRecordError, `CandidateRecordError, got ${String(err)}`)
  assert.equal(err.kind, expected)
  return true
}

/** The bulk-save arguments for `n` rows: top_k wide enough that only the cap (not the request) limits it. */
const bulk = (n: number, topK = 1000) => candidatesInput(resultWithRows(n), { ...candidatesRequest(), top_k: topK })
const prepareInput = (n: number, topK = 1000): Obj => {
  const { kind: _k, ...rest } = bulk(n, topK)
  return { ...rest, parentRunId: null }
}

async function withFullRun(fn: (db: Db, runId: string) => Promise<void>): Promise<void> {
  const { db, close } = await newTestDb()
  try {
    const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
    const input = bulk(100, 100)
    await doneJob(db, keyFor(runId, "candidates"), input.request, input.result, input.jobId)
    const saved = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
    assert.equal(saved?.saveState, "saved")
    assert.equal(saved?.nSaved, 100)
    assert.equal(await count(db, "candidate_hypotheses"), 100)
    await fn(db, runId)
  } finally {
    await close()
  }
}

describe("prepareCandidateRecords (pure)", () => {
  it("(7) the cap is 100 and the preparation of 100 rows keeps every row, in result order, with canonical text", () => {
    assert.equal(CANDIDATES_PER_RUN_MAX, 100)
    const input = prepareInput(100, 100)
    const prepared = prepareCandidateRecords(input)
    assert.equal(prepared.rows.length, 100)
    assert.deepEqual(
      prepared.rows.map((r) => r.row.drug_ec_id),
      input.result.candidates.map((r: Obj) => r.drug_ec_id)
    )
    for (const [i, r] of prepared.rows.entries()) {
      assert.equal(r.list, "candidates")
      assert.equal(r.rowJson, canonical(input.result.candidates[i]))
    }
    assert.equal(prepared.manifestJson, canonical(prepared.manifest))
    const { candidates: _c, known_controls: _k, excluded: _e, ...envelope } = input.result
    assert.deepEqual(prepared.manifest.envelope, envelope, "the manifest keeps the envelope, not the three lists")
    assert.equal(prepared.manifest.result_sha256, sha256(canonical(input.result)))
  })

  it("(7) 101 rows in one result: over_cap, however wide top_k is", () => {
    assert.throws(() => prepareCandidateRecords(prepareInput(101, 1000)), kind("over_cap"))
    assert.throws(() => prepareCandidateRecords(prepareInput(150, 1000)), kind("over_cap"))
  })

  it("(7) manifest plus rows over the byte cap: over_cap, counted in UTF-8 bytes", () => {
    const input = prepareInput(3, 100)
    // 1 UTF-16 unit, 3 UTF-8 bytes each: 100,000 of them are 300 KB, over 256 KiB, though under it in characters.
    input.result.txgnn_withheld[0].reason = "€".repeat(100_000)
    assert.throws(() => prepareCandidateRecords(input), kind("over_cap"))
  })

  it("(14) a result whose status is not ok is refused as invalid (nothing to prepare)", () => {
    const input = prepareInput(2, 100)
    input.result.status = "choose"
    assert.throws(() => prepareCandidateRecords(input), kind("invalid"))
  })

  it("(14) a result for another query than the request is refused as invalid", () => {
    const input = prepareInput(2, 100)
    input.request.query = "psoriasis"
    assert.throws(() => prepareCandidateRecords(input), kind("invalid"))
  })
})

describe("the per-run cap in storage", () => {
  it("(7) 100 rows save under one manifest and read back, each equal to its artifact row", async () => {
    await withFullRun(async (db, runId) => {
      assert.equal(await count(db, "run_manifests"), 1)
      const stored = await getRunCandidates(db, OWNER, runId)
      assert.ok(stored)
      assert.equal(stored.length, 100)
      const want = new Map(bulk(100, 100).result.candidates.map((r: Obj) => [r.drug_ec_id, canonical(r)]))
      for (const c of stored) assert.equal(canonical(c.row), want.get(c.row.drug_ec_id), c.row.drug_ec_id)
      assert.equal(new Set(stored.map((c) => c.manifestId)).size, 1)
    })
  })

  it("(7) a replay of the 100-row save on the full run returns the same ids and adds nothing (the trigger must not fire for conflicting rows)", async () => {
    await withFullRun(async (db, runId) => {
      const before = await rowsOf<{ id: string }>(db, sql`select id from candidate_hypotheses where run_id = ${runId} order by id`)
      const manifestsBefore = await rowsOf<{ id: string }>(db, sql`select id from run_manifests where run_id = ${runId}`)
      const idsBefore = (await getRunCandidates(db, OWNER, runId))!.map((c) => c.candidateId).sort()
      const input = bulk(100, 100)
      const again = await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never)
      assert.equal(again?.saveState, "saved", "the replay is a save, not an over_cap refusal")
      assert.equal(again?.manifestId, manifestsBefore[0].id)
      assert.deepEqual((await getRunCandidates(db, OWNER, runId))!.map((c) => c.candidateId).sort(), idsBefore)
      assert.deepEqual(await rowsOf(db, sql`select id from candidate_hypotheses where run_id = ${runId} order by id`), before)
      assert.equal(await count(db, "run_manifests"), 1)
      assert.equal(await count(db, "stage_results"), 1)
    })
  })

  it("(7) the same replay as bare SQL: ON CONFLICT DO UPDATE on 100 existing rows of a full run is not refused", async () => {
    await withFullRun(async (db, runId) => {
      await db.execute(sql`
        INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256)
        SELECT run_id, manifest_id, list, drug_ec_id, row, row_sha256 FROM candidate_hypotheses WHERE run_id = ${runId}
        ON CONFLICT (manifest_id, list, drug_ec_id) DO UPDATE SET row_sha256 = candidate_hypotheses.row_sha256`)
      assert.equal(await count(db, "candidate_hypotheses"), 100)
    })
  })

  it("(7) a 101st new row through saveRecordedCandidate (a second manifest for the run): over_cap, nothing written", async () => {
    await withFullRun(async (db, runId) => {
      const second = {
        request: CAND_FIXTURE.request,
        jobId: "another-job",
        recordedAt: CAND_FIXTURE.recorded_at,
        result: structuredClone(CAND_FIXTURE.result),
        pick: { list: "candidates" as const, drugEcId: "EC:01600" },
        code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
        policy: CAND_FIXTURE.pins.policy,
        budget: CAND_FIXTURE.pins.budget,
        parentRunId: null,
      }
      await assert.rejects(saveRecordedCandidate(db, OWNER, runId, second), kind("over_cap"))
      assert.equal(await count(db, "candidate_hypotheses"), 100)
      assert.equal(await count(db, "run_manifests"), 1, "the second manifest rolled back with its row (one statement)")
    })
  })

  it("(7) a second 100-row bulk save for the same run (another round) is refused or recorded not_saved: 100 rows, no second manifest", async () => {
    await withFullRun(async (db, runId) => {
      const input: Obj = { ...bulk(100, 100), jobId: "round-two-job" }
      const key = keyFor(runId, "candidates", 2)
      await doneJob(db, key, input.request, input.result, input.jobId)
      let outcome: string
      try {
        const out = await saveStageOutput(db, OWNER, key, input as never)
        assert.equal(out?.saveState, "not_saved")
        outcome = `not_saved/${out?.saveReason}`
        assert.equal(out?.saveReason, "record_refused")
      } catch (err) {
        kind("over_cap")(err)
        outcome = "over_cap"
      }
      assert.ok(outcome)
      assert.equal(await count(db, "candidate_hypotheses"), 100)
      assert.equal(await count(db, "run_manifests"), 1)
    })
  })

  it("(7) a 101-row bulk save writes no record: not_saved with record_refused, no row, no manifest", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
      const input = bulk(101)
      const key = keyFor(runId, "candidates")
      await doneJob(db, key, input.request, input.result, input.jobId)
      const out = await saveStageOutput(db, OWNER, key, input as never)
      assert.equal(out?.saveState, "not_saved")
      assert.equal(out?.saveReason, "record_refused")
      assert.equal(out?.manifestId, null)
      assert.equal(out?.nSaved, 0)
      assert.equal(await count(db, "candidate_hypotheses"), 0)
      assert.equal(await count(db, "run_manifests"), 0)
      assert.equal(await count(db, "stage_results"), 1)
    } finally {
      await close()
    }
  })

  it("(7) the trigger holds when SQL bypasses the application: a raw 101st row raises check_violation `candidate_hypotheses_run_cap`", async () => {
    await withFullRun(async (db, runId) => {
      const [{ manifest_id }] = await rowsOf<{ manifest_id: string }>(db, sql`select manifest_id from candidate_hypotheses where run_id = ${runId} limit 1`)
      const row = JSON.stringify(resultWithRows(1).candidates[0])
      const err = await thrown(() =>
        db.execute(sql`INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256)
          VALUES (${runId}, ${manifest_id}, 'excluded', 'EC:30000', ${row}::jsonb, ${sha256(canonical(JSON.parse(row)))})`)
      )
      assert.equal(pgCode(err), "23514", pgText(err))
      assert.match(pgText(err), /candidate_hypotheses_run_cap/)
      assert.equal(await count(db, "candidate_hypotheses"), 100)
    })
  })

  it("(7) a raw statement inserting two new rows on a run holding 99 fails as a whole", async () => {
    await withFullRun(async (db, runId) => {
      const [{ id }] = await rowsOf<{ id: string }>(db, sql`select id from candidate_hypotheses where run_id = ${runId} limit 1`)
      await db.execute(sql`delete from candidate_hypotheses where id = ${id}`)
      assert.equal(await count(db, "candidate_hypotheses"), 99)
      const [{ manifest_id }] = await rowsOf<{ manifest_id: string }>(db, sql`select manifest_id from candidate_hypotheses where run_id = ${runId} limit 1`)
      const row = JSON.stringify(resultWithRows(1).candidates[0])
      const err = await thrown(() =>
        db.execute(sql`INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256)
          SELECT ${runId}, ${manifest_id}, 'excluded', 'EC:3000' || g, ${row}::jsonb, ${sha256(canonical(JSON.parse(row)))}
          FROM generate_series(1, 2) g`)
      )
      assert.match(pgText(err), /candidate_hypotheses_run_cap/)
      assert.equal(await count(db, "candidate_hypotheses"), 99, "the first of the two did not stay")
    })
  })

  it("(7) the cap is per run: another run of the same owner saves its own 100", async () => {
    await withFullRun(async (db) => {
      const other = await createRun(db, OWNER, "another disease", undefined, { approve: true })
      const input = bulk(100, 100)
      const key = keyFor(other, "candidates")
      await doneJob(db, key, input.request, input.result, input.jobId)
      const out = await saveStageOutput(db, OWNER, key, input as never)
      assert.equal(out?.saveState, "saved")
      assert.equal(await count(db, "candidate_hypotheses"), 200)
    })
  })

  it("(7) another owner's run and a missing run: null, nothing written", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
      const input = bulk(3, 100)
      const key = keyFor(runId, "candidates")
      await doneJob(db, key, input.request, input.result, input.jobId)
      assert.equal(await saveStageOutput(db, OTHER_OWNER, key, input as never), null)
      const missing = keyFor("11111111-2222-4333-8444-555555555555", "candidates")
      assert.equal(await saveStageOutput(db, OWNER, missing, input as never), null)
      for (const table of ["candidate_hypotheses", "run_manifests", "stage_results"]) assert.equal(await count(db, table), 0, table)
    } finally {
      await close()
    }
  })

  it("(7) getRunCandidates asserts at most 100 rows for a run, even if the trigger was bypassed", async () => {
    await withFullRun(async (db, runId) => {
      await db.execute(sql`alter table candidate_hypotheses disable trigger candidate_hypotheses_run_cap`)
      const [{ manifest_id }] = await rowsOf<{ manifest_id: string }>(db, sql`select manifest_id from candidate_hypotheses where run_id = ${runId} limit 1`)
      const row = resultWithRows(1).candidates[0]
      row.drug_ec_id = "EC:30000" // consistent with its column, so only the count can trip the read
      await db.execute(sql`INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256)
        VALUES (${runId}, ${manifest_id}, 'excluded', 'EC:30000', ${JSON.stringify(row)}::jsonb, ${sha256(canonical(row))})`)
      assert.equal(await count(db, "candidate_hypotheses"), 101)
      const err = await thrown(() => getRunCandidates(db, OWNER, runId))
      assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
      assert.match(err.message, /100|cap|at most/i)
    })
  })
})
