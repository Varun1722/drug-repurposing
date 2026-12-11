// 010b, the live side (lib/pubmed.ts): pinned limits, the URL builder against the fixture's recorded URLs,
// identifierFromUrl and doiKey (failure case 9, URL side), traceLiterature replayed against a fake NCBI/PMC service
// keyed by the recorded URLs (claims A, B, C and the duplicate study), credentials (case 11), timeouts (case 5),
// oversized bodies (case 6), caps, halts and option refusals (case 10), and invariants I4 and I5. Every fetch goes
// through deps.fetch; the global fetch throws and is counted. Written from the slice contract by an independent author.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

import { EVIDENCE_ARTIFACT_BYTES_MAX } from "../lib/evidence-records"
import { buildLiteratureTrace, getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import {
  LIT_ATTEMPTS_MAX,
  LIT_DEADLINE_MS_MAX,
  LIT_DISCOVERY_RESULTS_MAX,
  LIT_JSON_BYTES_MAX,
  LIT_PASSAGES_PER_RECORD_MAX,
  LIT_PASSAGE_CHARS_MAX,
  LIT_RECORDS_MAX,
  LIT_SEARCH_IDS_MAX,
  LIT_TRACE_ARTIFACT_BYTES_MAX,
  LIT_TRACE_BYTES_MAX,
  LIT_XML_BYTES_MAX,
  doiKey,
  identifierFromUrl,
  pubmedUrls,
  traceLiterature,
} from "../lib/pubmed"
import { createRun } from "../lib/runs"
import { cancelRun, readRunHalt } from "../lib/spend"
import { OWNER, blockNetwork, canonical, pgliteStore, type NetworkBlock, type Obj, type Store } from "./_dossier"
import {
  EUTILS,
  IDCONV,
  PMC_METADATA,
  duplicateCapture,
  fixtureJson,
  input,
  loadFixture,
  recordOf,
  recordedDiscovery,
  requestRows,
  seedLitRun,
  service,
  text,
  why,
  type Capture,
  type Fixture,
  type Service,
  type TraceOptions,
} from "./_literature-010b"

const A = loadFixture("a")
const B = loadFixture("b")
const C = loadFixture("c")
const opts = (f: Fixture, over: Obj = {}): TraceOptions => ({ ...structuredClone(f.capture.options), ...over }) as unknown as TraceOptions
const build = (capture: Capture, f: Fixture = A) => buildLiteratureTrace(capture, input(f)) as unknown as Obj

const isInvalid = (e: unknown) => {
  assert.ok(e instanceof Error, String(e))
  assert.equal((e as Obj).kind, "invalid", e.message)
  assert.ok(e.message.startsWith("invalid: "), e.message)
  return true
}

/** I5 on a finished trace: one fetch per attempt, a halt read before each, attempts ≤ calls_max, within the deadline. */
function checkAttempts(capture: Capture, s: Service): void {
  const o = capture.options as Obj
  const attempts = capture.requests.reduce((n, q) => n + q.attempts, 0)
  assert.ok(attempts <= 45 * o.attempts_max, `${attempts} attempts ≤ calls_max`)
  assert.equal(attempts, s.calls.length, "one fetch per recorded attempt")
  assert.ok(s.halts() >= s.calls.length, "halt read before every attempt")
  if (s.calls.length > 0) assert.ok(s.calls.every((c) => c.at - s.calls[0].at <= o.deadline_ms), "no fetch begins after the deadline")
  for (const q of capture.requests) {
    assert.ok(q.attempts <= o.attempts_max, `${q.url}: ≤ attempts_max`)
    assert.equal(q.bytes !== null, q.state === "fetched", `${q.url}: bytes iff fetched`)
  }
}
const trace = async (o: TraceOptions, s: Service) => {
  const capture = (await traceLiterature(o, s.deps)) as Capture
  checkAttempts(capture, s)
  return capture
}

const idconvNotFound = (url: string) => {
  const ids = decodeURIComponent(new URL(url).searchParams.get("ids") ?? "").split(",")
  return new Response(JSON.stringify({ status: "ok", records: ids.map((id) => ({ "requested-id": id, pmid: Number(id), status: "error", errmsg: "Identifier not found in PMC" })) }), { status: 200 })
}

let net: NetworkBlock
before(() => void (net = blockNetwork()))
after(() => {
  assert.equal(net.calls(), 0, "traceLiterature never touches the global fetch")
  net.restore()
})

describe("pinned limits and URLs", () => {
  it("has the contract's caps", () => {
    assert.deepEqual(
      [LIT_SEARCH_IDS_MAX, LIT_DISCOVERY_RESULTS_MAX, LIT_RECORDS_MAX, LIT_PASSAGES_PER_RECORD_MAX, LIT_PASSAGE_CHARS_MAX, LIT_ATTEMPTS_MAX, LIT_DEADLINE_MS_MAX],
      [20, 10, 20, 24, 10_000, 3, 120_000]
    )
    assert.deepEqual([LIT_XML_BYTES_MAX, LIT_JSON_BYTES_MAX, LIT_TRACE_ARTIFACT_BYTES_MAX], [EVIDENCE_ARTIFACT_BYTES_MAX, 256 * 1024, 4 * 1024 * 1024])
    assert.equal(LIT_TRACE_BYTES_MAX, 432 * 1024)
  })
  it("pubmedUrls rebuilds every recorded URL exactly (parameter order included)", () => {
    for (const f of [A, B, C]) {
      const u = pubmedUrls(f.capture.options as never)
      for (const r of f.capture.requests) {
        const built =
          r.kind === "esearch"
            ? u.esearch
            : r.kind === "idconv"
              ? u.idconv(new URL(r.url).searchParams.get("idtype") as never, r.ids)
              : r.kind === "pmc_metadata"
                ? u.pmcMetadata(r.ids[0].split(".")[0], Number(r.ids[0].split(".")[1]) as never)
                : u.efetch(r.ids[0])
        assert.equal(built, r.url, `${r.kind} ${r.ids.join(",")}`)
      }
    }
    const dup = fixtureJson("capture.extra.json").dup[0]
    assert.equal(pubmedUrls(A.capture.options as never).idconv("pmcid" as never, ["PMC5518147"]), dup.url)
  })
  it("no built URL carries a credential; every NCBI URL carries tool", () => {
    const u = pubmedUrls(A.capture.options as never)
    for (const url of [u.esearch, u.idconv("pmid" as never, ["28724365"]), u.efetch("28724365")]) {
      assert.ok(!/[?&](email|api_key)=/.test(url), url)
      assert.ok(url.includes("tool=drug-repurposing-pipeline"), url)
    }
    assert.ok(u.pmcMetadata("PMC5518147", 1 as never).startsWith(`${PMC_METADATA}/`))
  })
})

describe("(9) identifiers from discovery URLs", () => {
  const ok: [string, string, string][] = [
    ["https://pubmed.ncbi.nlm.nih.gov/28724365/", "pmid", "28724365"],
    ["https://pubmed.ncbi.nlm.nih.gov/10728741/", "pmid", "10728741"],
    ["https://www.ncbi.nlm.nih.gov/pubmed/28724365", "pmid", "28724365"],
    ["https://pmc.ncbi.nlm.nih.gov/articles/PMC5518147/", "pmcid", "PMC5518147"],
    ["https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5518147", "pmcid", "PMC5518147"],
    ["https://europepmc.org/article/MED/28724365", "pmid", "28724365"],
    ["https://europepmc.org/article/PMC/PMC5518147", "pmcid", "PMC5518147"],
    ["https://doi.org/10.1136/ard.60.10.913", "doi", "10.1136/ard.60.10.913"],
    ["https://dx.doi.org/10.1136/ard.60.10.913", "doi", "10.1136/ard.60.10.913"],
    // capture B, rank 5: cut at "…44:9" by Exa itself; a well-formed DOI by the contract's pattern, kept verbatim.
    ["https://doi.org/10.1002/1529-0131(200109)44:9", "doi", "10.1002/1529-0131(200109)44:9"],
    // A fragment is not part of the path.
    ["https://pubmed.ncbi.nlm.nih.gov/28724365/#abstract", "pmid", "28724365"],
  ]
  for (const [url, kind, value] of ok) it(`${url} → ${kind} ${value}`, () => assert.deepEqual(identifierFromUrl(url), { kind, value }))
  it("every recorded Exa result URL of claim B gives an identifier", () => {
    for (const r of (B.capture.discovery as Obj).results as Obj[]) assert.ok(identifierFromUrl(r.url), r.url)
  })
  const none = [
    "http://pubmed.ncbi.nlm.nih.gov/28724365/",
    "https://pubmed.ncbi.nlm.nih.gov.evil.example/28724365",
    "https://pubmed.ncbi.nlm.nih.gov/0123/",
    "https://pubmed.ncbi.nlm.nih.gov/1234567890/",
    "https://pubmed.ncbi.nlm.nih.gov/28724365x/",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC0123/",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12345678901/",
    "https://doi.org/11.1136/ard.60.10.913",
    "https://doi.org/10.12/abc",
    "https://www.sciencedirect.com/science/article/pii/S0140673698094033",
    "https://onlinelibrary.wiley.com/doi/10.1002/art.1780381111",
    "ftp://doi.org/10.1136/ard.60.10.913",
    "not a url",
    // Amendment (security 2, 3): a DOI holding a control character or a comma is not an identifier.
    "https://doi.org/10.1234/a%00b",
    "https://doi.org/10.1234/a%1Fb",
    "https://doi.org/10.1234/a%7Fb",
    "https://doi.org/10.1234/a%0Ab",
    "https://doi.org/10.1234/a,10.1136/ard.60.10.913",
    "https://doi.org/10.1234/a%2C10.1136/ard.60.10.913",
  ]
  for (const url of none) it(`${url} → null (no identifier, nothing scraped)`, () => assert.equal(identifierFromUrl(url), null))
  it("doiKey: lower case, the one comparison form", () => {
    assert.equal(doiKey("10.1111/1756-185X.12677"), "10.1111/1756-185x.12677")
    assert.equal(doiKey("10.1111/1756-185X.12677"), doiKey("10.1111/1756-185x.12677"))
    assert.notEqual(doiKey("10.1111/1756-185x.12677"), doiKey("10.1111/1756-185x.12678"))
  })
})

describe("(8) traceLiterature replayed against the recorded service", () => {
  it("claim A: the recorded requests, no discovery, the same record as the fixture", async () => {
    const s = service({ discover: null })
    const capture = await trace(opts(A), s)
    assert.deepEqual(requestRows(capture), requestRows(A.capture))
    assert.equal((capture.discovery as Obj).state, "not_needed")
    const replay = build(capture)
    const recorded = build(A.capture)
    assert.equal(canonical(replay.records), canonical(recorded.records))
    assert.equal(canonical(replay.search), canonical(recorded.search))
    assert.ok(s.calls.every((c) => c.redirect === "error"), "redirects refused, as in 010a")
  })
  it("claim B: one discovery call on the gap, the recorded idconv and 404, no efetch", async () => {
    const s = service({ discover: recordedDiscovery })
    const capture = await trace(opts(B), s)
    assert.deepEqual(s.discovers, [(B.capture.options as Obj).query.discovery])
    assert.deepEqual(requestRows(capture), requestRows(B.capture))
    const d = capture.discovery as Obj
    const rd = B.capture.discovery as Obj
    assert.deepEqual([d.state, d.query, d.response_sha256, d.results], ["used", rd.query, rd.response_sha256, rd.results])
    assert.equal(capture.requests.filter((r) => r.kind === "efetch").length, 0)
    const pmc404 = capture.requests.find((r) => r.url.endsWith("/PMC1753377.1.json"))!
    assert.deepEqual([pmc404.state, pmc404.http_status, pmc404.bytes], ["inaccessible", 404, null])
  })
  it("claim C: the recorded 16 requests", async () => {
    const s = service({ discover: null })
    const capture = await trace(opts(C), s)
    assert.deepEqual(requestRows(capture), requestRows(C.capture))
    assert.equal(canonical(build(capture, C).records), canonical(build(C.capture, C).records))
  })
  it("(2) the duplicate-study list: two discovery links resolve to one record, through the recorded idconv calls", async () => {
    const dup = duplicateCapture()
    const zero = dup.requests[0].bytes!
    const s = service({
      over: (url) => (url.includes("/esearch.fcgi") ? new Response(new Uint8Array(zero), { status: 200 }) : undefined),
      discover: async () => {
        const d = dup.discovery as Obj
        return { retrieved_at: d.retrieved_at, response_sha256: d.response_sha256, results: d.results }
      },
    })
    const capture = await trace(opts(A, { query: (dup.options as Obj).query }), s)
    assert.equal(s.discovers.length, 1)
    assert.equal(capture.requests.filter((r) => r.kind === "efetch").length, 1, "one efetch for one PMID")
    const t = build(capture)
    assert.deepEqual((t.records as Obj[]).map((r) => r.pmid), ["28724365"])
    assert.deepEqual([...recordOf(t, "28724365").discovery_ranks].sort(), [1, 2])
    assert.equal((t.studies as Obj[]).length, 1)
  })
})

describe("(11) credentials go to eutils only and are never stored", () => {
  const KEY = "KEY-SENTINEL-0123456789abcdef"
  const EMAIL = "sentinel.contact@example.invalid"
  for (const [name, f, discover] of [
    ["claim A", A, null],
    ["claim B (idconv echoes its query string)", B, recordedDiscovery],
  ] as const) {
    it(`${name}: api_key and email sent to eutils requests only; no stored URL or body holds them`, async () => {
      const s = service({ credentials: { ncbiApiKey: KEY, ncbiEmail: EMAIL }, discover })
      const capture = await trace(opts(f, { pace_ms: 110 }), s)
      assert.ok(s.calls.length > 0)
      for (const c of s.calls) {
        const sent = new URL(c.url).searchParams
        if (c.url.startsWith(EUTILS)) assert.deepEqual([sent.get("api_key"), sent.get("email")], [KEY, EMAIL], c.url)
        else assert.ok(!c.url.includes(KEY) && !c.url.includes(encodeURIComponent(EMAIL)) && !c.url.includes(EMAIL), `not sent to ${c.url}`)
      }
      assert.ok(s.calls.some((c) => c.url.startsWith(IDCONV)), "idconv was asked")
      for (const r of capture.requests) {
        assert.ok(!r.url.includes(KEY) && !r.url.includes("email") && !r.url.includes("api_key"), r.url)
        if (r.bytes) assert.ok(!text(r.bytes).includes(KEY) && !text(r.bytes).includes(EMAIL), `${r.url} body`)
      }
      const t = JSON.stringify(build(capture, f))
      assert.ok(!t.includes(KEY) && !t.includes(EMAIL), "the trace holds neither")
    })
  }
  it("(security 4) an eutils 400 echoing its query: neither credential, raw or percent-encoded, is stored", async () => {
    const key = "k+y/SENTINEL=9"
    const email = "first.last+ncbi@example.org"
    const forms = [key, email, encodeURIComponent(key), encodeURIComponent(email), new URLSearchParams({ k: key }).toString().slice(2), new URLSearchParams({ e: email }).toString().slice(2)]
    const s = service({
      credentials: { ncbiApiKey: key, ncbiEmail: email },
      over: (url) => (url.includes("/esearch.fcgi") ? new Response(`Bad request: ${new URL(url).search}`, { status: 400 }) : undefined),
      discover: null,
    })
    const capture = await trace(opts(A, { pace_ms: 110 }), s)
    assert.ok(new URL(s.calls[0].url).searchParams.get("email") === email, "the email was sent to eutils")
    const e = capture.requests.find((r) => r.kind === "esearch")!
    assert.equal(e.state, "inaccessible")
    const stored = JSON.stringify({ ...capture, requests: capture.requests.map((r) => ({ ...r, bytes: r.bytes ? text(r.bytes) : null })) })
    const t = JSON.stringify(build(capture))
    for (const f of forms) {
      assert.ok(!stored.includes(f), `capture holds ${f}`)
      assert.ok(!t.includes(f), `trace holds ${f}`)
    }
  })
  it("no Exa title or text reaches the capture or the trace, even when discover returns them", async () => {
    const s = service({
      discover: async () => {
        const d = await recordedDiscovery()
        return { ...d, results: d.results.map((r: Obj) => ({ ...r, title: "EXA-TITLE-SENTINEL", text: "EXA-TEXT-SENTINEL", highlights: ["EXA-HL"] })) }
      },
    })
    const capture = await trace(opts(B), s)
    const seen = JSON.stringify({ ...capture, requests: capture.requests.map((r) => ({ ...r, bytes: r.bytes ? text(r.bytes) : null })) })
    const t = JSON.stringify(build(capture, B))
    for (const sentinel of ["EXA-TITLE-SENTINEL", "EXA-TEXT-SENTINEL", "EXA-HL"]) {
      assert.ok(!seen.includes(sentinel), `capture: ${sentinel}`)
      assert.ok(!t.includes(sentinel), `trace: ${sentinel}`)
    }
  })
})

describe("(5, I4) a search that does not complete is not a gap", () => {
  it("an esearch timeout: search timeout with count null, no discovery call, the reason kept", async () => {
    const s = service({
      over: (url) => {
        if (url.includes("/esearch.fcgi")) throw new DOMException("the attempt timed out", "TimeoutError")
        return undefined
      },
      discover: recordedDiscovery,
    })
    const capture = await trace(opts(B), s)
    assert.equal(s.discovers.length, 0, "no discovery call")
    assert.equal((capture.discovery as Obj).state, "not_run")
    assert.equal(capture.requests.find((r) => r.kind === "esearch")!.state, "timeout")
    const t = build(capture, B)
    assert.deepEqual([t.search.state, t.search.count], ["timeout", null])
    assert.equal(t.discovery.state, "not_run")
    assert.notEqual(t.resolution.state, "linked")
    assert.equal(t.resolution.reason, "search_not_completed", "Amendment 3: a timeout never reads as no_record_found")
  })
  it("an esearch 500 after retries: inaccessible, attempts_max attempts, no discovery", async () => {
    const s = service({ over: (url) => (url.includes("/esearch.fcgi") ? new Response("busy", { status: 500 }) : undefined), discover: recordedDiscovery })
    const capture = await trace(opts(B), s)
    const e = capture.requests.find((r) => r.kind === "esearch")!
    assert.deepEqual([e.state, e.attempts, e.http_status], ["inaccessible", 3, 500])
    assert.equal(s.discovers.length, 0)
    assert.deepEqual([build(capture, B).search.state, build(capture, B).search.count], ["inaccessible", null])
  })
})

describe("(6) an oversized efetch body", () => {
  const big = 2 * 1024 * 1024
  for (const withLength of [true, false]) {
    it(`${withLength ? "with" : "without"} content-length: fetch_failed oversized, nothing stored, the read stopped at the cap`, async () => {
      let sent = 0
      const chunk = new Uint8Array(64 * 1024).fill(0x20)
      const s = service({
        over: (url) => {
          if (!url.includes("/efetch.fcgi")) return undefined
          const body = new ReadableStream<Uint8Array>(
            {
              pull(c) {
                if (sent >= big) return c.close()
                sent += chunk.length
                c.enqueue(chunk)
              },
            },
            { highWaterMark: 0 }
          )
          return new Response(body, { status: 200, headers: withLength ? { "content-length": String(big) } : {} })
        },
        discover: null,
      })
      const capture = await trace(opts(A), s)
      const e = capture.requests.find((r) => r.kind === "efetch")!
      assert.deepEqual([e.state, e.bytes], ["oversized", null])
      assert.ok(sent <= 1024 * 1024 + 2 * chunk.length, `read stopped at the cap (${sent} bytes pulled)`)
      const r = recordOf(build(capture), "28724365")
      assert.equal(r.state, "unavailable")
      assert.match(why(r), /fetch_failed/)
      assert.match(why(r), /oversized/)
      assert.equal(r.artifact, null)
      assert.deepEqual(r.passages, [])
    })
  }
})

describe("(10, I5) caps, halts and option refusals", () => {
  it("count over search_ids_max: search incomplete with the count kept", async () => {
    const ids = Array.from({ length: 20 }, (_, i) => String(30_000_001 + i))
    const s = service({
      over: (url) => {
        if (url.includes("/esearch.fcgi")) return new Response(JSON.stringify({ esearchresult: { count: "25", retmax: "20", retstart: "0", idlist: ids } }), { status: 200 })
        if (url.startsWith(IDCONV)) return idconvNotFound(url)
        return undefined
      },
      discover: null,
    })
    const t = build(await trace(opts(A), s))
    assert.deepEqual([t.search.state, t.search.count, t.search.ids_listed], ["incomplete", 25, 20])
  })
  it("more PMIDs than records_max: the rest not_requested record_cap, at most records_max fetched", async () => {
    const s = service({ discover: null })
    const capture = await trace(opts(C, { records_max: 2 }), s)
    assert.ok(capture.requests.filter((r) => r.kind === "efetch" && r.state === "fetched").length <= 2)
    const t = build(capture, C)
    const capped = (t.records as Obj[]).filter((r) => /record_cap/.test(why(r)))
    assert.ok(capped.length >= 7 - 2, `${capped.length} records record_cap`)
    for (const r of capped) assert.deepEqual([r.state, r.artifact, r.passages], ["unavailable", null, []])
  })
  it("the byte budget: remaining requests not_requested bytes_cap, stored bytes within the budget", async () => {
    // Per-response caps lowered too, so a budget that admits a few recorded responses is reachable.
    const budget = 100_000
    const s = service({ discover: null })
    const capture = await trace(opts(C, { trace_artifact_bytes_max: budget, json_bytes_max: 8_000, xml_bytes_max: 40_000 }), s)
    const stored = capture.requests.reduce((n, r) => n + (r.bytes?.length ?? 0), 0)
    assert.ok(stored <= budget, `${stored} ≤ ${budget}`)
    assert.ok(capture.requests.some((r) => r.state === "not_requested" && /bytes_cap/.test(r.reason ?? "")), "a bytes_cap request")
    assert.ok((build(capture, C).records as Obj[]).some((r) => /bytes_cap/.test(why(r))), "a record not_requested bytes_cap")
  })
  it("a deadline reached mid-trace: the rest not_requested deadline, no fetch after it", async () => {
    let first = true
    const s = service({
      over: (url, _i, svc) => {
        if (url.startsWith(IDCONV) && first) {
          first = false
          svc.clock.advance(61_000)
        }
        return undefined
      },
      discover: null,
    })
    const capture = await trace(opts(C), s)
    assert.ok(capture.requests.some((r) => r.state === "not_requested" && r.reason === "deadline"))
    assert.equal(s.calls.length, 2, "esearch and idconv only")
  })
  it("(security 6) an attempt is clamped to the deadline: a hanging request near it ends at the deadline, not attempt_timeout_ms later", async () => {
    const s = service({
      over: (url, init, svc) => {
        if (url.includes("/esearch.fcgi")) {
          // The search takes 59 s; with the 400 ms pace the next request starts with about 600 ms of the 60 s left.
          svc.clock.advance(59_000)
          return undefined
        }
        // A request that never answers: it rejects only when its signal aborts. The library's attempt timer is real
        // (AbortSignal.timeout), so this measures real time; the interval only keeps the event loop alive meanwhile.
        const { promise, reject } = Promise.withResolvers<Response>()
        const keep = setInterval(() => {}, 1000)
        const began = performance.now()
        const stop = () => {
          clearInterval(keep)
          svc.clock.advance(Math.ceil(performance.now() - began))
          reject(init?.signal?.reason ?? new DOMException("aborted", "AbortError"))
        }
        if (init?.signal?.aborted) stop()
        else init?.signal?.addEventListener("abort", stop)
        return promise
      },
      discover: null,
    })
    const t0 = performance.now()
    const capture = await trace(opts(A), s)
    const took = performance.now() - t0
    assert.ok(took < 3_000, `ended near the deadline (${Math.round(took)} ms real), not after attempt_timeout_ms (10 s)`)
    const idconv = capture.requests.find((r) => r.kind === "idconv")!
    assert.ok(["timeout", "not_requested"].includes(idconv.state), idconv.state)
  })
  it("every request failing: attempts never exceed attempts_max per request or calls_max in all", async () => {
    const s = service({ over: (url) => (url.startsWith(IDCONV) ? new Response("down", { status: 503 }) : undefined), discover: null })
    const capture = await trace(opts(C), s)
    const t = build(capture, C)
    assert.equal(t.calls_max, 135)
    assert.ok(capture.requests.reduce((n, r) => n + r.attempts, 0) <= t.calls_max)
    assert.equal(capture.requests.find((r) => r.kind === "idconv")!.attempts, 3)
  })

  describe("halts through 008c's readRunHalt", () => {
    let st: Store
    before(async () => void (st = await pgliteStore()))
    after(async () => st.close())
    it("a run cancelled after the search gets no further attempt; the rest are stopped: cancelled", async () => {
      const runId = await createRun(st.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
      const s = service({
        over: async (url) => {
          if (url.includes("/esearch.fcgi")) assert.equal((await cancelRun(st.db, OWNER, runId)).result, "cancelled")
          return undefined
        },
        halt: () => readRunHalt(st.db, runId),
        discover: null,
      })
      const capture = await trace(opts(C), s)
      assert.equal(s.calls.length, 1, "nothing after the cancel")
      const rest = capture.requests.filter((r) => r.kind !== "esearch")
      assert.ok(rest.length > 0, "the unrequested requests are listed")
      for (const r of rest) assert.deepEqual([r.state, r.reason, r.attempts], ["not_requested", "stopped: cancelled", 0])
      assert.notEqual(build(capture, C).resolution.state, "linked")
    })
    for (const word of ["approval_required", "deadline"] as const) {
      it(`a ${word === "deadline" ? "late" : "unapproved"} run makes no attempt: search stopped, count null`, async () => {
        const runId = await createRun(st.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: word === "deadline" })
        if (word === "deadline") await st.pg.query(`UPDATE runs SET deadline_at = now() - interval '1 second' WHERE id = $1`, [runId])
        const s = service({ halt: () => readRunHalt(st.db, runId), discover: recordedDiscovery })
        const capture = await trace(opts(B), s)
        assert.equal(s.calls.length, 0)
        assert.equal(s.discovers.length, 0)
        assert.ok(capture.requests.length > 0)
        for (const r of capture.requests) assert.deepEqual([r.state, r.reason, r.attempts], ["not_requested", `stopped: ${word}`, 0])
        const t = build(capture, B)
        assert.deepEqual([t.search.state, t.search.count], ["stopped", null])
      })
    }
    it("(security 6) a cancel during the last request before discovery: discover is never called", async () => {
      const runId = await createRun(st.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
      const s = service({
        over: async (url) => {
          if (url.endsWith("/PMC6890621.2.json")) assert.equal((await cancelRun(st.db, OWNER, runId)).result, "cancelled")
          return undefined
        },
        halt: () => readRunHalt(st.db, runId),
        discover: recordedDiscovery,
      })
      const capture = await trace(opts(B), s)
      assert.ok(s.calls.some((c) => c.url.endsWith("/PMC6890621.2.json")), "the metadata request ran")
      assert.equal(s.discovers.length, 0, "no (paid) discovery after the cancel")
      const d = capture.discovery as Obj
      assert.deepEqual([d.state, d.reason], ["not_run", "stopped: cancelled"])
    })

    const saveB = async (capture: Capture) => {
      const run = await seedLitRun(st.db)
      const i = input(B) as unknown as Obj
      const saved = await saveLiteratureTrace(st.db, OWNER, run.runId, { candidateId: run.teriId, capture, claim: i.claim, judge: i.judge, proposals: [], confirmations: [] } as never)
      assert.ok(saved, "the capture saves")
      const read = (await getLiteratureTraces(st.db, OWNER, run.runId, run.teriId))! as unknown as Obj[]
      assert.equal(read.length, 1)
      return read[0].trace as Obj
    }
    for (const [name, url] of [
      ["a NUL in a discovered DOI (security 2)", "https://doi.org/10.1234/a%00b"],
      ["a comma in a discovered DOI (security 3)", "https://doi.org/10.1234/a,10.1136/ard.60.10.913"],
    ] as const) {
      it(`${name}: no identifier, dropped no_identifier; the other DOIs still resolve (PMC1753377 looked up); the trace saves`, async () => {
        const s = service({
          discover: async () => {
            const d = await recordedDiscovery()
            // Rank 3 was the PubMed URL 10728741; the nine doi.org URLs (and so the recorded DOI idconv call) are unchanged.
            return { ...d, results: d.results.map((r: Obj) => (r.rank === 3 ? { rank: 3, url } : r)) }
          },
        })
        const capture = await trace(opts(B), s)
        assert.ok(s.calls.some((c) => c.url.endsWith("/PMC1753377.1.json")), "PMC1753377's metadata still requested")
        const doiCall = s.calls.find((c) => c.url.includes("idtype=doi"))
        assert.ok(doiCall && !doiCall.url.includes("10.1234"), "the bad DOI never reaches idconv")
        const t = await saveB(capture)
        const r3 = (t.discovery.results as Obj[]).find((r) => r.rank === 3)!
        assert.deepEqual([r3.identifier, r3.reason], [null, "no_identifier"])
        assert.ok((t.dropped as Obj[]).some((x) => x.url === url && x.reason === "no_identifier"), JSON.stringify(t.dropped))
        assert.equal(recordOf(t, "11557646").detail, "pmc_metadata 404")
      })
    }
    it("(security 9) discover answering after the deadline: discovery failed, reason deadline, results unused; the capture saves", async () => {
      const s = service({
        discover: async (_q, _signal, svc) => {
          svc.clock.advance(61_000)
          return recordedDiscovery()
        },
      })
      const capture = await trace(opts(B), s)
      assert.equal(s.discovers.length, 1)
      assert.ok(s.signals[0] instanceof AbortSignal, "discover(query, signal) receives an AbortSignal")
      const d = capture.discovery as Obj
      assert.deepEqual([d.state, d.reason], ["failed", "deadline"])
      assert.ok(!s.calls.some((c) => c.url.includes("idtype=doi") || c.url.includes("10728741")), "no identifier from the late answer is looked up")
      const t = await saveB(capture)
      assert.equal(t.discovery.state, "failed")
      assert.ok(!(t.records as Obj[]).some((r) => (r.found_by as string[]).includes("discovery")), "no record from the late results")
    })
  })

  const refusals: [string, Obj][] = [
    ["search_ids_max 21", { search_ids_max: 21 }],
    ["discovery_results_max 11", { discovery_results_max: 11 }],
    ["records_max 21", { records_max: 21 }],
    ["passages_per_record_max 25", { passages_per_record_max: 25 }],
    ["passage_chars_max 10,001", { passage_chars_max: 10_001 }],
    ["attempts_max 4", { attempts_max: 4 }],
    ["attempts_max 0", { attempts_max: 0 }],
    ["deadline_ms 120,001", { deadline_ms: 120_001 }],
    ["xml_bytes_max over 1 MiB", { xml_bytes_max: 1024 * 1024 + 1 }],
    ["json_bytes_max over 256 KiB", { json_bytes_max: 256 * 1024 + 1 }],
    ["trace_artifact_bytes_max over 4 MiB", { trace_artifact_bytes_max: 4 * 1024 * 1024 + 1 }],
    ["pace_ms 399 without an API key", { pace_ms: 399 }],
    ["45 × pace_ms over deadline_ms", { pace_ms: 1400, deadline_ms: 60_000 }],
    ["cutoff 2026-02-30", { cutoff: "2026-02-30" }],
    ["cutoff 2026-12", { cutoff: "2026-12" }],
    ["sort relevance", { sort: "relevance" }],
    ["an empty query", { query: { pubmed: "", discovery: null } }],
    ["an unknown option", { page_size: 10 }],
  ]
  for (const [name, over] of refusals) {
    it(`${name}: refused invalid with 0 requests`, async () => {
      const s = service({ discover: recordedDiscovery })
      await assert.rejects(traceLiterature(opts(A, over), s.deps), isInvalid)
      assert.deepEqual([s.calls.length, s.discovers.length], [0, 0])
    })
  }
  it("pace_ms 110 with an API key is accepted; 109 refused", async () => {
    const ok = service({ credentials: { ncbiApiKey: "k", ncbiEmail: null }, discover: null })
    await trace(opts(A, { pace_ms: 110 }), ok)
    assert.ok(ok.calls.length > 0)
    const no = service({ credentials: { ncbiApiKey: "k", ncbiEmail: null }, discover: null })
    await assert.rejects(traceLiterature(opts(A, { pace_ms: 109 }), no.deps), isInvalid)
    assert.equal(no.calls.length, 0)
  })
  it("requests are paced: consecutive fetches at least pace_ms apart on the fake clock", async () => {
    const s = service({ discover: null })
    await trace(opts(C), s)
    for (let i = 1; i < s.calls.length; i++) assert.ok(s.calls[i].at - s.calls[i - 1].at >= 400, `call ${i}`)
  })
})
