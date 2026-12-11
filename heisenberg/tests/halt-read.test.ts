// 010c1, the bounded halt read (failure case 13; closes the 010a/010b roadmap item): before each attempt searchTrials
// and traceLiterature race the run's halt read against min(HALT_READ_MS_MAX, the remaining deadline). A read that
// rejects (anything but an AssertionError) or does not settle in time ends that request and every later one
// not_requested "stopped: halt_failed", keeps the attempts made, returns the capture and reports the error; an
// AssertionError is rethrown. The capture then builds, saves and reads back. Written from the slice contract by an
// independent author, over the recorded 010a and 010b fixtures.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { searchTrials } from "../lib/ctgov"
import { HALT_READ_MS_MAX } from "../lib/spend"
import { buildLiteratureTrace, getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import { traceLiterature } from "../lib/pubmed"
import { buildTrialSearch, getTrialSearches, saveTrialSearch } from "../lib/trial-records"
import { OWNER, blockNetwork, pgliteStore, type NetworkBlock, type Obj, type Store } from "./_dossier"
import { input, loadFixture as litFixture, recordedDiscovery, seedLitRun, service, type Capture, type Service, type TraceOptions } from "./_literature-010b"
import { captureConsole, type Captured } from "./_spend"
import { fixtureRegistry, loadFixture as trialFixture, options, pageUrl, seedTrialRun } from "./_trials"

const HALT_FAILED = "stopped: halt_failed"
const AZA = trialFixture("azathioprine")
const B = litFixture("b")
const C = litFixture("c")
const litOpts = (f: typeof B): TraceOptions => structuredClone(f.capture.options) as unknown as TraceOptions

const down = () => new Error("halt read down: connection reset 7731")
/** A halt read that never settles; a ref'd timer keeps the process alive while it hangs. */
function hanging(): Promise<never> {
  return Promise.withResolvers<never>().promise
}

let net: NetworkBlock
let log: Captured
let keepAlive: ReturnType<typeof setInterval>
before(() => {
  net = blockNetwork()
  keepAlive = setInterval(() => {}, 1000)
})
after(() => {
  clearInterval(keepAlive)
  assert.equal(net.calls(), 0, "only deps.fetch is used")
  net.restore()
})
beforeEach(() => void (log = captureConsole()))
afterEach(() => log.restore())

const reported = () => log.calls.some((c) => c.level === "error") && log.lines().some((l) => l.includes("halt read down"))

// ---------- ClinicalTrials.gov ----------

describe("searchTrials: a failed halt read", () => {
  it("rejecting before the first request: every request not_requested halt_failed, no fetch, outcome stopped, the capture returned and the error reported", async () => {
    const r = fixtureRegistry("azathioprine", undefined, async () => {
      throw down()
    })
    const capture = await searchTrials(options(), r.deps)
    assert.equal(r.calls.length, 0)
    assert.ok(capture.requests.length > 0, "the unrequested requests are listed")
    for (const q of capture.requests) assert.deepEqual([q.state, q.reason, q.attempts, q.bytes], ["not_requested", HALT_FAILED, 0, null])
    const record = buildTrialSearch(capture, AZA.terms) as Obj
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["stopped", null])
    assert.ok(reported(), "the error goes to reportError")
  })
  it("rejecting after page 1 was fetched: the studies are not_requested halt_failed, the fetched requests are kept, outcome not stopped", async () => {
    let reads = 0
    const r = fixtureRegistry("azathioprine", undefined, async () => {
      if (++reads >= 3) throw down()
      return null
    })
    const capture = await searchTrials(options(), r.deps)
    assert.equal(r.calls.length, 2, "version and page 1, nothing after the failed read")
    const [version, page, ...studies] = capture.requests
    assert.deepEqual([version.kind, version.state, page.kind, page.state], ["version", "fetched", "page", "fetched"])
    assert.ok(studies.length > 0)
    for (const q of studies) assert.deepEqual([q.kind, q.state, q.reason, q.attempts], ["study", "not_requested", HALT_FAILED, 0])
    const record = buildTrialSearch(capture, AZA.terms) as Obj
    assert.notEqual(record.outcome.state, "stopped", "page 1 was fetched")
    assert.equal(record.outcome.state, "incomplete")
  })
  it("rejecting before a retry: the failed attempt and its status are kept", async () => {
    const page = pageUrl(options())
    let pageCalls = 0
    const r = fixtureRegistry(
      "azathioprine",
      (url) => (url === page ? (pageCalls++, new Response("down", { status: 500 })) : undefined),
      async () => {
        if (pageCalls > 0) throw down()
        return null
      }
    )
    const capture = await searchTrials(options(), r.deps)
    const p = capture.requests.find((q) => q.kind === "page")!
    assert.deepEqual([p.state, p.reason, p.attempts, p.http_status, p.bytes], ["not_requested", HALT_FAILED, 1, 500, null])
    assert.equal(r.calls.length, 2)
    assert.deepEqual((buildTrialSearch(capture, AZA.terms) as Obj).outcome.state, "stopped")
  })
  it("an AssertionError from the halt read is rethrown, not recorded", async () => {
    const r = fixtureRegistry("azathioprine", undefined, async () => {
      throw new AssertionError("halt: a stored run row broke its pair check")
    })
    await assert.rejects(searchTrials(options(), r.deps), (e: unknown) => e instanceof AssertionError)
    assert.equal(r.calls.length, 0)
  })
  it("a read that never settles is cut at HALT_READ_MS_MAX", async () => {
    assert.equal(HALT_READ_MS_MAX, 5_000)
    const r = fixtureRegistry("azathioprine", undefined, hanging)
    const began = performance.now()
    const capture = await searchTrials(options(), r.deps)
    const took = performance.now() - began
    assert.ok(took >= HALT_READ_MS_MAX - 50 && took < HALT_READ_MS_MAX + 2_000, `cut after ${Math.round(took)} ms`)
    assert.equal(r.calls.length, 0)
    for (const q of capture.requests) assert.deepEqual([q.state, q.reason], ["not_requested", HALT_FAILED])
    assert.deepEqual((buildTrialSearch(capture, AZA.terms) as Obj).outcome.state, "stopped")
  })
  it("a read that never settles with less of the deadline left is cut at the deadline, not after HALT_READ_MS_MAX", async () => {
    const o = options()
    let reads = 0
    const r = fixtureRegistry(
      "azathioprine",
      (url, _init, reg) => {
        // After the version, 300 ms of the deadline are left once the pace has passed.
        if (url.endsWith("/version")) reg.clock.advance(o.deadline_ms - o.pace_ms - 300)
        return undefined
      },
      () => (++reads >= 2 ? hanging() : Promise.resolve(null))
    )
    const began = performance.now()
    const capture = await searchTrials(o, r.deps)
    const took = performance.now() - began
    assert.ok(took < o.pace_ms + 300 + 1_000, `ended within the deadline (${Math.round(took)} ms)`)
    assert.equal(r.calls.length, 1, "only the version")
    const page = capture.requests.find((q) => q.kind === "page")!
    assert.deepEqual([page.state, page.reason, page.attempts], ["not_requested", HALT_FAILED, 0])
    assert.ok(log.calls.some((c) => c.level === "error"), "the timed-out read is reported")
    assert.ok(r.calls.every((c) => c.at - r.calls[0].at < o.deadline_ms))
  })
})

// ---------- PubMed and PMC ----------

describe("traceLiterature: a failed halt read", () => {
  it("rejecting before the search: every request not_requested halt_failed, search stopped with no count, the capture returned and reported", async () => {
    const s = service({
      halt: async () => {
        throw down()
      },
      discover: null,
    })
    const capture = (await traceLiterature(litOpts(C), s.deps)) as Capture
    assert.equal(s.calls.length, 0)
    assert.ok(capture.requests.length > 0)
    for (const q of capture.requests) assert.deepEqual([q.state, q.reason, q.attempts, q.bytes], ["not_requested", HALT_FAILED, 0, null])
    const t = buildLiteratureTrace(capture, input(C)) as unknown as Obj
    assert.deepEqual([t.search.state, t.search.count], ["stopped", null])
    assert.ok(reported())
  })
  it("rejecting after the search: the rest are not_requested halt_failed, the search's fetch is kept", async () => {
    let reads = 0
    const s = service({
      halt: async () => {
        if (++reads >= 2) throw down()
        return null
      },
      discover: null,
    })
    const capture = (await traceLiterature(litOpts(C), s.deps)) as Capture
    assert.equal(s.calls.length, 1)
    const [esearch, ...rest] = capture.requests
    assert.deepEqual([esearch.kind, esearch.state], ["esearch", "fetched"])
    assert.ok(rest.length > 0)
    for (const q of rest) assert.deepEqual([q.state, q.reason, q.attempts], ["not_requested", HALT_FAILED, 0])
    const t = buildLiteratureTrace(capture, input(C)) as unknown as Obj
    assert.notEqual(t.search.state, "stopped")
  })
  it("rejecting before discovery: discovery is not run (stopped: halt_failed) and Exa is never asked", async () => {
    let s: Service | null = null
    s = service({
      halt: async () => {
        if (s!.calls.some((c) => c.url.endsWith("/PMC6890621.2.json"))) throw down()
        return null
      },
      discover: recordedDiscovery,
    })
    const capture = (await traceLiterature(litOpts(B), s.deps)) as Capture
    assert.ok(s.calls.some((c) => c.url.endsWith("/PMC6890621.2.json")), "the last request before discovery ran")
    assert.equal(s.discovers.length, 0)
    const d = capture.discovery as Obj
    assert.deepEqual([d.state, d.reason], ["not_run", HALT_FAILED])
  })
  it("an AssertionError from the halt read is rethrown", async () => {
    const s = service({
      halt: async () => {
        throw new AssertionError("halt: a stored run row broke its pair check")
      },
      discover: null,
    })
    await assert.rejects(traceLiterature(litOpts(C), s.deps), (e: unknown) => e instanceof AssertionError)
    assert.equal(s.calls.length, 0)
  })
  it("a read that never settles near the deadline is cut within it", async () => {
    const o = litOpts(C) as unknown as Obj
    let reads = 0
    const s = service({
      over: (url, _init, svc) => {
        if (url.includes("/esearch.fcgi")) svc.clock.advance(o.deadline_ms - o.pace_ms - 300)
        return undefined
      },
      halt: () => (++reads >= 2 ? hanging() : Promise.resolve(null)),
      discover: null,
    })
    const began = performance.now()
    const capture = (await traceLiterature(o as unknown as TraceOptions, s.deps)) as Capture
    const took = performance.now() - began
    assert.ok(took < o.pace_ms + 300 + 1_000, `ended within the deadline (${Math.round(took)} ms)`)
    assert.equal(s.calls.length, 1)
    const next = capture.requests[1]
    assert.deepEqual([next.state, next.reason, next.attempts], ["not_requested", HALT_FAILED, 0])
    assert.ok(log.calls.some((c) => c.level === "error"), "the timed-out read is reported")
  })
})

// ---------- stored ----------

describe("a halt_failed capture builds, saves and reads back", () => {
  let st: Store
  before(async () => void (st = await pgliteStore()))
  after(async () => st.close())

  it("a trial search stopped before page 1: stored outcome stopped, every request's reason intact", async () => {
    const r = fixtureRegistry("azathioprine", undefined, async () => {
      throw down()
    })
    const capture = await searchTrials(options(), r.deps)
    const t = await seedTrialRun(st.db)
    assert.ok(await saveTrialSearch(st.db, OWNER, t.runId, { candidateId: t.azaId, capture, terms: AZA.terms }))
    const [read] = (await getTrialSearches(st.db, OWNER, t.runId, t.azaId))!
    const stored = read.search as Obj
    assert.deepEqual([stored.outcome.state, stored.outcome.total_count], ["stopped", null])
    assert.deepEqual(
      (stored.requests as Obj[]).map((q) => [q.state, q.reason]),
      capture.requests.map(() => ["not_requested", HALT_FAILED])
    )
  })
  it("a trial search cut after page 1: stored with the studies' halt_failed reasons", async () => {
    let reads = 0
    const r = fixtureRegistry("azathioprine", undefined, async () => {
      if (++reads >= 3) throw down()
      return null
    })
    const capture = await searchTrials(options(), r.deps)
    const t = await seedTrialRun(st.db)
    assert.ok(await saveTrialSearch(st.db, OWNER, t.runId, { candidateId: t.azaId, capture, terms: AZA.terms }))
    const [read] = (await getTrialSearches(st.db, OWNER, t.runId, t.azaId))!
    const studies = ((read.search as Obj).requests as Obj[]).filter((q) => q.kind === "study")
    assert.ok(studies.length > 0)
    for (const q of studies) assert.deepEqual([q.state, q.reason], ["not_requested", HALT_FAILED])
  })
  it("a literature trace stopped before the search: stored search stopped, reasons intact; one cut before discovery keeps its discovery state", async () => {
    const s = service({
      halt: async () => {
        throw down()
      },
      discover: null,
    })
    const capture = (await traceLiterature(litOpts(C), s.deps)) as Capture
    const run = await seedLitRun(st.db)
    const i = input(C) as unknown as Obj
    assert.ok(await saveLiteratureTrace(st.db, OWNER, run.runId, { candidateId: run.teriId, capture, claim: i.claim, judge: i.judge, proposals: [], confirmations: [] } as never))
    const [read] = (await getLiteratureTraces(st.db, OWNER, run.runId, run.teriId))! as unknown as Obj[]
    const trace = read.trace as Obj
    assert.deepEqual([trace.search.state, trace.search.count], ["stopped", null])
    for (const q of trace.requests as Obj[]) assert.deepEqual([q.state, q.reason], ["not_requested", HALT_FAILED])

    let s2: Service | null = null
    s2 = service({
      halt: async () => {
        if (s2!.calls.some((c) => c.url.endsWith("/PMC6890621.2.json"))) throw down()
        return null
      },
      discover: recordedDiscovery,
    })
    const cut = (await traceLiterature(litOpts(B), s2.deps)) as Capture
    const ib = input(B) as unknown as Obj
    const run2 = await seedLitRun(st.db)
    assert.ok(await saveLiteratureTrace(st.db, OWNER, run2.runId, { candidateId: run2.teriId, capture: cut, claim: ib.claim, judge: ib.judge, proposals: [], confirmations: [] } as never))
    const [read2] = (await getLiteratureTraces(st.db, OWNER, run2.runId, run2.teriId))! as unknown as Obj[]
    const d = (read2.trace as Obj).discovery as Obj
    assert.deepEqual([d.state, d.reason], ["not_run", HALT_FAILED])
  })
})

// ---------- review additions ----------

describe("no time left: deadline, with no halt read", () => {
  // The pace wait before the next request ends past the deadline (a slow sleep), so the halt read itself is asked
  // with no time left: it must answer deadline without reading.
  it("ctgov: the pace wait after the version overruns the deadline; the page is not_requested deadline (not halt_failed), no further halt read", async () => {
    const o = options()
    const r = fixtureRegistry("azathioprine")
    const deps = { ...r.deps, sleep: async (ms: number) => r.clock.advance(ms + o.deadline_ms) }
    const capture = await searchTrials(o, deps)
    assert.equal(r.calls.length, 1)
    assert.equal(r.halts(), 1, "only the read before the version")
    const page = capture.requests.find((q) => q.kind === "page")!
    assert.deepEqual([page.state, page.reason, page.attempts], ["not_requested", "deadline", 0])
    assert.ok(capture.requests.every((q) => q.reason !== HALT_FAILED))
  })
  it("pubmed: the pace wait after the search overruns the deadline; the next request is not_requested deadline, no further halt read", async () => {
    const o = litOpts(C) as unknown as Obj
    const s = service({ discover: null })
    const deps = { ...(s.deps as unknown as Obj), sleep: async (ms: number) => s.clock.advance(ms + o.deadline_ms) }
    const capture = (await traceLiterature(o as unknown as TraceOptions, deps as never)) as Capture
    assert.equal(s.calls.length, 1)
    assert.equal(s.halts(), 1)
    assert.deepEqual([capture.requests[1].state, capture.requests[1].reason], ["not_requested", "deadline"])
    assert.ok(capture.requests.every((q) => q.reason !== HALT_FAILED))
  })
  it("pubmed discovery: the deadline passed during the last request before it; discovery not_run deadline, no halt read for it, Exa not asked", async () => {
    const o = litOpts(B) as unknown as Obj
    const s = service({
      over: (url, _init, svc) => {
        if (url.endsWith("/PMC6890621.2.json")) svc.clock.advance(o.deadline_ms)
        return undefined
      },
      discover: recordedDiscovery,
    })
    const capture = (await traceLiterature(o as unknown as TraceOptions, s.deps)) as Capture
    assert.ok(s.calls.some((c) => c.url.endsWith("/PMC6890621.2.json")))
    assert.equal(s.halts(), s.calls.length, "one halt read per request, none for discovery")
    assert.equal(s.discovers.length, 0)
    const d = capture.discovery as Obj
    assert.deepEqual([d.state, d.reason], ["not_run", "deadline"])
  })
})

describe("the halt read's timer", () => {
  const pendingTimers = () => process.getActiveResourcesInfo().filter((x) => x === "Timeout").length
  it("is cleared when the read answers in time: a full search leaves no timer pending", async () => {
    const before = pendingTimers()
    const r = fixtureRegistry("azathioprine")
    const capture = await searchTrials(options(), r.deps)
    assert.ok(r.halts() > 3, "many halt reads")
    assert.ok(capture.requests.some((q) => q.state === "fetched"))
    assert.equal(pendingTimers(), before, "no halt timer outlives its read")
  })
  it("the same for a literature trace", async () => {
    const before = pendingTimers()
    const s = service({ discover: null })
    await traceLiterature(litOpts(C), s.deps)
    assert.ok(s.halts() > 3)
    assert.equal(pendingTimers(), before)
  })
})
