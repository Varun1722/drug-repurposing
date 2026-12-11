// 010c1, the gated Exa discovery (lib/exa.ts exaDiscover; failure case 11, D3): no run, no key or a stopped run
// sends nothing; inside an approved run one call reserves exaReservation(10) = 7,000 µUSD, sends the 010b recorder's
// body, settles `estimated`, and returns only ranks, URLs, the time and the sha256 of the raw response bytes.
// Written from the slice contract by an independent author; the global fetch is a stub that counts every request.

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as startRun } from "../app/api/runs/route"
import { AssertionError } from "../lib/assert"
import type { Db } from "../lib/db"
import { exaReservation } from "../lib/estimates"
import { exaDiscover } from "../lib/exa"
import { ExternalCallError, RunStoppedError } from "../lib/retry"
import { LIT_JSON_BYTES_MAX } from "../lib/pubmed"
import { traceLiteratureForRun } from "../lib/run-retrieval"
import { cancelRun } from "../lib/spend"
import { mockFetch, type Call } from "./_fetch"
import { loadFixture as litFixture, service } from "./_literature-010b"
import { OWNER, counters, exec, newSpendDb, rejection, reservationsOf, type SpendDb } from "./_spend"

const STEP = "dossier_discovery"
const TITLE = "SENTINEL-TITLE teriflunomide in rheumatoid arthritis 4417"
const TEXT = "SENTINEL-TEXT a passage Exa returned 9921"
// Raw bytes with spacing a re-serialisation would not keep, so a hash of parsed-and-restringified JSON differs.
const RAW = `{ "requestId":"req-1",  "resolvedSearchType":"neural",
  "results":[ {"id":"https://pubmed.ncbi.nlm.nih.gov/28724365/","title":"${TITLE}","url":"https://pubmed.ncbi.nlm.nih.gov/28724365/","text":"${TEXT}","publishedDate":"2017-07-19T00:00:00.000Z","author":"A"},
    {"id":"x2","title":"${TITLE} 2","url":"https://pmc.ncbi.nlm.nih.gov/articles/PMC5518147/","highlights":["${TEXT}"]},
    {"id":"x3","url":"https://doi.org/10.1136/ard.60.10.913","title":"t3"} ],
  "costDollars":{"total":0.007} }`
const RAW_SHA256 = createHash("sha256").update(Buffer.from(RAW, "utf8")).digest("hex")
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

let world: SpendDb
let db: Db
let http: { calls: Call[]; restore: () => void }

async function dossierRun(approve = true): Promise<string> {
  const out = await startRun(
    new Request("http://t/api/runs", { method: "POST", body: JSON.stringify({ disease: "rheumatoid arthritis", mode: "deep", plan: "disease_dossier", approve }) })
  )
  assert.equal(out.status, 201, await out.clone().text())
  return String(((await out.json()) as { runId: string }).runId)
}

const exaCalls = () => http.calls.filter((c) => c.url.includes("api.exa.ai"))

before(async () => {
  world = await newSpendDb()
  db = world.db
})
after(async () => world.close())
// POST /api/runs counts the day's runs (MAX_RUNS_PER_DAY): each test starts with none.
beforeEach(async () => void (await exec(db, "delete from runs")))
beforeEach(() => {
  process.env.EXA_API_KEY = "exa-test-key-010c1"
  http = mockFetch({ "api.exa.ai": () => new Response(RAW, { status: 200, headers: { "content-type": "application/json" } }) })
})
afterEach(() => {
  http.restore()
  delete process.env.EXA_API_KEY
  delete process.env.MAX_SPEND_MICROUSD_PER_RUN
})

describe("refused before anything", () => {
  it("a run id that is not a uuid, or an empty step, throws (no run context: no ungated Exa path)", async () => {
    for (const runId of ["", "run-1", "not-a-uuid", "12345678-1234-1234-1234-12345678901"]) {
      assert.throws(() => exaDiscover({ db, runId, step: STEP }), (e: unknown) => e instanceof AssertionError, runId)
    }
    const runId = await dossierRun()
    assert.throws(() => exaDiscover({ db, runId, step: "" }), (e: unknown) => e instanceof AssertionError)
    assert.equal(http.calls.length, 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })
  it("without EXA_API_KEY the call rejects before any reservation or request", async () => {
    delete process.env.EXA_API_KEY
    const runId = await dossierRun()
    const discover = exaDiscover({ db, runId, step: STEP })
    const e = await rejection(() => discover("teriflunomide rheumatoid arthritis trial", new AbortController().signal))
    assert.ok(e instanceof Error && e.message === "EXA_API_KEY not set", String(e))
    assert.equal(http.calls.length, 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
    assert.equal((await counters(db, runId)).reserved_microusd, 0)
  })
  it("a cancelled run: RunStoppedError cancelled, nothing sent, nothing spent", async () => {
    const runId = await dossierRun()
    assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
    const e = await rejection(() => exaDiscover({ db, runId, step: STEP })("q", new AbortController().signal))
    assert.ok(e instanceof RunStoppedError && e.reason === "cancelled", String(e))
    assert.equal(exaCalls().length, 0)
    assert.equal((await counters(db, runId)).spent_microusd, 0)
  })
  it("an unapproved run and a budget below one search are refused the same way, nothing sent", async () => {
    const unapproved = await dossierRun(false)
    const e1 = await rejection(() => exaDiscover({ db, runId: unapproved, step: STEP })("q", new AbortController().signal))
    assert.ok(e1 instanceof RunStoppedError && e1.reason === "approval_required", String(e1))
    const poor = await dossierRun()
    process.env.MAX_SPEND_MICROUSD_PER_RUN = String(exaReservation(10) - 1)
    const e2 = await rejection(() => exaDiscover({ db, runId: poor, step: STEP })("q", new AbortController().signal))
    assert.ok(e2 instanceof RunStoppedError && e2.reason === "budget_exhausted", String(e2))
    assert.equal(exaCalls().length, 0)
  })
})

describe("one search inside an approved run", () => {
  it("reserves exactly 7,000 µUSD, sends the recorder's body, settles estimated, returns ranks, URLs and the raw bytes' sha256 only", async () => {
    assert.equal(exaReservation(10), 7_000)
    const runId = await dossierRun()
    const query = "teriflunomide rheumatoid arthritis trial"
    const signal = new AbortController().signal
    const out = await exaDiscover({ db, runId, step: STEP })(query, signal)

    assert.equal(http.calls.length, 1)
    const call: Call = http.calls[0]
    assert.equal(call.url, "https://api.exa.ai/search")
    assert.equal(call.init.method, "POST")
    assert.equal(call.init.redirect, "error")
    assert.equal(new Headers(call.init.headers).get("x-api-key"), "exa-test-key-010c1")
    assert.deepEqual(JSON.parse(String(call.init.body)), {
      query,
      type: "auto",
      category: "publication",
      numResults: 10,
      contents: { text: false, highlights: false },
    })
    assert.ok(call.init.signal, "the caller's signal reaches the request")

    assert.deepEqual(Object.keys(out).sort(), ["response_sha256", "results", "retrieved_at"])
    assert.match(out.retrieved_at, ISO_WITH_OFFSET)
    assert.equal(out.response_sha256, RAW_SHA256)
    assert.deepEqual(out.results, [
      { rank: 1, url: "https://pubmed.ncbi.nlm.nih.gov/28724365/" },
      { rank: 2, url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5518147/" },
      { rank: 3, url: "https://doi.org/10.1136/ard.60.10.913" },
    ])
    const returned = JSON.stringify(out)
    for (const s of ["SENTINEL", "title", "text", "highlights", "requestId", "costDollars"]) assert.ok(!returned.includes(s), `returned ${s}`)

    const rows = await reservationsOf(db, runId)
    assert.equal(rows.length, 1)
    assert.deepEqual(
      [rows[0].kind, rows[0].state, rows[0].basis, rows[0].estimate_microusd, rows[0].estimate_tokens, rows[0].actual_microusd, rows[0].actual_tokens],
      ["exa", "settled", "estimated", 7_000, 0, 7_000, 0]
    )
    const c = await counters(db, runId)
    assert.deepEqual([c.spent_microusd, c.reserved_microusd, c.in_flight], [7_000, 0, 0])
  })
  it("no byte of the response reaches the database", async () => {
    const runId = await dossierRun()
    const from = world.counter.statements.length
    await exaDiscover({ db, runId, step: STEP })("q", new AbortController().signal)
    const written = JSON.stringify(world.counter.statements.slice(from))
    for (const s of ["SENTINEL", "req-1", "costDollars", "28724365"]) assert.ok(!written.includes(s), `stored ${s}`)
  })
  it("the caller's abort ends the call", async () => {
    const ac = new AbortController()
    http.restore()
    http = mockFetch({
      // The request hangs until its signal aborts; the caller aborts once the request is in flight.
      "api.exa.ai": (call) => {
        const { promise, reject } = Promise.withResolvers<Response>()
        const signal = call.init.signal!
        signal.addEventListener("abort", () => reject(signal.reason ?? new DOMException("aborted", "AbortError")))
        ac.abort(new Error("caller stopped"))
        return promise
      },
    })
    const runId = await dossierRun()
    await assert.rejects(exaDiscover({ db, runId, step: STEP })("q", ac.signal))
    assert.equal(exaCalls().length, 1)
  })
})

// ---------- review additions: failures, the body's limits, the ledger on every path ----------

const ERRBODY = "SENTINEL-EXA-ERRBODY"
// Not mockFetch: it hands out a clone (a tee) of each reply, and cancelling one branch of a tee never settles while the
// other is unread, which a real fetch body does not do. Each call here gets the reply's own, unteed Response.
const replyWith = (reply: () => Response | Promise<Response>) => {
  http.restore()
  const real = globalThis.fetch
  const calls: Call[] = []
  globalThis.fetch = (async (input: unknown, init: RequestInit = {}) => {
    calls.push({ url: String(input), init })
    if (!String(input).includes("api.exa.ai")) throw new Error(`no route for ${String(input)}`)
    return reply()
  }) as typeof fetch
  http = { calls, restore: () => void (globalThis.fetch = real) }
}
const isFailure = (kind: string) => (e: unknown) => {
  assert.ok(e instanceof ExternalCallError, `ExternalCallError, got ${String(e)}`)
  assert.equal(e.kind, kind, e.message)
  assert.ok(!e.message.includes(ERRBODY), `the message carries no body text: ${e.message}`)
  return true
}
/** Every reservation of the run is closed (settled or released): nothing held, nothing in flight. */
async function ledgerClosed(runId: string): Promise<void> {
  const rows = await reservationsOf(db, runId)
  assert.ok(rows.length <= 1)
  for (const r of rows) assert.ok(r.state === "settled" || r.state === "released", `reservation ${r.state}`)
  const c = await counters(db, runId)
  assert.deepEqual([c.reserved_microusd, c.in_flight], [0, 0])
}
const discover = async (runId: string, signal = new AbortController().signal) => exaDiscover({ db, runId, step: STEP })("q", signal)
const resultsBody = (n: number) => JSON.stringify({ results: Array.from({ length: n }, (_, i) => ({ id: `r${i}`, url: `https://pubmed.ncbi.nlm.nih.gov/${10_000_000 + i}/` })) })

describe("an Exa failure: one attempt, no body text in the error, the ledger closed", () => {
  it("a 503 is one request (no retry), ExternalCallError server, message without the body", async () => {
    replyWith(() => new Response(ERRBODY, { status: 503 }))
    const runId = await dossierRun()
    await assert.rejects(discover(runId), isFailure("server"))
    assert.equal(exaCalls().length, 1)
    await ledgerClosed(runId)
  })
  it("a 400 whose body is the sentinel: ExternalCallError client, message without the body", async () => {
    replyWith(() => new Response(ERRBODY, { status: 400 }))
    const runId = await dossierRun()
    await assert.rejects(discover(runId), isFailure("client"))
    assert.equal(exaCalls().length, 1)
    await ledgerClosed(runId)
  })
  it("through traceLiteratureForRun, the 503's body reaches no SQL statement", async () => {
    replyWith(() => new Response(ERRBODY, { status: 503 }))
    const runId = await dossierRun()
    const from = world.counter.statements.length
    const s = service({ discover: null })
    const deps = s.deps as unknown as Record<string, unknown>
    const capture = (await traceLiteratureForRun(
      { db, runId, disease: { mondoId: "MONDO:0008383", primekgGroupId: "8383" }, options: structuredClone(litFixture("b").capture.options) as never, discoveryStep: STEP },
      { fetch: deps.fetch, now: deps.now, sleep: deps.sleep, credentials: deps.credentials } as never
    )) as unknown as Record<string, Record<string, unknown>>
    assert.equal(exaCalls().length, 1)
    assert.equal(capture.discovery.state, "failed")
    assert.ok(!JSON.stringify(capture).includes(ERRBODY))
    assert.ok(!JSON.stringify(world.counter.statements.slice(from)).includes(ERRBODY), "no statement carries the error body")
  })
  for (const [name, reply] of [
    ["a body over LIT_JSON_BYTES_MAX", () => new Response(`{"results":[],"pad":"${"x".repeat(LIT_JSON_BYTES_MAX)}"}`, { status: 200 })],
    // Valid JSON once a lossy decoder replaces the stray 0xFF byte, so only a strict UTF-8 decode refuses it.
    ["a body that is not UTF-8", () => new Response(Buffer.concat([Buffer.from('{"results":[{"url":"https://pubmed.ncbi.nlm.nih.gov/1/'), Buffer.from([0xff]), Buffer.from('"}]}')]), { status: 200 })],
    ["a body that is not JSON", () => new Response("<html>not json</html>", { status: 200 })],
    ["a result with no url", () => new Response(JSON.stringify({ results: [{ id: "r1", title: "t" }] }), { status: 200 })],
    ["eleven results for numResults 10", () => new Response(resultsBody(11), { status: 200 })],
  ] as const) {
    it(`${name}: ExternalCallError bad_response, never truncated or empty results; the ledger closed`, async () => {
      replyWith(reply)
      const runId = await dossierRun()
      await assert.rejects(discover(runId), isFailure("bad_response"))
      assert.equal(exaCalls().length, 1)
      await ledgerClosed(runId)
    })
  }
  it("ten results are accepted (the bound is numResults, not less)", async () => {
    replyWith(() => new Response(resultsBody(10), { status: 200 }))
    const runId = await dossierRun()
    assert.equal((await discover(runId)).results.length, 10)
    await ledgerClosed(runId)
  })
})

describe("aborts", () => {
  it("a cancel during the call: the gate aborts the request, RunStoppedError cancelled, the reservation closed", async () => {
    let runId = ""
    let aborted = false
    replyWith(async () => {
      assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
      // The request never answers; only the gate's own abort ends it.
      const { promise, reject } = Promise.withResolvers<Response>()
      const signal = exaCalls()[0].init.signal!
      signal.addEventListener("abort", () => {
        aborted = true
        reject(signal.reason ?? new DOMException("aborted", "AbortError"))
      })
      return promise
    })
    runId = await dossierRun()
    // The caller's own signal never fires: the abort must come from the spend gate.
    const e = await rejection(() => discover(runId))
    assert.ok(e instanceof RunStoppedError && e.reason === "cancelled", String(e))
    assert.ok(aborted, "the request's signal fired")
    await ledgerClosed(runId)
  })
  it("a caller signal already aborted: no reservation, no request", async () => {
    const runId = await dossierRun()
    const ac = new AbortController()
    ac.abort(new Error("caller gave up"))
    await assert.rejects(discover(runId, ac.signal))
    assert.equal(exaCalls().length, 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })
  it("the caller's abort mid-call closes the reservation", async () => {
    const ac = new AbortController()
    replyWith(() => {
      const { promise, reject } = Promise.withResolvers<Response>()
      const signal = exaCalls()[0].init.signal!
      signal.addEventListener("abort", () => reject(signal.reason ?? new DOMException("aborted", "AbortError")))
      ac.abort(new Error("caller stopped"))
      return promise
    })
    const runId = await dossierRun()
    await assert.rejects(discover(runId, ac.signal))
    await ledgerClosed(runId)
  })
})
