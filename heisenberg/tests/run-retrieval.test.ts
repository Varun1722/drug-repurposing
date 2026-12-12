// 010c1, the run wrapper (lib/run-retrieval.ts): searchTrialsForRun and traceLiteratureForRun check the Gate B guard
// first (a refusal makes no fetch; failure case 6 at the wrapper), pass the run's own halt read (readRunHalt), and,
// for literature, use the gated exaDiscover when a discovery step is named. Written from the slice contract by an
// independent author, over the recorded 010a and 010b fixtures; the global fetch is a stub that answers Exa only.

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as startRun } from "../app/api/runs/route"
import type { Db } from "../lib/db"
import { exaReservation } from "../lib/estimates"
import { GateBGuardError } from "../lib/gate-b-guard"
import { searchTrialsForRun, traceLiteratureForRun } from "../lib/run-retrieval"
import { AssertionError } from "../lib/assert"
import { getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import { traceLiterature } from "../lib/pubmed"
import { RunBudgetError } from "../lib/retry"
import { cancelRun, releaseSpend, reserveSpend } from "../lib/spend"
import { mockFetch } from "./_fetch"
import { input, loadFixture as litFixture, service, type Service } from "./_literature-010b"
import { OWNER, exec, makeRun, newSpendDb, reservationsOf, type SpendDb } from "./_spend"
import { fixtureRegistry, options, pageUrl, type Registry } from "./_trials"
import { CANDIDATE_FIXTURE, saveCandidate, type Obj } from "./_dossier"

const RA = { mondoId: "MONDO:0008383", primekgGroupId: "8383" }
const BLOCKED = (JSON.parse(readFileSync(new URL("../lib/recorded/gate-b-v3-blocked.json", import.meta.url), "utf8")) as Obj).cases as Obj[]
const HELD_OUT = BLOCKED.find((c) => c.partition === "held_out")!
const CALIBRATION = BLOCKED.find((c) => c.partition === "calibration")!
/** A development id whose PrimeKG group is a held-out case's family node. */
const IN_HELD_OUT_FAMILY = { mondoId: RA.mondoId, primekgGroupId: (HELD_OUT.family_ids as string[])[0].slice("primekg:".length) }
const REFUSED: [string, { mondoId: string; primekgGroupId: string | null }][] = [
  ["a held-out MONDO id", { mondoId: HELD_OUT.case_id, primekgGroupId: null }],
  ["a calibration MONDO id", { mondoId: CALIBRATION.case_id, primekgGroupId: null }],
  ["a development id in a held-out family", IN_HELD_OUT_FAMILY],
]
const B = litFixture("b")
const C = litFixture("c")
const litOptions = (f: typeof B) => structuredClone(f.capture.options) as never
const trialDeps = (r: Registry) => ({ fetch: r.deps.fetch, now: r.deps.now, sleep: r.deps.sleep })
const litDeps = (s: Service) => {
  const d = s.deps as unknown as Obj
  return { fetch: d.fetch, now: d.now, sleep: d.sleep, credentials: d.credentials }
}

let world: SpendDb
let db: Db
let http: ReturnType<typeof mockFetch>
before(async () => {
  world = await newSpendDb()
  db = world.db
})
after(async () => world.close())
// POST /api/runs counts the day's runs (MAX_RUNS_PER_DAY): each test starts with none.
beforeEach(async () => void (await exec(db, "delete from runs")))
beforeEach(() => void (http = mockFetch({})))
afterEach(() => {
  http.restore()
  delete process.env.EXA_API_KEY
})

const isGuard = (via: "mondo_id" | "family") => (e: unknown) => {
  assert.ok(e instanceof GateBGuardError, `GateBGuardError, got ${String(e)}`)
  assert.deepEqual([e.kind, e.via], ["held_out_disease", via])
  return true
}

describe("the guard comes first", () => {
  for (const [name, disease] of REFUSED) {
    const via = disease.primekgGroupId === null ? "mondo_id" : "family"
    it(`searchTrialsForRun refuses ${name} with no fetch and no halt read`, async () => {
      const runId = await makeRun(db)
      const r = fixtureRegistry("azathioprine")
      const statements = world.counter.calls
      await assert.rejects(searchTrialsForRun({ db, runId, disease, options: options() }, trialDeps(r)), isGuard(via))
      assert.equal(r.calls.length, 0)
      assert.equal(world.counter.calls, statements, "no halt read (no statement) before the guard")
      assert.equal(http.calls.length, 0)
    })
    it(`traceLiteratureForRun refuses ${name} with no fetch and no discovery`, async () => {
      const runId = await makeRun(db)
      const s = service({ discover: null })
      await assert.rejects(
        traceLiteratureForRun({ db, runId, disease, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never),
        isGuard(via)
      )
      assert.equal(s.calls.length, 0)
      assert.equal(http.calls.length, 0, "no Exa request")
      assert.equal((await reservationsOf(db, runId)).length, 0)
    })
  }
})

describe("rheumatoid arthritis (development) runs on the recorded sources under the run's halt", () => {
  it("searchTrialsForRun fetches through deps.fetch and stops before the next attempt once the run is cancelled", async () => {
    const runId = await makeRun(db)
    const page = pageUrl(options())
    const r = fixtureRegistry("azathioprine", async (url) => {
      if (url === page) assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
      return undefined
    })
    const capture = await searchTrialsForRun({ db, runId, disease: RA, options: options() }, trialDeps(r))
    assert.equal(r.calls.length, 2, "version and page 1, nothing after the cancel")
    const studies = capture.requests.filter((q) => q.kind === "study")
    assert.ok(studies.length > 0)
    for (const q of studies) assert.deepEqual([q.state, q.reason, q.attempts], ["not_requested", "stopped: cancelled", 0])
    assert.equal(http.calls.length, 0)
  })
  it("searchTrialsForRun on an approved, running run replays the recorded search in full", async () => {
    const runId = await makeRun(db)
    const r = fixtureRegistry("azathioprine")
    const capture = await searchTrialsForRun({ db, runId, disease: RA, options: options() }, trialDeps(r))
    assert.ok(r.calls.length > 2)
    assert.ok(capture.requests.every((q) => q.state === "fetched" || (q.state === "not_requested" && !String(q.reason).startsWith("stopped"))))
  })
  it("traceLiteratureForRun fetches through deps.fetch and stops before the next attempt once the run is cancelled", async () => {
    const runId = await makeRun(db)
    const s = service({
      over: async (url) => {
        if (url.includes("/esearch.fcgi")) assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
        return undefined
      },
      discover: null,
    })
    const capture = (await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(C), discoveryStep: null }, litDeps(s) as never)) as unknown as Obj
    assert.equal(s.calls.length, 1, "the search, nothing after the cancel")
    const rest = (capture.requests as Obj[]).filter((q) => q.kind !== "esearch")
    assert.ok(rest.length > 0)
    for (const q of rest) assert.deepEqual([q.state, q.reason, q.attempts], ["not_requested", "stopped: cancelled", 0])
  })
  it("an unapproved run makes no attempt", async () => {
    const runId = await makeRun(db, { approve: false })
    const r = fixtureRegistry("azathioprine")
    const capture = await searchTrialsForRun({ db, runId, disease: RA, options: options() }, trialDeps(r))
    assert.equal(r.calls.length, 0)
    for (const q of capture.requests) assert.deepEqual([q.state, q.reason], ["not_requested", "stopped: approval_required"])
  })
  it("with a discovery step, a gap is discovered through the gated Exa call: one 7,000 µUSD reservation, the raw bytes' sha256", async () => {
    process.env.EXA_API_KEY = "exa-test-key-010c1"
    const recorded = B.capture.discovery as unknown as Obj
    const raw = JSON.stringify({ requestId: "r", results: (recorded.results as Obj[]).map((x) => ({ id: x.url, url: x.url, title: "SENTINEL" })) }, null, 1)
    http.restore()
    http = mockFetch({ "api.exa.ai": () => new Response(raw, { status: 200 }) })
    const out = await startRun(
      new Request("http://t/api/runs", { method: "POST", body: JSON.stringify({ disease: "rheumatoid arthritis", mode: "deep", plan: "disease_dossier", approve: true }) })
    )
    assert.equal(out.status, 201)
    const runId = String(((await out.json()) as Obj).runId)
    const s = service({ discover: null })
    const capture = (await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never)) as unknown as Obj
    assert.equal(http.calls.length, 1)
    assert.equal(http.calls[0].url, "https://api.exa.ai/search")
    assert.equal(JSON.parse(String(http.calls[0].init.body)).query, (B.capture.options as unknown as Obj).query.discovery)
    const d = capture.discovery as Obj
    assert.equal(d.state, "used")
    assert.equal(d.response_sha256, createHash("sha256").update(raw).digest("hex"))
    assert.deepEqual(d.results, recorded.results)
    const rows = await reservationsOf(db, runId)
    assert.deepEqual(rows.map((x) => [x.kind, x.state, x.basis, x.estimate_microusd]), [["exa", "settled", "estimated", exaReservation(10)]])
    assert.ok(!JSON.stringify(capture).includes("SENTINEL"))
  })
})

// ---------- review additions ----------

async function dossierRun(): Promise<string> {
  const out = await startRun(
    new Request("http://t/api/runs", { method: "POST", body: JSON.stringify({ disease: "rheumatoid arthritis", mode: "deep", plan: "disease_dossier", approve: true }) })
  )
  assert.equal(out.status, 201, await out.clone().text())
  return String(((await out.json()) as Obj).runId)
}
const exaRequests = () => http.calls.filter((c) => c.url.includes("api.exa.ai")).length
const isAssertion = (e: unknown) => e instanceof AssertionError && !(e instanceof GateBGuardError)

describe("wrapper inputs are checked before any fetch", () => {
  it("a run id that is not a uuid is an AssertionError, no fetch", async () => {
    const r = fixtureRegistry("azathioprine")
    await assert.rejects(searchTrialsForRun({ db, runId: "not-a-uuid", disease: RA, options: options() }, trialDeps(r)), isAssertion)
    const s = service({ discover: null })
    await assert.rejects(traceLiteratureForRun({ db, runId: "not-a-uuid", disease: RA, options: litOptions(C), discoveryStep: null }, litDeps(s) as never), isAssertion)
    assert.equal(r.calls.length + s.calls.length + http.calls.length, 0)
  })
  for (const [name, over] of [
    ["pages_max 3 (above the dossier's 2)", { pages_max: 3 }],
    ["attempts_max 4", { attempts_max: 4 }],
  ] as const) {
    it(`trial options with ${name} are an AssertionError, no fetch`, async () => {
      const runId = await makeRun(db)
      const r = fixtureRegistry("azathioprine")
      await assert.rejects(searchTrialsForRun({ db, runId, disease: RA, options: options(over) }, trialDeps(r)), isAssertion)
      assert.equal(r.calls.length, 0)
    })
  }
  for (const [name, over] of [
    ["search_ids_max 21", { search_ids_max: 21 }],
    ["records_max 21", { records_max: 21 }],
    ["attempts_max 4", { attempts_max: 4 }],
  ] as const) {
    it(`literature options with ${name} are an AssertionError, no fetch`, async () => {
      const runId = await makeRun(db)
      const s = service({ discover: null })
      const o = { ...(litOptions(C) as Obj), ...over }
      await assert.rejects(traceLiteratureForRun({ db, runId, disease: RA, options: o as never, discoveryStep: null }, litDeps(s) as never), isAssertion)
      assert.equal(s.calls.length, 0)
    })
  }
})

describe("discovery inside a run's trace", () => {
  beforeEach(() => void (process.env.EXA_API_KEY = "exa-test-key-010c1"))
  afterEach(() => {
    delete process.env.MAX_SPEND_MICROUSD_PER_RUN
    world.hook.before = null
  })

  /** Save the capture on a candidate of the run and read the stored discovery back. */
  async function storedDiscovery(runId: string, capture: unknown): Promise<Obj> {
    const candidateId = await saveCandidate(db, OWNER, runId, { list: "candidates", drugEcId: CANDIDATE_FIXTURE.result.candidates[0].drug_ec_id })
    const i = input(B) as unknown as Obj
    assert.ok(await saveLiteratureTrace(db, OWNER, runId, { candidateId, capture, claim: i.claim, judge: i.judge, proposals: [], confirmations: [] } as never))
    const [read] = (await getLiteratureTraces(db, OWNER, runId, candidateId))! as unknown as Obj[]
    return (read.trace as Obj).discovery as Obj
  }

  it("discoveryStep null: a gap gets no Exa request and no reservation", async () => {
    const runId = await dossierRun()
    const s = service({ discover: null })
    const capture = (await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: null }, litDeps(s) as never)) as unknown as Obj
    assert.ok(s.calls.length > 0, "the search ran")
    assert.equal(exaRequests(), 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
    assert.equal((capture.discovery as Obj).state, "not_run")
  })
  it("budget left below one 7,000 µUSD search: discovery not_run stopped: budget_exhausted (never failed), no Exa request, no reservation", async () => {
    const runId = await dossierRun()
    process.env.MAX_SPEND_MICROUSD_PER_RUN = String(exaReservation(10) - 1)
    const s = service({ discover: null })
    const capture = await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never)
    assert.equal(exaRequests(), 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
    delete process.env.MAX_SPEND_MICROUSD_PER_RUN
    const d = await storedDiscovery(runId, capture)
    assert.deepEqual([d.state, d.reason], ["not_run", "stopped: budget_exhausted"])
  })
  it("a cancel between the halt read and the reservation: discovery not_run stopped: cancelled, no Exa request, nothing reserved", async () => {
    const runId = await dossierRun()
    let cancelled = false
    world.hook.before = async (text) => {
      if (!cancelled && /insert\s+into\s+"?spend_reservations/i.test(text)) {
        cancelled = true
        assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
      }
    }
    const s = service({ discover: null })
    const capture = await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never)
    world.hook.before = null
    assert.ok(cancelled, "the reservation was attempted after the halt read")
    assert.equal(exaRequests(), 0)
    const rows = await reservationsOf(db, runId)
    assert.ok(rows.every((r) => r.state !== "reserved" && r.state !== "dispatched"), "no reservation left open")
    assert.ok(rows.every((r) => r.state !== "settled" || r.actual_microusd === 0), "nothing charged")
    const d = (capture as unknown as Obj).discovery as Obj
    assert.deepEqual([d.state, d.reason], ["not_run", "stopped: cancelled"])
  })
  it("a cancel while the Exa request is in flight: the gate aborts it, discovery stored failed stopped: cancelled, the call settled", async () => {
    const runId = await dossierRun()
    let aborted = false
    http.restore()
    http = mockFetch({
      // The request was sent; the run is cancelled while it waits, and only the spend gate's abort ends it.
      "api.exa.ai": async (call) => {
        assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
        const { promise, reject } = Promise.withResolvers<Response>()
        const signal = call.init.signal!
        signal.addEventListener("abort", () => {
          aborted = true
          reject(signal.reason ?? new DOMException("aborted", "AbortError"))
        })
        return promise
      },
    })
    const s = service({ discover: null })
    const capture = await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never)
    assert.equal(exaRequests(), 1, "the request was sent")
    assert.ok(aborted, "the gate aborted it")
    const rows = await reservationsOf(db, runId)
    assert.deepEqual(rows.map((r) => [r.kind, r.state]), [["exa", "settled"]], "the paid call is settled, not released or left open")
    const d = await storedDiscovery(runId, capture)
    assert.deepEqual([d.state, d.reason], ["failed", "stopped: cancelled"])
    assert.deepEqual(d.results, [], "no results from an aborted call")
  })
  for (const [status, word] of [
    [429, "busy"],
    [503, "spend_unavailable"],
  ] as const) {
    it(`a ${status} refusal at the Exa gate: discovery stored failed ${word}, with no UI sentence in the row`, async () => {
      const sentence = `UI-SENTENCE ${status}: This run is busy. Try again.`
      const s = service({
        discover: async () => {
          throw new RunBudgetError(status, sentence)
        },
      })
      const capture = await traceLiterature(litOptions(B), s.deps)
      assert.equal(s.discovers.length, 1)
      const runId = await dossierRun()
      const from = world.counter.statements.length
      const d = await storedDiscovery(runId, capture)
      assert.deepEqual([d.state, d.reason], ["failed", word])
      assert.ok(!JSON.stringify(world.counter.statements.slice(from)).includes("UI-SENTENCE"), "the stored row holds no message text")
    })
  }
  it("every paid-call slot of the run in use: the Exa call is refused busy and the trace stores discovery failed busy, no Exa request", async () => {
    const runId = await dossierRun()
    for (let i = 0; i < 4; i++) await reserveSpend(db, { runId, key: `llm:slot-${i}`, kind: "llm", microusd: 10, tokens: 10 })
    // exaDiscover waits up to 30 s of wall clock (Date.now) for a slot; each Date.now reading here is 31 s later, so it gives up at once.
    const realNow = Date.now
    let reads = 0
    Date.now = () => realNow() + 31_000 * reads++
    let capture: unknown
    try {
      const s = service({ discover: null })
      capture = await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never)
    } finally {
      Date.now = realNow
    }
    assert.equal(exaRequests(), 0)
    const d = (capture as Obj).discovery as Obj
    assert.deepEqual([d.state, d.reason], ["failed", "busy"])
  })
  it("waiting for a paid-call slot ends at the trace's deadline: discovery failed deadline, no reservation, no Exa request, well before the 30 s slot wait", async () => {
    const runId = await dossierRun()
    for (let i = 0; i < 4; i++) await reserveSpend(db, { runId, key: `llm:slot-${i}`, kind: "llm", microusd: 10, tokens: 10 })
    const o = litOptions(B) as unknown as Obj
    const s = service({
      // The last request before discovery leaves 300 ms of the trace's deadline.
      over: (url, _init, svc) => {
        if (url.endsWith("/PMC6890621.2.json")) svc.clock.advance(o.deadline_ms - 300 - (svc.clock.now() - svc.calls[0].at))
        return undefined
      },
      discover: null,
    })
    const began = performance.now()
    const capture = (await traceLiteratureForRun({ db, runId, disease: RA, options: o as never, discoveryStep: "dossier_discovery" }, litDeps(s) as never)) as unknown as Obj
    // 300 ms of deadline left, then at most one 250 ms poll before the wait sees the abort; 500 ms of slack for the test host.
    assert.ok(performance.now() - began < 300 + 250 + 500, `ended near the deadline (${Math.round(performance.now() - began)} ms)`)
    assert.equal(exaRequests(), 0)
    assert.deepEqual((await reservationsOf(db, runId)).filter((r) => r.kind === "exa"), [])
    const d = capture.discovery as Obj
    assert.deepEqual([d.state, d.reason], ["failed", "deadline"])
  })
  it("a slot that frees during the wait, before the deadline, lets the call go on: one Exa request, settled, discovery used", async () => {
    const runId = await dossierRun()
    for (let i = 0; i < 4; i++) await reserveSpend(db, { runId, key: `llm:slot-${i}`, kind: "llm", microusd: 10, tokens: 10 })
    http.restore()
    const recorded = B.capture.discovery as unknown as Obj
    http = mockFetch({ "api.exa.ai": () => new Response(JSON.stringify({ results: (recorded.results as Obj[]).map((x) => ({ url: x.url })) }), { status: 200 }) })
    // The first (refused) reserve attempt frees one slot shortly after, so a later poll of the wait gets it.
    let freed = null as Promise<unknown> | null
    world.hook.before = (text) => {
      if (freed === null && /insert\s+into\s+"?spend_reservations/i.test(text)) {
        freed = new Promise((resolve) => setTimeout(() => resolve(releaseSpend(db, runId, "llm:slot-0")), 50))
      }
    }
    const s = service({ discover: null })
    const capture = (await traceLiteratureForRun({ db, runId, disease: RA, options: litOptions(B), discoveryStep: "dossier_discovery" }, litDeps(s) as never)) as unknown as Obj
    world.hook.before = null
    assert.ok(freed, "the slot was freed after a refused attempt")
    await freed
    assert.equal(exaRequests(), 1)
    const exa = (await reservationsOf(db, runId)).filter((r) => r.kind === "exa")
    assert.deepEqual(exa.map((r) => r.state), ["settled"])
    assert.equal((capture.discovery as Obj).state, "used")
  })
  it("an AssertionError from the discover dependency propagates out of the trace", async () => {
    const s = service({
      discover: async () => {
        throw new AssertionError("discover: a broken invariant")
      },
    })
    await assert.rejects(traceLiterature(litOptions(B), s.deps), (e: unknown) => e instanceof AssertionError)
    assert.equal(s.discovers.length, 1)
  })
})
