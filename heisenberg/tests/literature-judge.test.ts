// 010b, the entailment judge (lib/literature-judge.ts): failure case 16 and invariants I5 (judge calls ≤ available
// records) and I6 (each proposal's verdicts re-parse from its reply and name only passages sent). The model call is
// a stub injected through the judge's deps; the global fetch throws and is counted. Written from the slice contract
// and the implementer's interface reply by an independent author.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

import { INPUT_BYTES_MAX, LLM_RATES } from "../lib/estimates"
import { buildLiteratureTrace } from "../lib/literature-records"
import { callJudge, judgeConfig, proposeEntailment } from "../lib/literature-judge"
import { LIT_JUDGE_REPLY_CHARS_MAX } from "../lib/pubmed"
import { ExternalCallError } from "../lib/retry"
import { createRun } from "../lib/runs"
import { cancelRun, readRunHalt } from "../lib/spend"
import { OWNER, blockNetwork, pgliteStore, type NetworkBlock, type Obj, type Store } from "./_dossier"
import { mockFetch, res } from "./_fetch"
import { input, judgeStub, loadFixture, recordOf, setSection, text, titleText, withXml, type Capture, type Fixture, type JudgeStub } from "./_literature-010b"

const A = loadFixture("a")
const C = loadFixture("c")
const build = (capture: Capture, f: Fixture) => buildLiteratureTrace(capture, input(f)) as unknown as Obj
const A_PLAIN = build(A.capture, A)
const C_PLAIN = build(C.capture, C)
const C_AVAILABLE = (C_PLAIN.records as Obj[]).filter((r) => r.state === "available").map((r) => r.pmid as string)
const ENV = { LITERATURE_JUDGE_MODEL: "openai:gpt-6.2-sol" }
const propose = async (capture: Capture, claim: string, stub: JudgeStub, config = judgeConfig(ENV)) =>
  (await proposeEntailment(capture, claim, config, stub.deps)) as unknown as { judge: Obj; proposals: Obj[] }

const refusedConfig = (kinds: string[]) => (e: unknown) => {
  assert.ok(e instanceof Error, String(e))
  const kind = (e as Obj).kind as string
  assert.ok(kinds.includes(kind), `kind ${kinds.join("|")}, got ${kind}: ${e.message}`)
  assert.ok(e.message.startsWith(`${kind}: `), e.message)
  return true
}

let net: NetworkBlock
before(() => void (net = blockNetwork()))
after(() => {
  assert.equal(net.calls(), 0, "the judge is reached only through its injected call")
  net.restore()
})

describe("(16) judgeConfig: refused before any call", () => {
  it("unset or blank: null", () => {
    assert.equal(judgeConfig({}), null)
    assert.equal(judgeConfig({ LITERATURE_JUDGE_MODEL: "" }), null)
  })
  it("openai:gpt-6.2-sol pins the model and effort medium, family gpt", () => {
    assert.deepEqual(judgeConfig(ENV), { provider: "openai", model: "gpt-6.2-sol", family: "gpt", effort: "medium" })
  })
  it("the judge model is priced at $2 in / $10 out per 1M tokens", () => {
    assert.deepEqual(LLM_RATES["openai:gpt-6.2-sol"], { inNanoUsdPerToken: 2_000, outNanoUsdPerToken: 10_000 })
  })
  const refusals: [string, string[]][] = [
    ["anthropic:claude-opus-5-5", ["provider_not_enabled"]],
    ["google:gemini-3-pro", ["provider_not_enabled"]],
    ["mistral:large", ["provider_not_enabled"]],
    ["openai:gpt-unpriced-9", ["unpriced_model"]],
    ["openai:gpt-5.6-terra", ["unpriced_model", "provider_not_enabled"]],
    ["gpt-6.2-sol", ["malformed"]],
    ["openai:", ["malformed"]],
    [":gpt-6.2-sol", ["malformed"]],
    ["openai:gpt-6.2-sol:extra", ["malformed", "unpriced_model"]],
  ]
  for (const [value, kinds] of refusals) {
    it(`${value}: ${kinds.join(" or ")}`, () => assert.throws(() => judgeConfig({ LITERATURE_JUDGE_MODEL: value }), refusedConfig(kinds)))
  }
})

describe("(16) proposeEntailment", () => {
  it("no judge configured: not_configured, no proposal, no call", async () => {
    const stub = judgeStub(A.capture, A_PLAIN)
    const out = await propose(A.capture, A.claim.text, stub, null)
    assert.deepEqual(out, { judge: { state: "not_configured", provider: null, model: null, family: null, effort: null, prompt_sha256: null }, proposals: [] })
    assert.equal(stub.requests.length, 0)
  })
  it("claim C: one call per available record (I5), each pinned to the configured model, each reply kept verbatim", async () => {
    const stub = judgeStub(C.capture, C_PLAIN, { verdict: (_p, i) => (i === 1 ? "entails" : "does_not_entail") })
    const out = await propose(C.capture, C.claim.text, stub)
    assert.deepEqual(stub.requests.map((r) => r.pmid).sort(), C_AVAILABLE)
    for (const r of stub.requests) assert.deepEqual(r.request.config, judgeConfig(ENV))
    const { judge } = out
    assert.deepEqual([judge.state, judge.provider, judge.model, judge.family, judge.effort], ["used", "openai", "gpt-6.2-sol", "gpt", "medium"])
    assert.match(judge.prompt_sha256, /^[0-9a-f]{64}$/)
    assert.deepEqual(out.proposals.map((p) => p.pmid).sort(), C_AVAILABLE)
    for (const p of out.proposals) {
      const indices = (recordOf(C_PLAIN, p.pmid).passages as Obj[]).map((x) => x.index)
      assert.deepEqual(p.passages, indices, `${p.pmid}: every passage sent`)
      assert.equal(p.failure, null)
      assert.deepEqual(p.tokens, { input: 1000, output: 100 })
      assert.equal(typeof p.retrieved_at, "string")
      assert.deepEqual(JSON.parse(p.reply).verdicts, p.verdicts, "the verdicts re-parse from the stored reply (I6)")
      assert.deepEqual(p.verdicts.map((v: Obj) => [v.passage_index, v.verdict]), indices.map((i) => [i, i === 1 ? "entails" : "does_not_entail"]))
    }
  })
  it("the judge sees the claim and the record's passages only: not the query, lineage, retraction state or other records", async () => {
    const stub = judgeStub(C.capture, C_PLAIN)
    await propose(C.capture, C.claim.text, stub)
    const query = (C.capture.options as Obj).query.pubmed as string
    for (const r of stub.requests) {
      const seen = `${r.system}\n${r.user}`
      assert.ok(seen.includes(C.claim.text), "the claim is sent")
      for (const hidden of [query, "Retracted Publication", "RetractionIn", "38077894", "is_retracted", "CC BY", "PMC9550494"]) {
        assert.ok(!seen.includes(hidden), `${r.pmid}: the judge never sees ${hidden}`)
      }
      for (const q of C.capture.requests) {
        if (q.kind !== "efetch" || q.ids[0] === r.pmid) continue
        assert.ok(!seen.includes(titleText(text(q.bytes!)).slice(0, 25)), `${r.pmid}: no other record (${q.ids[0]})`)
      }
    }
  })
  const failing: [string, (pmid: string, indices: number[]) => string | undefined, RegExp][] = [
    ["a reply that is not JSON", (p) => (p === "34721377" ? "I think it entails." : undefined), /^schema/],
    ["a reply failing the schema", (p, ix) => (p === "34721377" ? JSON.stringify({ verdicts: ix.map((i) => ({ passage_index: i, verdict: "maybe", reason: "r" })) }) : undefined), /^schema/],
    ["a verdict for a passage not sent", (p, ix) => (p === "34721377" ? JSON.stringify({ verdicts: [...ix, 99].map((i) => ({ passage_index: i, verdict: "entails", reason: "r" })) }) : undefined), /^passage_not_sent/],
    ["a sent passage with no verdict", (p, ix) => (p === "34721377" ? JSON.stringify({ verdicts: ix.slice(1).map((i) => ({ passage_index: i, verdict: "entails", reason: "r" })) }) : undefined), /./],
  ]
  for (const [name, reply, failure] of failing) {
    it(`${name}: that record has no proposals and a failure; the others are kept`, async () => {
      const stub = judgeStub(C.capture, C_PLAIN, { reply })
      const out = await propose(C.capture, C.claim.text, stub)
      const bad = out.proposals.find((p) => p.pmid === "34721377")!
      assert.equal(bad.verdicts, null)
      assert.match(bad.failure, failure)
      assert.equal(typeof bad.reply, "string", "the reply is kept verbatim")
      assert.ok(out.proposals.filter((p) => p.pmid !== "34721377").every((p) => p.failure === null && p.verdicts !== null))
      const t = buildLiteratureTrace(C.capture, input(C, { judge: out.judge, proposals: out.proposals })) as unknown as Obj
      assert.equal(t.proposals.find((p: Obj) => p.pmid === "34721377").failure, bad.failure, "the build keeps it")
    })
  }
  it(`a prompt over INPUT_BYTES_MAX (${INPUT_BYTES_MAX}): failure prompt_too_large, no call for that record`, async () => {
    // crafted from 28724365: 23 sections of 9,500 characters (each within passage_chars_max, 24 passages in all).
    const sections = Array.from({ length: 23 }, (_, i) => `<AbstractText Label="S${i}">${`word${i} `.repeat(1900).slice(0, 9500)}</AbstractText>`).join("")
    const capture = withXml(A.capture, "28724365", (x) => x.replace(/<Abstract>[\s\S]*?<\/Abstract>/, `<Abstract>${sections}</Abstract>`))
    const built = build(capture, A)
    assert.equal(recordOf(built, "28724365").state, "available")
    const stub = judgeStub(capture, built)
    const out = await propose(capture, A.claim.text, stub)
    assert.equal(stub.requests.length, 0)
    assert.deepEqual(out.proposals.map((p) => [p.pmid, p.verdicts, p.reply]), [["28724365", null, null]])
    assert.match(out.proposals[0].failure, /^prompt_too_large/)
  })
  it("a call failing with ExternalCallError: failure call_failed, the next record still asked", async () => {
    const stub = judgeStub(C.capture, C_PLAIN)
    const call = stub.deps.call
    let n = 0
    ;(stub.deps as Obj).call = async (req: Obj) => {
      if (n++ === 0) throw new ExternalCallError("openai", "server", "upstream 500")
      return call(req as never)
    }
    const out = await propose(C.capture, C.claim.text, stub)
    assert.equal(out.proposals.filter((p) => /^call_failed/.test(p.failure ?? "")).length, 1)
    assert.equal(out.proposals.filter((p) => p.failure === null).length, C_AVAILABLE.length - 1)
  })
  it("(Amendment: judge input) sup and sub spans are sent as <sup>…</sup> and <sub>…</sub>; other markup is not", async () => {
    // crafted from 28724365: RESULTS with a superscript, a subscript and an italic.
    const capture = withXml(A.capture, "28724365", (x) => setSection(x, "RESULTS", "p = 10<sup>-5</sup> in H<sub>2</sub>O; leflunomide did <i>not</i> reduce B cells."))
    const built = build(capture, A)
    const stub = judgeStub(capture, built)
    await propose(capture, A.claim.text, stub)
    assert.equal(stub.requests.length, 1)
    const sent = stub.requests[0].user
    assert.ok(sent.includes("p = 10<sup>-5</sup> in H<sub>2</sub>O"), "the superscript and subscript reach the judge")
    assert.ok(sent.includes("leflunomide did not reduce B cells."), "the italic is sent as plain text")
    assert.ok(!sent.includes("<i>"), "no other markup")
  })
  it(`a reply over LIT_JUDGE_REPLY_CHARS_MAX (${LIT_JUDGE_REPLY_CHARS_MAX}): failure reply_too_large, the reply not stored, the build still works`, async () => {
    // A valid reply (each reason short) padded with trailing whitespace past the cap: too long, not malformed.
    const long = (pmid: string, ix: number[]) =>
      pmid === "34721377" ? JSON.stringify({ verdicts: ix.map((i) => ({ passage_index: i, verdict: "entails", reason: "r" })) }).padEnd(LIT_JUDGE_REPLY_CHARS_MAX + 1, " ") : undefined
    const stub = judgeStub(C.capture, C_PLAIN, { reply: long })
    const out = await propose(C.capture, C.claim.text, stub)
    const bad = out.proposals.find((p) => p.pmid === "34721377")!
    assert.match(bad.failure, /^reply_too_large: \d+/)
    assert.deepEqual([bad.reply, bad.verdicts], [null, null])
    assert.ok(out.proposals.filter((p) => p.pmid !== "34721377").every((p) => p.failure === null))
    const t = buildLiteratureTrace(C.capture, input(C, { judge: out.judge, proposals: out.proposals })) as unknown as Obj
    assert.match(t.proposals.find((p: Obj) => p.pmid === "34721377").failure, /^reply_too_large/)
  })

  describe("(security 5) the judge's real request, through callJudge (no stubbed call)", () => {
    const saved: Record<string, string | undefined> = {}
    const env = { OPENAI_API_KEY: "test-key", OPENAI_MODEL: "gpt-5.6-terra", LLM_PROVIDER: "glm", GLM_API_KEY: "glm-test-key", GLM_BASE_URL: "http://127.0.0.1:9/glm" }
    before(() => {
      for (const [k, v] of Object.entries(env)) {
        saved[k] = process.env[k]
        process.env[k] = v
      }
    })
    after(() => {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    })
    it("pins the OpenAI endpoint, model gpt-6.2-sol, reasoning effort medium and a strict JSON schema; OPENAI_MODEL and LLM_PROVIDER are ignored", async () => {
      const indices = (recordOf(A_PLAIN, "28724365").passages as Obj[]).map((p) => p.index as number)
      const reply = JSON.stringify({ verdicts: indices.map((i) => ({ passage_index: i, verdict: "does_not_entail", reason: "stub" })) })
      const http = mockFetch({
        "api.openai.com": res(200, { id: "x", choices: [{ finish_reason: "stop", message: { content: reply } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }),
      })
      let out: { judge: Obj; proposals: Obj[] }
      try {
        out = (await proposeEntailment(A.capture, A.claim.text, judgeConfig({ LITERATURE_JUDGE_MODEL: "openai:gpt-6.2-sol" }), {
          call: callJudge,
          now: () => Date.now(),
          halt: async () => null,
        } as never)) as unknown as { judge: Obj; proposals: Obj[] }
      } finally {
        http.restore()
      }
      assert.equal(http.calls.length, 1, "one call for the one available record, and only to OpenAI")
      const call = http.calls[0]
      assert.match(call.url, /^https:\/\/api\.openai\.com\/.*chat\/completions/)
      const body = JSON.parse(String(call.init.body)) as Obj
      assert.equal(body.model, "gpt-6.2-sol")
      assert.equal(body.reasoning_effort, "medium")
      assert.equal(body.response_format?.type, "json_schema")
      assert.equal(body.response_format?.json_schema?.strict, true)
      assert.equal(out.proposals[0].failure, null)
      assert.equal(out.proposals[0].reply, reply)
    })
  })

  describe("inside a run, 008c's halt stops the next call", () => {
    let st: Store
    before(async () => void (st = await pgliteStore()))
    after(async () => st.close())
    it("a cancel after the first call: no further call, the rest failure stopped: cancelled", async () => {
      const runId = await createRun(st.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
      const stub = judgeStub(C.capture, C_PLAIN, {
        halt: async (calls) => {
          if (calls === 1) assert.equal((await cancelRun(st.db, OWNER, runId)).result, "cancelled")
          return readRunHalt(st.db, runId)
        },
      })
      const out = await propose(C.capture, C.claim.text, stub)
      assert.equal(stub.requests.length, 1)
      assert.ok(stub.halts() >= 1)
      const stopped = out.proposals.filter((p) => p.failure === "stopped: cancelled")
      assert.equal(stopped.length, C_AVAILABLE.length - 1)
      for (const p of stopped) assert.deepEqual([p.reply, p.verdicts], [null, null])
    })
  })
})
