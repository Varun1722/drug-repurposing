// 008b failure case (13), and (4), (8): the handlers behind `POST /api/runs/{id}/stage1` and `GET /api/runs/{id}/stage1`
// (lib/stage1-routes.ts). The route files are thin wrappers; every route file starting with `requireUser` is
// tests/auth.test.ts's job. Written from the slice contract (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md,
// 008b, "Server surface") and local://008b-interfaces.md by an independent author, against a real Postgres (PGlite).
// A refused request sends no event: `send` is a recorder, and each refusal asserts it was never called.

import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { getRunCandidates } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import { STAGE1_JOB_EVENT } from "../lib/stage1-job-workflow"
import { ROUTE_BODY_BYTES_MAX, handleReadStage1, handleStartStage1, readRouteBody } from "../lib/stage1-routes"
import { saveStageOutput } from "../lib/stage-results"
import { reserveStageJob, recordSubmitted } from "../lib/stage-jobs"
import { newTestDb } from "./_db"
import { digestOf } from "./_stage1-double"
import {
  CAND_FIXTURE,
  EPOCH,
  IN_FLIGHT_MAX,
  OTHER_OWNER,
  OVERLAP_FIXTURE,
  OWNER,
  type Obj,
  candidatesInput,
  candidatesRequest,
  canonical,
  count,
  doneJob,
  keyFor,
  overlapInput,
  overlapRequest,
  resultWithRows,
  runWithDoneJobs,
  sha256,
} from "./_stage1-results"

interface Sent {
  name: string
  data: Obj
}

async function withHandlers(fn: (w: { db: Db; runId: string; sent: Sent[]; start: (body: unknown, opts?: { owner?: string; runId?: string }) => Promise<{ status: number; body: Obj }> }) => Promise<void>) {
  const { db, close } = await newTestDb()
  try {
    const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
    const sent: Sent[] = []
    const deps = { db, inFlightMax: IN_FLIGHT_MAX, send: async (event: Sent) => void sent.push(event) }
    const start = async (body: unknown, opts: { owner?: string; runId?: string } = {}) => {
      const raw = typeof body === "string" ? body : JSON.stringify(body)
      return (await handleStartStage1(deps as never, opts.owner ?? OWNER, opts.runId ?? runId, raw)) as { status: number; body: Obj }
    }
    await fn({ db, runId, sent, start })
  } finally {
    await close()
  }
}

const CAND = () => ({ kind: "candidates", request: candidatesRequest() })
const OVERLAP = () => ({ kind: "treatment_overlap", request: overlapRequest() })

describe("POST: a valid start", () => {
  for (const [name, body, kind] of [
    ["candidates", CAND(), "candidates"],
    ["treatment_overlap", OVERLAP(), "treatment_overlap"],
  ] as const) {
    it(`(4) ${name}: 202 {runId, kind, round 1, state reserved} at once, one event with the owner and the run's request`, () =>
      withHandlers(async ({ runId, sent, start, db }) => {
        const out = await start(body)
        assert.equal(out.status, 202)
        assert.deepEqual(out.body, { runId, kind, round: 1, state: "reserved" })
        assert.equal(sent.length, 1)
        assert.equal(sent[0].name, STAGE1_JOB_EVENT)
        assert.deepEqual(sent[0].data, { ownerId: OWNER, runId, round: 1, kind, request: body.request })
        assert.equal(await count(db, "stage_jobs"), 0, "the route writes no row: the workflow's reserve does")
      }))
  }

  it("top_k 100 is allowed for both kinds, 1 too", () =>
    withHandlers(async ({ start, sent }) => {
      assert.equal((await start({ kind: "candidates", request: { ...candidatesRequest(), top_k: 100 } })).status, 202)
      assert.equal((await start({ kind: "treatment_overlap", request: { ...overlapRequest(), top_k: 100 } }, {})).status, 202)
      assert.equal((await start({ kind: "treatment_overlap", request: { ...overlapRequest(), top_k: 1 } })).status, 202)
      assert.equal(sent.length, 3)
    }))

  it("a body of exactly ROUTE_BODY_BYTES_MAX bytes is accepted", () =>
    withHandlers(async ({ start, sent }) => {
      assert.equal(ROUTE_BODY_BYTES_MAX, 2048)
      const json = JSON.stringify(CAND())
      const padded = json + " ".repeat(ROUTE_BODY_BYTES_MAX - Buffer.byteLength(json))
      assert.equal(Buffer.byteLength(padded), 2048)
      assert.equal((await start(padded)).status, 202)
      assert.equal(sent.length, 1)
    }))
})

describe("(13) POST: refusals send no event", () => {
  it("another user's run: 404 (the same as a run that does not exist)", () =>
    withHandlers(async ({ start, sent, runId }) => {
      const other = await start(CAND(), { owner: OTHER_OWNER })
      assert.equal(other.status, 404)
      const missing = await start(CAND(), { runId: "11111111-2222-4333-8444-555555555555" })
      assert.equal(missing.status, 404)
      assert.deepEqual(other.body, missing.body, "a foreign run and a missing run answer alike")
      assert.equal((await start(CAND(), { runId: "not-a-uuid" })).status, 404)
      assert.equal((await start(CAND(), { runId: runId.toUpperCase(), owner: OTHER_OWNER })).status, 404)
      assert.equal(sent.length, 0)
    }))

  const bad: [string, unknown][] = [
    ["not JSON", "{"],
    ["an empty body", ""],
    ["a JSON array", "[]"],
    ["null", "null"],
    ["no kind", { request: candidatesRequest() }],
    ["no request", { kind: "candidates" }],
    ["an unknown kind", { kind: "docking", request: candidatesRequest() }],
    ["an extra field in the body", { ...CAND(), round: 2 }],
    ["an extra field in the request", { kind: "candidates", request: { ...candidatesRequest(), extra: 1 } }],
    ["a candidates request missing a field", { kind: "candidates", request: { query: "rheumatoid arthritis", top_k: 10 } }],
    ["an unknown variant", { kind: "candidates", request: { ...candidatesRequest(), variant: "bogus" } }],
    ["a non-boolean matrix_only", { kind: "candidates", request: { ...candidatesRequest(), matrix_only: "no" } }],
    ["a string top_k", { kind: "candidates", request: { ...candidatesRequest(), top_k: "10" } }],
    ["a fractional top_k", { kind: "candidates", request: { ...candidatesRequest(), top_k: 1.5 } }],
    ["a negative top_k", { kind: "candidates", request: { ...candidatesRequest(), top_k: -1 } }],
    ["top_k 101 for candidates (Deep's cap)", { kind: "candidates", request: { ...candidatesRequest(), top_k: 101 } }],
    ["top_k 101 for treatment_overlap", { kind: "treatment_overlap", request: { ...overlapRequest(), top_k: 101 } }],
    ["top_k 1000 (the worker allows it, this route does not)", { kind: "candidates", request: { ...candidatesRequest(), top_k: 1000 } }],
    ["an overlap request under the candidates kind", { kind: "candidates", request: overlapRequest() }],
    ["a candidates request under the treatment_overlap kind", { kind: "treatment_overlap", request: candidatesRequest() }],
    ["a non-string query", { kind: "treatment_overlap", request: { query: 7, top_k: 10 } }],
  ]
  for (const [what, body] of bad) {
    it(`400 for ${what}`, () =>
      withHandlers(async ({ start, sent, db }) => {
        const out = await start(body)
        assert.equal(out.status, 400, JSON.stringify(out.body))
        assert.equal(sent.length, 0)
        assert.equal(await count(db, "stage_jobs"), 0)
      }))
  }

  it("a body over 2 KiB: 413, even when it is valid JSON that would otherwise pass", () =>
    withHandlers(async ({ start, sent }) => {
      const json = JSON.stringify(CAND())
      const over = json + " ".repeat(ROUTE_BODY_BYTES_MAX + 1 - Buffer.byteLength(json))
      assert.equal(Buffer.byteLength(over), 2049)
      assert.equal((await start(over)).status, 413)
      assert.equal((await start(`{"kind":"candidates","request":{"query":"${"x".repeat(5000)}"}}`)).status, 413)
      assert.equal(sent.length, 0)
    }))

  it("the limit is in bytes, not characters: 700 three-byte characters are 2,100 bytes", () =>
    withHandlers(async ({ start, sent }) => {
      const body = JSON.stringify({ kind: "treatment_overlap", request: { query: "€".repeat(700), top_k: 10 } })
      assert.ok(body.length < ROUTE_BODY_BYTES_MAX && Buffer.byteLength(body) > ROUTE_BODY_BYTES_MAX)
      assert.equal((await start(body)).status, 413)
      assert.equal(sent.length, 0)
    }))
})

describe("(13) POST: a repeat, a conflict and the in-flight cap", () => {
  const reserve = (db: Db, runId: string, kind: "candidates" | "treatment_overlap", request: Obj, round = 1) =>
    reserveStageJob(db, keyFor(runId, kind, round), EPOCH, digestOf(kind, request as never), 100)

  it("(4) the same stage with the same request digest: 200 with that row's state, no second event", () =>
    withHandlers(async ({ db, runId, start, sent }) => {
      await reserve(db, runId, "candidates", candidatesRequest())
      const out = await start(CAND())
      assert.equal(out.status, 200)
      assert.deepEqual(out.body, { runId, kind: "candidates", round: 1, state: "reserved" })
      await recordSubmitted(db, keyFor(runId, "candidates"), { kind: "job", jobId: "job-1" })
      assert.deepEqual((await start(CAND())).body.state, "submitted")
      assert.equal(sent.length, 0)
    }))

  it("a finished stage answers its state too (done), still no event", () =>
    withHandlers(async ({ db, runId, start, sent }) => {
      await doneJob(db, keyFor(runId, "candidates"), candidatesRequest(), CAND_FIXTURE.result, "job-1")
      const out = await start(CAND())
      assert.equal(out.status, 200)
      assert.equal(out.body.state, "done")
      assert.equal(sent.length, 0)
    }))

  it("409 key_conflict when the stage has a row for another request digest, before any event", () =>
    withHandlers(async ({ db, runId, start, sent }) => {
      await reserve(db, runId, "candidates", { ...candidatesRequest(), top_k: 10 })
      const out = await start(CAND())
      assert.equal(out.status, 409)
      assert.deepEqual(out.body, { error: "key_conflict" })
      assert.equal(sent.length, 0)
    }))

  it("a row for the other kind is no conflict and no repeat", () =>
    withHandlers(async ({ db, runId, start, sent }) => {
      await reserve(db, runId, "candidates", candidatesRequest())
      const out = await start(OVERLAP())
      assert.equal(out.status, 202)
      assert.equal(sent.length, 1)
    }))

  it("(8) with 4 rows in flight (any run): 503 capacity, before sending; with 3, 202", () =>
    withHandlers(async ({ db, start, sent }) => {
      const other = await createRun(db, OWNER, "another", undefined, { approve: true })
      for (let round = 1; round <= 3; round++) await reserve(db, other, "candidates", candidatesRequest(), round)
      assert.equal((await start(CAND())).status, 202, "3 in flight leaves room for this one")
      sent.length = 0
      await reserve(db, other, "candidates", candidatesRequest(), 4)
      const out = await start(OVERLAP())
      assert.equal(out.status, 503)
      assert.deepEqual(out.body, { error: "capacity" })
      assert.equal(sent.length, 0)
      assert.equal(await count(db, "stage_jobs"), 4, "the route reserves nothing")
    }))

  it("(8) an ended row frees a slot, so the same start is accepted again", () =>
    withHandlers(async ({ db, start, sent }) => {
      const other = await createRun(db, OWNER, "another", undefined, { approve: true })
      for (let round = 1; round <= 4; round++) await reserve(db, other, "candidates", candidatesRequest(), round)
      assert.equal((await start(CAND())).status, 503)
      await db.execute(sql`update stage_jobs set state = 'failed', reason = 'service_unavailable', finished_at = now() where round = 1`)
      assert.equal((await start(CAND())).status, 202)
      assert.equal(sent.length, 1)
    }))

  it("a repeat of a started stage is answered from its row even at capacity (nothing new is started)", () =>
    withHandlers(async ({ db, runId, start, sent }) => {
      await reserve(db, runId, "candidates", candidatesRequest())
      const other = await createRun(db, OWNER, "another", undefined, { approve: true })
      for (let round = 1; round <= 3; round++) await reserve(db, other, "candidates", candidatesRequest(), round)
      assert.equal(await count(db, "stage_jobs", "state = 'reserved'"), 4)
      assert.equal((await start(CAND())).status, 200)
      assert.equal(sent.length, 0)
    }))
})

describe("GET: the read answers from Postgres only", () => {
  const savedRun = async (db: Db) => {
    const { runId } = await runWithDoneJobs(db)
    await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), candidatesInput() as never)
    await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), overlapInput() as never)
    return runId
  }
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it("404 for another owner's run, a missing run and a string that is not a uuid", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await savedRun(db)
      for (const [owner, id] of [
        [OTHER_OWNER, runId],
        [OWNER, "11111111-2222-4333-8444-555555555555"],
        [OWNER, "not-a-uuid"],
      ] as const) {
        assert.equal((await handleReadStage1(db, owner, id)).status, 404, `${owner} ${id}`)
      }
    } finally {
      await close()
    }
  })

  it("(4)(16) a saved run: the three states per kind, the saved candidate rows, the overlap record as a reference; no network", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await savedRun(db)
      globalThis.fetch = (() => {
        throw new Error("the read must not call the worker")
      }) as typeof fetch
      const reply = await handleReadStage1(db, OWNER, runId)
      assert.equal(reply.status, 200)
      const body = reply.body as Obj
      assert.equal(body.runId, runId)
      assert.deepEqual(body.stages.map((s: Obj) => [s.kind, s.execution.state, s.artifact.state, s.artifact.saveState, s.acceptance]), [
        ["candidates", "done", "complete", "saved", "unreviewed"],
        ["treatment_overlap", "done", "complete", "saved", "unreviewed"],
      ])
      const rows = (await getRunCandidates(db, OWNER, runId))!
      assert.equal(body.candidates.length, 1)
      assert.equal(body.candidates[0].candidateId, rows[0].candidateId)
      assert.equal(body.candidates[0].manifestId, rows[0].manifestId)
      assert.ok(!("manifest" in body.candidates[0]), "the manifest is sent once, not per row")
      assert.equal(body.candidates[0].row.drug_ec_id, "EC:01600")
      assert.equal(body.candidates[0].row.matrix.rank_in_disease, 6)
      assert.deepEqual(Object.keys(body.manifests), [rows[0].manifestId])
      assert.equal(canonical(body.manifests[rows[0].manifestId]), canonical(rows[0].manifest))
      assert.equal(body.overlap.length, 1)
      const o = body.overlap[0]
      assert.equal(o.id, body.stages[1].artifact.overlapRecordId)
      assert.equal(o.record_version, 1)
      assert.equal(o.status, "ok")
      assert.equal(o.result_sha256, sha256(canonical(OVERLAP_FIXTURE.result)))
      assert.equal(o.n_rows, 10)
      assert.equal(o.n_donors, 790)
      assert.ok(!("rows" in o) && !("result" in o) && !("record" in o), "a reference, not the table")
      assert.ok(JSON.stringify(body.overlap).length < 1024)
    } finally {
      await close()
    }
  })

  it("a run with no stage: 200 with empty lists", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "nothing yet", undefined, { approve: true })
      const reply = await handleReadStage1(db, OWNER, runId)
      assert.equal(reply.status, 200)
      assert.deepEqual(reply.body, { runId, stages: [], manifests: {}, candidates: [], overlap: [] })
    } finally {
      await close()
    }
  })

  it("a stage in flight and a stage not saved are shown with their states, and no rows", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "mixed", undefined, { approve: true })
      await reserveStageJob(db, keyFor(runId, "candidates"), EPOCH, digestOf("candidates", candidatesRequest()), 4)
      const overlap = keyFor(runId, "treatment_overlap")
      await reserveStageJob(db, overlap, EPOCH, digestOf("treatment_overlap", overlapRequest()), 4)
      await recordSubmitted(db, overlap, { kind: "epoch_changed" })
      const body = (await handleReadStage1(db, OWNER, runId)).body as Obj
      assert.deepEqual(body.stages.map((s: Obj) => [s.kind, s.execution.state, s.execution.reason, s.artifact.state, s.acceptance]), [
        ["candidates", "reserved", null, "absent", null],
        ["treatment_overlap", "failed", "epoch_changed", "absent", null],
      ])
      assert.deepEqual([body.candidates, body.overlap], [[], []])
    } finally {
      await close()
    }
  })

  it("(7) a run with 100 saved candidates answers all 100", async () => {
    const { db, close } = await newTestDb()
    try {
      const runId = await createRun(db, OWNER, "full", undefined, { approve: true })
      const result = resultWithRows(100)
      const input = candidatesInput(result, { ...candidatesRequest(), top_k: 100 })
      await doneJob(db, keyFor(runId, "candidates"), input.request, result, input.jobId)
      assert.equal((await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), input as never))?.nSaved, 100)
      const body = (await handleReadStage1(db, OWNER, runId)).body as Obj
      assert.equal(body.candidates.length, 100)
    } finally {
      await close()
    }
  })
})

describe("readRouteBody: the bound is in bytes and the stream is not read past it", () => {
  const CHUNK = new Uint8Array(1500).fill(97)
  const streamOf = (chunks: number, pulled: { n: number }) =>
    new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulled.n++
          if (pulled.n > chunks) controller.close()
          else controller.enqueue(CHUNK)
        },
      },
      { highWaterMark: 0 }
    )
  const requestOf = (body: ReadableStream<Uint8Array> | string | undefined) =>
    new Request("http://t/", { method: "POST", body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit)

  it("three 1,500-byte chunks: the third is never pulled and no more than MAX + 1 bytes come back", async () => {
    const pulled = { n: 0 }
    const text = await readRouteBody(requestOf(streamOf(3, pulled)))
    assert.equal(Buffer.byteLength(text), ROUTE_BODY_BYTES_MAX + 1)
    assert.ok(pulled.n <= 2, `pulled ${pulled.n} chunks`)
  })

  it("a single oversized chunk comes back cut at MAX + 1 bytes", async () => {
    const text = await readRouteBody(requestOf("x".repeat(100_000)))
    assert.equal(Buffer.byteLength(text), ROUTE_BODY_BYTES_MAX + 1)
  })

  it("a body of exactly MAX bytes comes back whole; no body is the empty string", async () => {
    assert.equal(Buffer.byteLength(await readRouteBody(requestOf("y".repeat(ROUTE_BODY_BYTES_MAX)))), ROUTE_BODY_BYTES_MAX)
    assert.equal(await readRouteBody(requestOf(undefined)), "")
  })
})
