// 008b, lib/overlap-records.ts (failure case 12): 007d's treatment-overlap result as its own versioned run record.
// The pure preparation (validation, the byte cap, the hashes) and the reader (re-hashes each record; one statement;
// null for a run that is not the caller's). Written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 008-durable-workflow.md, 008b, "Storage" and "Records") and local://008b-interfaces.md by an independent author.
// Hashes are computed here with an independent canonical JSON. Each read assert has a test that edits only the stored
// side, keeping every earlier hash right.

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"
import type { Db } from "../lib/db"
import {
  OVERLAP_RECORD_BYTES_MAX,
  OVERLAP_RECORD_VERSION,
  OverlapRecordError,
  getRunOverlapRecord,
  prepareOverlapRecord,
} from "../lib/overlap-records"
import { createRun } from "../lib/runs"
import { saveStageOutput } from "../lib/stage-results"
import { newNeonHttpTestDb } from "./_neon-http"
import { newTestDb } from "./_db"
import {
  CAND_FIXTURE,
  OTHER_OWNER,
  OVERLAP_FIXTURE,
  OWNER,
  WEB_PIN,
  type Obj,
  bytesOf,
  canonical,
  doneJob,
  keyFor,
  noEvidenceResult,
  overlapInput,
  overlapRequest,
  overlapResult,
  rowsOf,
  runWithDoneJobs,
  sha256,
  thrown,
} from "./_stage1-results"

const input = (result: Obj = overlapResult(), request: Obj = overlapRequest()): Obj => {
  const { kind: _k, budget: _b, ...rest } = overlapInput(result, request)
  return rest
}

const kind = (expected: string) => (err: unknown) => {
  assert.ok(err instanceof OverlapRecordError, `OverlapRecordError, got ${String(err)}`)
  assert.equal(err.kind, expected)
  return true
}

describe("prepareOverlapRecord (pure)", () => {
  it("(12) the recorded case: version 1, every field of the contract, the result verbatim, hashes of the canonical JSON", () => {
    assert.equal(OVERLAP_RECORD_VERSION, 1)
    assert.equal(OVERLAP_RECORD_BYTES_MAX, 640 * 1024)
    const prepared = prepareOverlapRecord(input())
    const resultJson = canonical(OVERLAP_FIXTURE.result)
    assert.deepEqual(prepared.record, {
      record_version: 1,
      request: { query: "rheumatoid arthritis", top_k: 10 },
      job_id: OVERLAP_FIXTURE.provenance.job_id,
      recorded_at: OVERLAP_FIXTURE.provenance.recorded_at,
      result_sha256: sha256(resultJson),
      result_bytes: bytesOf(resultJson),
      code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
      policy: CAND_FIXTURE.pins.policy,
      result: OVERLAP_FIXTURE.result,
    })
    assert.equal(prepared.recordJson, canonical(prepared.record))
    assert.equal(prepared.recordSha256, sha256(prepared.recordJson))
  })

  it("(12) the recorded result is about 67 KB: far under the cap, and the record is the result plus a small wrapper", () => {
    const prepared = prepareOverlapRecord(input())
    assert.ok(bytesOf(prepared.recordJson) < OVERLAP_RECORD_BYTES_MAX)
    assert.ok(bytesOf(prepared.recordJson) - bytesOf(canonical(OVERLAP_FIXTURE.result)) < 4096, "the wrapper is small")
  })

  it("(12) a no_evidence result is kept whole, with its reason and no rows", () => {
    const result = noEvidenceResult()
    const prepared = prepareOverlapRecord(input(result))
    assert.equal(prepared.record.result.status, "no_evidence")
    assert.deepEqual(prepared.record.result.rows, [])
    assert.equal(prepared.record.result_sha256, sha256(canonical(result)))
  })

  for (const status of ["choose", "unresolved"] as const) {
    it(`(12) a ${status} result is kept whole too: its reason words are the answer`, () => {
      const result = overlapResult()
      Object.assign(result, { status, reason: null, disease: null, group: null, population: null, common_pool: null, n_donors: null, donors: [], rows: [], controls: [] })
      result.choices = status === "choose" ? [OVERLAP_FIXTURE.result.disease] : []
      const prepared = prepareOverlapRecord(input(result))
      assert.equal(prepared.record.result.status, status)
      assert.deepEqual(prepared.record.result.choices, result.choices)
    })
  }

  it("(12) over OVERLAP_RECORD_BYTES_MAX: over_cap, counted in UTF-8 bytes (a result of 1-unit, 3-byte characters)", () => {
    const big = overlapResult()
    big.disease.name = "€".repeat(300_000) // 300k characters, 900 kB: over 640 KiB in bytes, under it in characters
    assert.ok(canonical(big).length < OVERLAP_RECORD_BYTES_MAX)
    assert.throws(() => prepareOverlapRecord(input(big)), kind("over_cap"))
  })

  it("(12) a result for another query than the request: refused", () => {
    assert.throws(() => prepareOverlapRecord(input(overlapResult(), { query: "psoriasis", top_k: 10 })), kind("invalid"))
  })

  const refused: [string, (i: Obj) => void][] = [
    ["a stray field in a row", (i) => void (i.result.rows[0].invented = 1)],
    ["an unknown status", (i) => void (i.result.status = "maybe")],
    ["a NUL character in a drug name", (i) => void (i.result.rows[0].drug_name = "Pred\u0000nisolone")],
    ["a lone surrogate in a drug name", (i) => void (i.result.rows[0].drug_name = "Pred\ud800nisolone")],
    ["a NUL character in the query (request and result agree)", (i) => void (i.request.query = i.result.query = "rheumatoid\u0000arthritis")],
    ["a score that is not a number", (i) => void (i.result.rows[0].score = "14.1")],
    ["a recorded_at without an offset", (i) => void (i.recordedAt = "2026-12-09T07:37:40")],
    ["an empty job id", (i) => void (i.jobId = "")],
    ["a pin that is neither pinned nor stated", (i) => void (i.policy = { state: "maybe" })],
    ["an unknown input field", (i) => void (i.pick = { list: "candidates" })],
  ]
  for (const [what, edit] of refused) {
    it(`(12) refuses ${what}`, () => {
      const i = input()
      edit(i)
      assert.throws(() => prepareOverlapRecord(i), kind("invalid"))
    })
  }

  it("(12) refuses input that is not an object", () => {
    for (const bad of [null, undefined, "x", 3, []]) assert.throws(() => prepareOverlapRecord(bad), kind("invalid"))
  })

  it("is pure: it does not modify its input", () => {
    const i = input()
    const before = canonical(i)
    prepareOverlapRecord(i)
    assert.equal(canonical(i), before)
  })
})

describe("getRunOverlapRecord", () => {
  /** A run with the recorded overlap result saved through the one writer. */
  async function saved(db: Db): Promise<{ runId: string; id: string }> {
    const { runId } = await runWithDoneJobs(db)
    const out = await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), overlapInput() as never)
    assert.ok(out?.overlapRecordId)
    return { runId, id: out.overlapRecordId }
  }

  it("(12) reopens the record identical to what was prepared, with its id and run", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId, id } = await saved(db)
      const records = await getRunOverlapRecord(db, OWNER, runId)
      assert.ok(records)
      assert.equal(records.length, 1, "saw one record")
      assert.deepEqual(records[0], { id, runId, record: prepareOverlapRecord(input()).record })
      const upper = await getRunOverlapRecord(db, OWNER, runId.toUpperCase())
      assert.equal(upper?.[0].runId, runId, "a run id in any case, answered in lower case")
    } finally {
      await close()
    }
  })

  it("null for another owner's run, a missing run and a string that is not a uuid; [] for a run with none", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      assert.equal(await getRunOverlapRecord(db, OTHER_OWNER, runId), null)
      assert.equal(await getRunOverlapRecord(db, OWNER, "11111111-2222-4333-8444-555555555555"), null)
      assert.equal(await getRunOverlapRecord(db, OWNER, "not-a-uuid"), null)
      assert.deepEqual(await getRunOverlapRecord(db, OWNER, await createRun(db, OWNER, "none yet", undefined, { approve: true })), [])
    } finally {
      await close()
    }
  })

  it("returns every record of the run: a second result (another round) is a second record", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      const other = noEvidenceResult()
      const key = keyFor(runId, "treatment_overlap", 2)
      const second = overlapInput(other)
      await doneJob(db, key, second.request, other, "job-two")
      assert.equal((await saveStageOutput(db, OWNER, key, { ...second, jobId: "job-two" } as never))?.saveState, "saved")
      const records = (await getRunOverlapRecord(db, OWNER, runId))!
      assert.equal(records.length, 2)
      assert.deepEqual(records.map((r) => r.record.result.status).sort(), ["no_evidence", "ok"])
    } finally {
      await close()
    }
  })

  it("(15) one SQL statement per read", async () => {
    const { db, counter, close } = await newNeonHttpTestDb()
    try {
      const { runId } = await saved(db)
      const before = counter.calls
      await getRunOverlapRecord(db, OWNER, runId)
      assert.equal(counter.calls - before, 1)
    } finally {
      await close()
    }
  })

  // Each break edits only the stored side. The first three keep the hash the earlier assert looks at right.
  const rehash = (rec: Obj) => sha256(canonical(rec))
  async function edit(db: Db, runId: string, mutate: (rec: Obj) => void, rehashed = true): Promise<void> {
    const [r] = await rowsOf<{ id: string; record: Obj }>(db, sql`select id, record from overlap_records where run_id = ${runId}`)
    const rec = structuredClone(r.record)
    mutate(rec)
    const hash = rehashed ? rehash(rec) : sha256("not the record")
    await db.execute(sql`update overlap_records set record = ${JSON.stringify(rec)}::jsonb, record_sha256 = ${hash} where id = ${r.id}`)
  }
  const reads = async (db: Db, runId: string) => getRunOverlapRecord(db, OWNER, runId)
  const trips = (rule: RegExp) => (err: unknown) => {
    assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
    assert.match(err.message, rule)
    return true
  }

  it("(12) the stored record_sha256 is not the hash of the stored record: asserts record_sha256", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      await edit(db, runId, () => {}, false)
      await assert.rejects(reads(db, runId), trips(/record_sha256/))
    } finally {
      await close()
    }
  })

  it("(12) the record's result changed with the record hash recomputed: asserts result_sha256", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      await edit(db, runId, (rec) => void (rec.result.rows[0].score = 14.134490736))
      await assert.rejects(reads(db, runId), trips(/result_sha256/))
    } finally {
      await close()
    }
  })

  it("(12) the record's result_sha256 field changed with the record hash recomputed: asserts result_sha256", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      await edit(db, runId, (rec) => void (rec.result_sha256 = "c".repeat(64)))
      await assert.rejects(reads(db, runId), trips(/result_sha256/))
    } finally {
      await close()
    }
  })

  it("(12) a record of another version: unsupported_version, not an assert", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      await edit(db, runId, (rec) => void (rec.record_version = 2))
      assert.ok(await thrown(() => reads(db, runId)).then(kind("unsupported_version")))
    } finally {
      await close()
    }
  })

  it("(12) a stored record that no longer parses (an unknown field, hashes recomputed): asserts, naming the parse", async () => {
    const { db, close } = await newTestDb()
    try {
      const { runId } = await saved(db)
      await edit(db, runId, (rec) => void (rec.invented = true))
      await assert.rejects(reads(db, runId), trips(/pars|record/i))
    } finally {
      await close()
    }
  })
})
