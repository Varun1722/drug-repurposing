// 010a, the live side (lib/ctgov.ts) and its pins: limits, URLs, options, searchTrials against crafted registries
// (every fetch goes through deps.fetch; the global fetch throws), and Gate B's held-out check (D7). Written from the
// slice contract and the binding interface by an independent author. Each search here is built with
// buildTrialSearch, so its outcome is the one a reader sees.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { after, before, describe, it } from "node:test"

import {
  CTGOV_API,
  CTGOV_TERMS,
  TRIAL_ATTEMPTS_MAX,
  TRIAL_DEADLINE_MS_MAX,
  TRIAL_PAGES_MAX,
  TRIAL_PAGE_SIZE_MAX,
  TRIAL_RESPONSE_BYTES_MAX,
  TRIAL_STUDIES_MAX,
  checkTrialOptions,
  ctgovUrls,
  searchTrials,
  type TrialCapture,
  type TrialSearchOptions,
} from "../lib/ctgov"
import { EVIDENCE_ARTIFACT_BYTES_MAX } from "../lib/evidence-records"
import { cancelRun, readRunHalt } from "../lib/spend"
import { createRun } from "../lib/runs"
import {
  NEON_HTTP_RESPONSE_BYTES_MAX,
  TRIAL_SEARCHES_PER_CANDIDATE_MAX,
  TRIAL_SEARCH_ARTIFACT_BYTES_MAX,
  TrialRecordError,
  buildTrialSearch,
  getTrialSearches,
  saveTrialSearch,
} from "../lib/trial-records"
import { CANDIDATE_FIXTURE, OWNER, blockNetwork, pgliteStore, sha256, type NetworkBlock, type Obj, type Store } from "./_dossier"
import {
  API,
  fixtureRegistry,
  hang,
  listedIds,
  loadFixture,
  options,
  pageBody,
  pageUrl,
  registry,
  studyUrl,
  fixtureBytes,
  seedTrialRun,
  utf8,
  type Registry,
} from "./_trials"

const AZA = loadFixture("azathioprine")
const TERI = loadFixture("teriflunomide")
const IDS = listedIds("azathioprine")

const isInvalid = (option: string) => (e: unknown) => {
  assert.ok(e instanceof TrialRecordError, `TrialRecordError, got ${String(e)}`)
  assert.equal(e.kind, "invalid")
  assert.ok(e.message.startsWith("invalid: "), e.message)
  assert.ok(e.message.includes(option), `names ${option}: ${e.message}`)
  return true
}

/** I5: attempts within calls_max, one fetch per attempt, and every fetch within the deadline from the first. */
function checkAttempts(capture: TrialCapture, r: Registry): void {
  const o = capture.options
  const attempts = capture.requests.reduce((n, q) => n + q.attempts, 0)
  assert.ok(attempts <= (1 + o.pages_max + o.studies_max) * o.attempts_max, `${attempts} attempts ≤ calls_max`)
  assert.equal(attempts, r.calls.length, "one fetch per recorded attempt")
  assert.ok(r.halts() >= r.calls.length, "halt asked before every attempt")
  assert.ok(r.calls.every((c) => c.redirect === "error"), "every fetch refuses redirects (F12)")
  if (r.calls.length > 0) assert.ok(r.calls.every((c) => c.at - r.calls[0].at < o.deadline_ms), "no fetch begins after the deadline")
  for (const q of capture.requests) {
    assert.equal(q.bytes !== null, q.state === "fetched", `${q.url}: bytes iff fetched`)
    assert.equal(q.reason === null, q.state === "fetched", `${q.url}: reason null iff fetched`)
    if (q.state === "not_requested" && !q.reason!.startsWith("stopped: ")) assert.equal(q.attempts, 0, `${q.url}: not requested, no attempt`)
    if (q.state === "not_requested" && q.attempts === 0) assert.equal(q.http_status, null, `${q.url}: no attempt, no status`)
  }
}

const search = async (o: TrialSearchOptions, r: Registry) => {
  const capture = await searchTrials(o, r.deps)
  checkAttempts(capture, r)
  return { capture, record: buildTrialSearch(capture, AZA.terms) as Obj }
}
const studyReq = (c: TrialCapture, id: string) => {
  const q = c.requests.find((x) => x.kind === "study" && x.nct_id === id)
  assert.ok(q, `study request ${id}`)
  return q
}
const pageReq = (c: TrialCapture) => c.requests.find((x) => x.kind === "page")!

let net: NetworkBlock
before(() => void (net = blockNetwork()))
after(() => {
  assert.equal(net.calls(), 0, "searchTrials never touches the global fetch")
  net.restore()
})

describe("pinned limits and terms", () => {
  it("has the contract's caps", () => {
    assert.deepEqual(
      [CTGOV_API, TRIAL_PAGE_SIZE_MAX, TRIAL_PAGES_MAX, TRIAL_STUDIES_MAX, TRIAL_ATTEMPTS_MAX, TRIAL_DEADLINE_MS_MAX, TRIAL_RESPONSE_BYTES_MAX],
      ["https://clinicaltrials.gov/api/v2", 100, 5, 20, 3, 120_000, 1024 * 1024]
    )
    assert.equal(TRIAL_RESPONSE_BYTES_MAX, EVIDENCE_ARTIFACT_BYTES_MAX)
  })
  it("(T4) CTGOV_TERMS is the fixtures' terms object, with F4's attribution", () => {
    assert.deepEqual(CTGOV_TERMS, AZA.terms)
    assert.deepEqual(CTGOV_TERMS, TERI.terms)
    assert.equal(
      CTGOV_TERMS.attribution,
      "Source: ClinicalTrials.gov, a U.S. Government database of the National Library of Medicine. Every stored response body is unmodified, byte for byte; registry_at_start holds the registry's dataTimestamp, read once at the start of the search (the date ClinicalTrials.gov processed the data), or null when it was not read. A dated snapshot, which may not be current."
    )
  })
  it("(T8) the per-search byte budget fits neon-http's response limit for a candidate's searches", () => {
    assert.deepEqual([TRIAL_SEARCH_ARTIFACT_BYTES_MAX, NEON_HTTP_RESPONSE_BYTES_MAX], [8 * 1024 * 1024, 64 * 1000 * 1000])
    assert.ok((TRIAL_SEARCHES_PER_CANDIDATE_MAX * TRIAL_SEARCH_ARTIFACT_BYTES_MAX * 4) / 3 < NEON_HTTP_RESPONSE_BYTES_MAX)
  })
})

describe("URLs (D1)", () => {
  it("builds every recorded URL byte for byte", () => {
    for (const f of [AZA, TERI]) {
      const urls = ctgovUrls(f.capture.options)
      for (const q of f.capture.requests) {
        const want = q.kind === "version" ? urls.version : q.kind === "page" ? urls.page(null) : urls.study(q.nct_id!)
        assert.equal(want, q.url)
      }
      // Our own builder agrees, so crafted captures carry the URLs the code would build.
      assert.equal(pageUrl(f.capture.options), pageReq(f.capture).url)
    }
    assert.equal(ctgovUrls(AZA.capture.options).page("tok"), `${pageReq(AZA.capture).url}&pageToken=tok`)
    assert.equal(ctgovUrls(AZA.capture.options).version, `${API}/version`)
  })
})

describe("options (D6)", () => {
  it("accepts the fixture's options as they are", () => {
    assert.deepEqual(checkTrialOptions(structuredClone(AZA.capture.options)), AZA.capture.options)
    assert.deepEqual(checkTrialOptions(structuredClone(TERI.capture.options)), TERI.capture.options)
  })
  it("refuses caps that do not fit the deadline without retries, and accepts the boundary", () => {
    const o = AZA.capture.options
    assert.ok((1 + o.pages_max + o.studies_max) * o.pace_ms <= o.deadline_ms, "the fixture's constants agree")
    assert.equal((1 + o.pages_max + o.studies_max) * o.attempts_max, 69, "calls_max 69 for the fixture's options")
    assert.throws(() => checkTrialOptions(options({ pace_ms: 3000 })), isInvalid("deadline_ms"))
    assert.throws(() => checkTrialOptions(options({ deadline_ms: 34_499 })), isInvalid("deadline_ms"))
    assert.equal(checkTrialOptions(options({ deadline_ms: 34_500 })).deadline_ms, 34_500)
  })
  it("refuses each option outside its limits, non-integers, unknown and missing keys", () => {
    const over: [string, Obj][] = [
      ["page_size", { page_size: 101 }],
      ["page_size", { page_size: 0 }],
      ["pages_max", { pages_max: 6 }],
      ["studies_max", { studies_max: 21 }],
      ["attempts_max", { attempts_max: 4 }],
      ["attempts_max", { attempts_max: 0 }],
      ["deadline_ms", { deadline_ms: 120_001 }],
      ["response_bytes_max", { response_bytes_max: 1024 * 1024 + 1 }],
      ["pace_ms", { pace_ms: 1.5 }],
      ["attempt_timeout_ms", { attempt_timeout_ms: 0 }],
      ["cutoff", { cutoff: "2026-02-30" }],
      ["cutoff", { cutoff: "2026-12" }],
      ["cutoff", { cutoff: "2026-12-09T00:00:00Z" }],
      ["intervention", { query: { intervention: "", condition: "Rheumatoid arthritis" } }],
      ["condition", { query: { intervention: "Azathioprine", condition: "" } }],
      ["extra", { extra: 1 }],
    ]
    for (const [name, o] of over) assert.throws(() => checkTrialOptions({ ...AZA.capture.options, ...o }), isInvalid(name), name)
    const { pace_ms: _, ...missing } = AZA.capture.options
    assert.throws(() => checkTrialOptions(missing), isInvalid("pace_ms"))
  })
  it("(5) a malformed cutoff is refused with zero fetch calls", async () => {
    const r = registry(() => new Response("{}"))
    await assert.rejects(searchTrials(options({ cutoff: "2014-02-30" }), r.deps), isInvalid("cutoff"))
    await assert.rejects(searchTrials({ ...options(), page_size: 1000 }, r.deps), isInvalid("page_size"))
    assert.equal(r.calls.length, 0)
  })
})

describe("searchTrials against the recorded registry", () => {
  it("asks version, page 1, then each listed id in listed order, paced, and keeps every byte", async () => {
    const r = fixtureRegistry("azathioprine")
    const { capture, record } = await search(options(), r)
    assert.deepEqual(capture.requests.map((q) => q.url), [`${API}/version`, pageReq(AZA.capture).url, ...IDS.map(studyUrl)])
    assert.deepEqual(r.calls.map((c) => c.url), capture.requests.map((q) => q.url))
    for (const q of capture.requests) {
      const rec = AZA.capture.requests.find((x) => x.url === q.url)!
      assert.deepEqual([q.kind, q.nct_id, q.state, q.reason, q.attempts, q.http_status], [rec.kind, rec.nct_id, "fetched", null, 1, 200])
      assert.deepEqual(Buffer.from(q.bytes!), Buffer.from(rec.bytes!), `${q.url} byte for byte`)
      assert.match(q.retrieved_at!, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/)
    }
    for (let i = 1; i < r.calls.length; i++) assert.ok(r.calls[i].at - r.calls[i - 1].at >= 1500, `pace_ms before call ${i}`)
    assert.deepEqual(record.outcome, { state: "matches", total_count: 14, ids_listed: 14, ids_fetched: 14 })
  })
  it("(2) the teriflunomide search is zero_matches with total_count 0", async () => {
    const r = fixtureRegistry("teriflunomide")
    const { capture, record } = await search(TERI.capture.options, r)
    assert.equal(capture.requests.length, 2)
    assert.deepEqual(record.outcome, { state: "zero_matches", total_count: 0, ids_listed: 0, ids_fetched: 0 })
  })
})

describe("(2) timeout against zero matches", () => {
  it("page 1 never answering within attempt_timeout_ms gives timeout with total_count null, never 0", async () => {
    const page = pageUrl(TERI.capture.options)
    const r = fixtureRegistry("teriflunomide", (url, init) => (url === page ? hang(init) : undefined))
    const o = { ...TERI.capture.options, attempt_timeout_ms: 20 }
    const { capture, record } = await search(o, r)
    const p = pageReq(capture)
    assert.deepEqual([p.state, p.reason, p.bytes, p.retrieved_at], ["timeout", "attempt_timeout", null, null])
    assert.equal(p.attempts, o.attempts_max, "a timeout is retried")
    assert.equal(record.outcome.state, "timeout")
    assert.equal(record.outcome.total_count, null)
    assert.notEqual(record.outcome.total_count, 0)
    assert.ok(!capture.requests.some((q) => q.kind === "study"), "no study listed")
  })
  it("a deadline reached mid-search gives incomplete, the unrequested studies listed deadline", async () => {
    const r = fixtureRegistry("azathioprine", (url, _init, reg) => {
      // Each study takes 10 s, but never past the deadline: a real attempt is aborted there, so its bytes never arrive later.
      if (url.includes("/studies/NCT")) reg.clock.advance(Math.max(0, Math.min(10_000, reg.calls[0].at + options().deadline_ms - 1 - reg.clock.now())))
      return undefined
    })
    const { capture, record } = await search(options(), r)
    const studies = capture.requests.filter((q) => q.kind === "study")
    assert.deepEqual(studies.map((q) => q.nct_id), IDS, "every listed id is a request, none dropped")
    const cut = studies.filter((q) => q.state !== "fetched")
    assert.ok(cut.length > 0 && studies.some((q) => q.state === "fetched"), "the deadline cut the search part way")
    for (const q of cut) {
      assert.ok(
        (q.state === "not_requested" && q.reason === "deadline") || (q.state === "timeout" && q.reason === "deadline"),
        `${q.nct_id}: ${q.state} ${q.reason}`
      )
    }
    assert.ok(cut.some((q) => q.state === "not_requested" && q.reason === "deadline" && q.attempts === 0))
    assert.deepEqual([record.outcome.state, record.outcome.total_count, record.outcome.ids_listed], ["incomplete", 14, 14])
  })
})

describe("(3) inaccessible pages and studies", () => {
  it("a 500 after retries on page 1 is inaccessible with status and kind; no study requested", async () => {
    const page = pageUrl(options())
    const r = fixtureRegistry("azathioprine", (url) => (url === page ? new Response("boom", { status: 500 }) : undefined))
    const { capture, record } = await search(options(), r)
    const p = pageReq(capture)
    assert.deepEqual([p.state, p.http_status, p.attempts, p.bytes], ["inaccessible", 500, 3, null])
    assert.ok(p.reason!.startsWith("server: "), p.reason!)
    assert.ok(p.reason!.length <= "server: ".length + 160)
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["inaccessible", null])
    assert.ok(!capture.requests.some((q) => q.kind === "study"))
  })
  it("a 404 study is inaccessible at once; a 500 study after retries; a dropped connection; the others are kept", async () => {
    const [notFound, server, conn] = [IDS[0], IDS[1], IDS[2]]
    const r = fixtureRegistry("azathioprine", (url) => {
      if (url === studyUrl(notFound)) return new Response("missing", { status: 404 })
      if (url === studyUrl(server)) return new Response("down", { status: 503 })
      if (url === studyUrl(conn)) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })
      return undefined
    })
    const { capture, record } = await search(options(), r)
    const nf = studyReq(capture, notFound)
    assert.deepEqual([nf.state, nf.http_status, nf.attempts], ["inaccessible", 404, 1])
    assert.ok(nf.reason!.startsWith("not_found: HTTP 404"), nf.reason!)
    const sv = studyReq(capture, server)
    assert.deepEqual([sv.state, sv.http_status, sv.attempts], ["inaccessible", 503, 3])
    assert.ok(sv.reason!.startsWith("server: "), sv.reason!)
    const cn = studyReq(capture, conn)
    assert.deepEqual([cn.state, cn.http_status, cn.attempts], ["inaccessible", null, 3])
    assert.ok(cn.reason!.startsWith("connection: "), cn.reason!)
    assert.equal(record.studies.length, 11, "the other studies are kept")
    assert.deepEqual([record.outcome.state, record.outcome.total_count, record.outcome.ids_fetched], ["incomplete", 14, 11])
    for (const id of [notFound, server, conn]) {
      const q = (record.requests as Obj[]).find((x) => x.nct_id === id)!
      assert.equal(q.state, "inaccessible", `${id} listed in the record`)
      assert.equal(q.artifact, null)
    }
  })
  it("a retryable failure then 200 is fetched on the second attempt", async () => {
    let n = 0
    const r = fixtureRegistry("azathioprine", (url) => (url === studyUrl(IDS[3]) && n++ === 0 ? new Response("", { status: 503 }) : undefined))
    const { capture } = await search(options(), r)
    const q = studyReq(capture, IDS[3])
    assert.deepEqual([q.state, q.attempts, q.http_status], ["fetched", 2, 200])
  })
  const pageCases: [string, string, TrialSearchOptions, string][] = [
    ["(T2) a non-JSON page", "<html>maintenance</html>", options(), "bad_response: "],
    ["(T2) a page failing its schema", JSON.stringify({ totalCount: "many", studies: {} }), options(), "bad_response: "],
    ["(T11) a page 1 without totalCount", JSON.stringify({ studies: [] }), options(), "bad_response: "],
    ["(T9, F10) a page listing page_size + 1 ids", pageBody(IDS.slice(0, 3), 3), options({ page_size: 2 }), "bad_response: more than page_size ids"],
  ]
  for (const [name, body, o, reason] of pageCases) {
    it(`${name} keeps its bytes as an artifact, is inaccessible bad_response in the record, and paging stops`, async () => {
      const page = pageUrl(o)
      const r = fixtureRegistry("azathioprine", (url) => (url === page ? new Response(body, { status: 200 }) : undefined))
      const { capture, record } = await search(o, r)
      const p = pageReq(capture)
      assert.deepEqual([p.state, p.http_status, Buffer.from(p.bytes!).toString("utf8")], ["fetched", 200, body], "the capture keeps the bytes")
      const q = (record.requests as Obj[]).find((x) => x.kind === "page")!
      assert.deepEqual([q.state, q.http_status, q.artifact], ["inaccessible", 200, { sha256: sha256(body), bytes: Buffer.byteLength(body) }])
      assert.ok(q.reason.startsWith(reason), q.reason)
      assert.ok(q.reason.length <= "bad_response: ".length + 160)
      assert.deepEqual([record.outcome.state, record.outcome.total_count, record.studies], ["inaccessible", null, []])
      assert.equal(r.calls.length, 2, "no further page or study")
    })
  }
})

describe("(6) oversized responses", () => {
  const MAX = 1024 * 1024
  const big = (n: number) => `{"totalCount":1,"pad":"${"x".repeat(n - 25)}"}`
  it("builds the padding to the size asked", () => assert.equal(big(MAX + 1).length, MAX + 1))
  for (const withLength of [true, false]) {
    it(`a page over 1 MiB ${withLength ? "with" : "without"} content-length is oversized, nothing kept`, async () => {
      const page = pageUrl(options())
      const body = big(MAX + 1)
      const r = fixtureRegistry("azathioprine", (url) => {
        if (url !== page) return undefined
        if (withLength) return new Response(body, { status: 200, headers: { "content-length": String(body.length) } })
        const bytes = new TextEncoder().encode(body)
        return new Response(
          new ReadableStream({
            start(c) {
              for (let i = 0; i < bytes.length; i += 65536) c.enqueue(bytes.slice(i, i + 65536))
              c.close()
            },
          }),
          { status: 200 }
        )
      })
      const { capture, record } = await search(options(), r)
      const p = pageReq(capture)
      assert.deepEqual([p.state, p.bytes, p.retrieved_at, p.http_status], ["oversized", null, null, 200])
      assert.match(p.reason!, new RegExp(`^(\\d+ bytes > ${MAX}|over ${MAX} bytes)$`))
      assert.deepEqual([record.outcome.state, record.outcome.total_count], ["oversized", null])
      assert.equal((record.requests as Obj[]).find((q) => q.kind === "page")!.artifact, null)
    })
  }
  it("stops reading an endless body soon after the cap", async () => {
    const page = pageUrl(options())
    const pulled: number[] = []
    const r = fixtureRegistry("azathioprine", (url) => {
      if (url !== page) return undefined
      const i = pulled.push(0) - 1
      const chunk = new Uint8Array(65536).fill(32)
      return new Response(
        new ReadableStream({
          pull(c) {
            pulled[i] += chunk.length
            c.enqueue(chunk)
          },
        }, { highWaterMark: 0 }),
        { status: 200 }
      )
    })
    const { capture } = await search(options(), r)
    assert.equal(pageReq(capture).state, "oversized")
    assert.ok(pulled.length > 0)
    for (const n of pulled) assert.ok(n <= MAX + 4 * 65536, `read ${n} bytes, the cap is ${MAX}`)
  })
})

describe("(8) caps", () => {
  it("totalCount over page_size × pages_max: no page past pages_max is asked for", async () => {
    const o = options({ page_size: 2 })
    const [a, b, c, d] = IDS
    const recorded = (id: string) => new Response(new Uint8Array(fixtureBytes(`${id}.json`)), { status: 200 })
    const r = registry((url) => {
      if (url === `${API}/version`) return new Response(new Uint8Array(fixtureBytes("version.azathioprine.json")), { status: 200 })
      if (url === pageUrl(o)) return new Response(pageBody([a, b], 5, "t2"), { status: 200 })
      if (url === pageUrl(o, "t2")) return new Response(pageBody([c, d], 5, "t3"), { status: 200 })
      const id = [a, b, c, d].find((x) => url === studyUrl(x))
      return id ? recorded(id) : new Response("unexpected", { status: 418 })
    })
    const { capture, record } = await search(o, r)
    assert.ok(!r.calls.some((x) => x.url.includes("pageToken=t3")), "page 3 never fetched")
    const pages = capture.requests.filter((q) => q.kind === "page")
    assert.deepEqual(pages.slice(0, 2).map((q) => [q.url, q.state]), [[pageUrl(o), "fetched"], [pageUrl(o, "t2"), "fetched"]])
    for (const q of pages.slice(2)) assert.deepEqual([q.state, q.reason, q.attempts], ["not_requested", "page_cap", 0])
    assert.deepEqual(capture.requests.filter((q) => q.kind === "study").map((q) => [q.nct_id, q.state]), [a, b, c, d].map((x) => [x, "fetched"]))
    assert.deepEqual(record.outcome, { state: "incomplete", total_count: 5, ids_listed: 4, ids_fetched: 4 })
  })
  it("more listed ids than studies_max: the rest are not_requested study_cap", async () => {
    const o = options({ studies_max: 2 })
    const ids = IDS.slice(0, 3)
    const r = fixtureRegistry("azathioprine", (url) => (url === pageUrl(o) ? new Response(pageBody(ids), { status: 200 }) : undefined))
    const { capture, record } = await search(o, r)
    const s = capture.requests.filter((q) => q.kind === "study")
    assert.deepEqual(s.map((q) => [q.nct_id, q.url, q.state, q.reason, q.attempts]), [
      [ids[0], studyUrl(ids[0]), "fetched", null, 1],
      [ids[1], studyUrl(ids[1]), "fetched", null, 1],
      [ids[2], studyUrl(ids[2]), "not_requested", "study_cap", 0],
    ])
    assert.equal(r.calls.length, 4)
    assert.deepEqual(record.outcome, { state: "incomplete", total_count: 3, ids_listed: 3, ids_fetched: 2 })
  })
  it("attempts never exceed calls_max when every request fails", async () => {
    const o = options({ studies_max: 3, deadline_ms: 120_000 })
    const r = fixtureRegistry("azathioprine", (url) => (url.includes("/studies/NCT") ? new Response("", { status: 500 }) : undefined))
    const { capture } = await search(o, r)
    assert.equal(capture.requests.filter((q) => q.kind === "study" && q.attempts === 3).length, 3)
  })
})

describe("(8) halts through 008c's readRunHalt", () => {
  let s: Store
  before(async () => void (s = await pgliteStore()))
  after(async () => s.close())

  it("a run cancelled after page 1 gets no further attempt; the rest are stopped: cancelled", async () => {
    const runId = await createRun(s.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
    const page = pageUrl(options())
    const r = fixtureRegistry(
      "azathioprine",
      async (url) => {
        if (url === page) assert.equal((await cancelRun(s.db, OWNER, runId)).result, "cancelled")
        return undefined
      },
      () => readRunHalt(s.db, runId)
    )
    const { capture, record } = await search(options(), r)
    assert.equal(r.calls.length, 2, "nothing after the cancel")
    const studies = capture.requests.filter((q) => q.kind === "study")
    assert.deepEqual(studies.map((q) => q.nct_id), IDS)
    for (const q of studies) assert.deepEqual([q.state, q.reason, q.attempts], ["not_requested", "stopped: cancelled", 0])
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["incomplete", 14])
  })
  for (const [word, setup] of [
    ["approval_required", async () => createRun(s.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep" })],
    [
      "deadline",
      async () => {
        const id = await createRun(s.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
        await s.pg.query(`UPDATE runs SET deadline_at = now() - interval '1 second' WHERE id = $1`, [id])
        return id
      },
    ],
  ] as const) {
    it(`a ${word === "deadline" ? "late" : "unapproved"} run makes no attempt: stopped, total_count null`, async () => {
      const runId = await setup()
      const r = fixtureRegistry("azathioprine", undefined, () => readRunHalt(s.db, runId))
      const { capture, record } = await search(options(), r)
      assert.equal(r.calls.length, 0)
      assert.ok(capture.requests.length > 0, "the unrequested requests are listed")
      for (const q of capture.requests) assert.deepEqual([q.state, q.reason, q.attempts], ["not_requested", `stopped: ${word}`, 0])
      assert.deepEqual([record.outcome.state, record.outcome.total_count], ["stopped", null])
      assert.equal(record.registry_at_start, null)
    })
  }
})

describe("(T1, F1) a halt seen after a failed attempt", () => {
  it("page 1 answers 500, then the run is cancelled before the retry: not_requested stopped: cancelled, attempts and status kept", async () => {
    const page = pageUrl(options())
    let pageCalls = 0
    const r = fixtureRegistry(
      "azathioprine",
      (url) => (url === page ? (pageCalls++, new Response("down", { status: 500 })) : undefined),
      async () => (pageCalls > 0 ? { state: "cancelled" } : null)
    )
    const { capture, record } = await search(options(), r)
    const p = pageReq(capture)
    assert.deepEqual([p.state, p.reason, p.attempts, p.http_status, p.bytes], ["not_requested", "stopped: cancelled", 1, 500, null])
    assert.equal(r.calls.length, 2, "no retry after the halt")
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["stopped", null])
  })
  it("a deadline halt during timeout retries: stopped: deadline, the attempt kept", async () => {
    const page = pageUrl(options())
    let pageCalls = 0
    const r = fixtureRegistry(
      "azathioprine",
      (url, init) => (url === page ? (pageCalls++, hang(init)) : undefined),
      async () => (pageCalls > 0 ? { state: "stopped", reason: "deadline" } : null)
    )
    const { capture, record } = await search(options({ attempt_timeout_ms: 20 }), r)
    const p = pageReq(capture)
    assert.deepEqual([p.state, p.reason, p.attempts, p.http_status], ["not_requested", "stopped: deadline", 1, null])
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["stopped", null])
  })
})

describe("(T8, F9) the per-search byte budget", () => {
  const ids = Array.from({ length: 20 }, (_, i) => `NCT9${String(i).padStart(7, "0")}`)
  const body = (id: string) => `{"protocolSection":{"identificationModule":{"nctId":"${id}"}},"pad":"${"x".repeat(1_000_000)}"}`
  it("searchTrials stops before a body that might not fit: the rest are not_requested bytes_cap", async () => {
    const o = options()
    const r = fixtureRegistry("azathioprine", (url) => {
      if (url === pageUrl(o)) return new Response(pageBody(ids), { status: 200 })
      const id = ids.find((x) => url === studyUrl(x))
      return id ? new Response(body(id), { status: 200 }) : undefined
    })
    const { capture, record } = await search(o, r)
    let received = 0
    let capped = 0
    for (const q of capture.requests) {
      if (q.state === "not_requested" && q.reason === "bytes_cap") {
        capped++
        assert.equal(q.attempts, 0)
        assert.ok(received + o.response_bytes_max > TRIAL_SEARCH_ARTIFACT_BYTES_MAX, `${q.nct_id}: no needless stop at ${received} bytes`)
        continue
      }
      assert.equal(capped, 0, `${q.url}: nothing requested after the first bytes_cap`)
      received += q.bytes?.length ?? 0
    }
    assert.ok(capped > 0, "the budget was reached")
    assert.ok(received <= TRIAL_SEARCH_ARTIFACT_BYTES_MAX, `${received} bytes ≤ the budget`)
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["incomplete", 20])
  })
  it("the build refuses a capture whose bodies total more than the budget", () => {
    const o = options()
    const studies = ids.slice(0, 9)
    const at = Date.parse("2026-12-10T17:00:00.000Z")
    const fetched = (kind: "version" | "page" | "study", url: string, nct_id: string | null, bytes: Uint8Array, i: number) => ({
      kind, url, nct_id, state: "fetched" as const, reason: null, attempts: 1, http_status: 200, retrieved_at: new Date(at + i * 1000).toISOString(), bytes,
    })
    const capture: TrialCapture = {
      options: o,
      requests: [
        fetched("version", `${API}/version`, null, fixtureBytes("version.azathioprine.json"), 0),
        fetched("page", pageUrl(o), null, utf8(pageBody(studies)), 1),
        ...studies.map((id, i) => fetched("study", studyUrl(id), id, utf8(body(id)), i + 2)),
      ],
    }
    assert.ok(capture.requests.reduce((n, q) => n + q.bytes!.length, 0) > TRIAL_SEARCH_ARTIFACT_BYTES_MAX)
    assert.throws(() => buildTrialSearch(capture, AZA.terms), (e: unknown) => e instanceof TrialRecordError && e.kind === "invalid")
  })
})

describe("(T9, T11) the version request, redirects", () => {
  for (const [name, stamp] of [
    ["a data_timestamp that is not a real day and time", "2026-02-30T25:61:61"],
    ["a data_timestamp with a zone", "2026-12-10T10:00:05Z"],
    ["a data_timestamp with a fraction", "2026-12-10T10:00:05.5"],
  ] as const) {
    it(`(T9, F11) ${name}: registry_at_start null, version inaccessible bad_response, the search still matches`, async () => {
      const v = JSON.stringify({ apiVersion: "2.0.5", dataTimestamp: stamp })
      const r = fixtureRegistry("azathioprine", (url) => (url === `${API}/version` ? new Response(v, { status: 200 }) : undefined))
      const { record } = await search(options(), r)
      assert.equal(record.registry_at_start, null)
      const q = (record.requests as Obj[]).find((x) => x.kind === "version")!
      assert.equal(q.state, "inaccessible")
      assert.ok(q.reason.startsWith("bad_response: "), q.reason)
      assert.deepEqual(q.artifact, { sha256: sha256(v), bytes: v.length })
      assert.deepEqual(record.outcome, { state: "matches", total_count: 14, ids_listed: 14, ids_fetched: 14 })
    })
  }
  it("(T11) a failed /version leaves registry_at_start null and the outcome matches", async () => {
    const r = fixtureRegistry("azathioprine", (url) => (url === `${API}/version` ? new Response("gone", { status: 404 }) : undefined))
    const { record } = await search(options(), r)
    assert.equal(record.registry_at_start, null)
    assert.equal((record.requests as Obj[]).find((x) => x.kind === "version")!.state, "inaccessible")
    assert.deepEqual(record.outcome, { state: "matches", total_count: 14, ids_listed: 14, ids_fetched: 14 })
  })
  it("(T9, F12) a 302 is inaccessible, not followed", async () => {
    const r = fixtureRegistry("azathioprine", (url) =>
      url === studyUrl(IDS[0]) ? new Response(null, { status: 302, headers: { location: studyUrl(IDS[1]) } }) : undefined
    )
    const { capture, record } = await search(options(), r)
    const q = studyReq(capture, IDS[0])
    assert.deepEqual([q.state, q.bytes], ["inaccessible", null])
    assert.equal(r.calls.filter((c) => c.url === studyUrl(IDS[1])).length, 1, "the redirect target is asked for once, as its own listed study")
    assert.deepEqual([record.outcome.state, record.outcome.ids_fetched], ["incomplete", 13])
  })
})

describe("(T13) searchTrials edge cases, saved", () => {
  let s: Store
  before(async () => void (s = await pgliteStore()))
  after(async () => s.close())
  const saveAndRead = async (capture: TrialCapture) => {
    const t = await seedTrialRun(s.db)
    const saved = await saveTrialSearch(s.db, OWNER, t.runId, { candidateId: t.azaId, capture, terms: AZA.terms })
    assert.ok(saved, "the capture saves")
    const read = (await getTrialSearches(s.db, OWNER, t.runId, t.azaId))!
    assert.equal(read.length, 1)
    return read[0].search as Obj
  }

  it("a page listing NCT123 and a duplicate id: the capture saves, dropped invalid_id and duplicate_id", async () => {
    const o = options()
    const listed = ["NCT123", IDS[0], IDS[0]]
    const r = fixtureRegistry("azathioprine", (url) => (url === pageUrl(o) ? new Response(pageBody(listed), { status: 200 }) : undefined))
    const { capture } = await search(o, r)
    assert.deepEqual(capture.requests.filter((q) => q.kind === "study").map((q) => q.nct_id), [IDS[0]], "one request per distinct valid id")
    const stored = await saveAndRead(capture)
    assert.deepEqual((stored.dropped as Obj[]).map((d) => [d.reason, d.nct_id]), [["duplicate_id", IDS[0]], ["invalid_id", null]])
    assert.deepEqual(stored.studies.map((x: Obj) => x.nct_id.value), [IDS[0]])
  })
  it("a 500 whose body is over 160 characters: a scrubbed reason, then saved", async () => {
    const long = `error ${"y".repeat(400)}`
    const r = fixtureRegistry("azathioprine", (url) => (url === studyUrl(IDS[0]) ? new Response(long, { status: 500 }) : undefined))
    const { capture } = await search(options(), r)
    const q = studyReq(capture, IDS[0])
    assert.deepEqual([q.state, q.http_status, q.attempts], ["inaccessible", 500, 3])
    assert.ok(q.reason!.startsWith("server: ") && q.reason!.length <= "server: ".length + 160, q.reason!)
    const stored = await saveAndRead(capture)
    assert.equal((stored.requests as Obj[]).find((x) => x.nct_id === IDS[0])!.reason, q.reason)
  })
  it("a hanging fetch with less time left than attempt_timeout_ms aborts at the deadline", async () => {
    const o = options({ attempt_timeout_ms: 10_000 })
    const page = pageUrl(o)
    const r = fixtureRegistry("azathioprine", (url, init, reg) => {
      // After the version, 300 ms of the deadline are left once the pace has passed.
      if (url === `${API}/version`) reg.clock.advance(o.deadline_ms - o.pace_ms - 300)
      return url === page ? hang(init, reg) : undefined
    })
    const began = performance.now()
    const { capture, record } = await search(o, r)
    assert.ok(performance.now() - began < 5000, "ended near the deadline, not after attempt_timeout_ms")
    const p = pageReq(capture)
    assert.deepEqual([p.state, p.reason], ["timeout", "deadline"])
    assert.ok(p.attempts >= 1)
    assert.deepEqual([record.outcome.state, record.outcome.total_count], ["timeout", null])
  })
})

describe("Gate B held-out data (D7)", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../services/stage1/gate_b/protocol_manifest.v3.json", import.meta.url), "utf8")) as Obj
  const dossier = (manifest.cases as Obj[]).filter((c) => c.track === "dossier")
  it("(T10) the saved run's disease is the development demonstration case, not calibration or held out", () => {
    const disease = CANDIDATE_FIXTURE.result.disease as Obj
    assert.equal(disease.name, AZA.capture.options.query.condition, "the fixtures search the saved run's disease")
    assert.equal(disease.name, TERI.capture.options.query.condition)
    assert.ok(dossier.some((c) => c.partition === "calibration") && dossier.some((c) => c.partition === "held_out"), "the manifest has both partitions")
    const cases = dossier.filter((c) => c.case_id === disease.mondo_id)
    assert.equal(cases.length, 1)
    assert.deepEqual([cases[0].partition, cases[0].demonstration], ["development", true])
  })
  it("the fixture's cutoff is Gate B's", () => {
    assert.equal(AZA.capture.options.cutoff, manifest.rules.cutoff)
    assert.equal(TERI.capture.options.cutoff, manifest.rules.cutoff)
  })
})
