// Records the 010b judge fixture: the literature judge's replies for claims A and C over their recorded captures
// (tests/fixtures/pubmed-010b/), written to judge.json in the replies-file format scripts/demo-010b.ts reads
// (proposals only: the user adds confirmations later). A live, paid call: the user approved exactly 6 calls (claim A's
// 1 available record, claim C's 5). It refuses to start unless the plan is exactly 6 calls and refuses a 7th request
// to OpenAI. Outside any run, so no spend gate applies; the judge's pinned model and effort do. Every request except
// api.openai.com throws: the captures are built from the recorded bytes, offline. Credential values are never printed.
//
//   cd heisenberg && node --import tsx scripts/judge-010b.ts path/to/.env

import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { llmCostMicrousd } from "../lib/estimates"
import { callJudge, judgeConfig, proposeEntailment, type JudgeCallReply, type JudgeCallRequest } from "../lib/literature-judge"
import { availableRecords, type LiteratureClaim } from "../lib/literature-records"
import type { LiteratureCapture, LiteratureOptions, LiteratureRequest } from "../lib/pubmed"

type Obj = Record<string, any>
const FIXTURE = fileURLToPath(new URL("../tests/fixtures/pubmed-010b/", import.meta.url))
const OUT = join(FIXTURE, "judge.json")
const JUDGE_MODEL = "openai:gpt-6.2-sol"
const OPENAI_HOST = "api.openai.com"
/** The user's approval: claim A 1 call, claim C 5. */
const CALLS_APPROVED = 6
const PLANNED: Record<"a" | "c", number> = { a: 1, c: 5 }

/** KEY=value lines (scripts/record-010b.ts's loader); values are never printed. */
function loadEnv(path: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (match === null) continue
    const value = (match[2] ?? "").replace(/^["']|["']$/g, "")
    if (value !== "") env[match[1] ?? ""] = value
  }
  return env
}

/** A recorded capture rebuilt from the fixture: the recorded options, requests (with their bytes) and discovery. */
function recordedCapture(key: "a" | "c"): { capture: LiteratureCapture; claim: LiteratureClaim } {
  const f = JSON.parse(readFileSync(join(FIXTURE, `capture.${key}.json`), "utf8")) as Obj
  const { discovery_request: _sent, ...options } = f.options as Obj
  const { attempts: _attempts, ...discovery } = f.discovery as Obj
  const requests = (f.requests as Obj[]).map(({ bytes: _size, sha256: _sha, file, ...r }): LiteratureRequest => {
    const bytes = file === null ? null : new Uint8Array(readFileSync(join(FIXTURE, file as string)))
    return { ...(r as Omit<LiteratureRequest, "bytes">), bytes }
  })
  return { capture: { options: options as LiteratureOptions, requests, discovery: discovery as LiteratureCapture["discovery"] }, claim: f.claim as LiteratureClaim }
}

let openaiRequests = 0
const realFetch = globalThis.fetch
globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (url.hostname !== OPENAI_HOST) throw new Error(`judge-010b: no request to ${url.hostname} (offline but for OpenAI)`)
  // Retries count: past the approval, no request leaves.
  if (++openaiRequests > CALLS_APPROVED) throw new Error(`judge-010b: OpenAI request ${openaiRequests} refused, ${CALLS_APPROVED} approved`)
  return realFetch(input, init)
}) as typeof fetch

async function main(): Promise<void> {
  const envPath = process.argv[2]
  if (envPath === undefined) throw new Error("usage: node --import tsx scripts/judge-010b.ts path/to/.env")
  const env = loadEnv(envPath)
  if (env.OPENAI_API_KEY === undefined) throw new Error(`OPENAI_API_KEY is not set in ${envPath}`)
  // This process only: the judge reads OPENAI_API_KEY; LLM_PROVIDER and OPENAI_MODEL are not read by its path.
  process.env.OPENAI_API_KEY = env.OPENAI_API_KEY
  process.env.LITERATURE_JUDGE_MODEL = JUDGE_MODEL
  const config = judgeConfig({ LITERATURE_JUDGE_MODEL: process.env.LITERATURE_JUDGE_MODEL })
  if (config === null) throw new Error("judgeConfig returned null")

  const claims = { a: recordedCapture("a"), c: recordedCapture("c") }
  const planned = { a: availableRecords(claims.a.capture).length, c: availableRecords(claims.c.capture).length }
  if (planned.a !== PLANNED.a || planned.c !== PLANNED.c || planned.a + planned.c !== CALLS_APPROVED) {
    throw new Error(`planned calls A ${planned.a} + C ${planned.c}, approved exactly A ${PLANNED.a} + C ${PLANNED.c}: not started`)
  }
  console.log(`judge ${config.provider}:${config.model} (effort ${config.effort}); planned calls: A ${planned.a} + C ${planned.c} = ${CALLS_APPROVED}`)

  let calls = 0
  let totalCost = 0
  const out: Obj = { recorded_by: "heisenberg/scripts/judge-010b.ts", judge_model: JUDGE_MODEL, model: config.model, effort: config.effort, claims: {} }
  for (const key of ["a", "c"] as const) {
    const replies: Obj = {}
    const call = async (request: JudgeCallRequest): Promise<JudgeCallReply> => {
      if (++calls > CALLS_APPROVED) throw new Error(`judge-010b: call ${calls} refused, ${CALLS_APPROVED} approved`)
      const answer = await callJudge(request)
      const retrieved_at = new Date().toISOString()
      // The raw reply, so the demo replays exactly what the judge said (a reply the trace cannot store included).
      replies[request.pmid] = { reply: answer.reply, tokens: answer.tokens, retrieved_at }
      const cost = answer.tokens === null ? null : llmCostMicrousd("openai", config.model, answer.tokens.input, answer.tokens.output)
      totalCost += cost ?? 0
      const used = answer.tokens === null ? "tokens not reported" : `${answer.tokens.input} in, ${answer.tokens.output} out, $${((cost ?? 0) / 1e6).toFixed(6)}`
      console.log(`  claim ${key.toUpperCase()} PMID ${request.pmid}: ${used}`)
      return answer
    }
    const result = await proposeEntailment(claims[key].capture, claims[key].claim.text, config, { call, now: () => Date.now(), halt: async () => null })
    out.prompt_sha256 = result.judge.prompt_sha256
    const failures = result.proposals.filter((p) => p.failure !== null).map((p) => ({ pmid: p.pmid, failure: p.failure }))
    for (const f of failures) console.log(`  claim ${key.toUpperCase()} PMID ${f.pmid}: no verdicts (${f.failure})`)
    out.claims[key] = { replies, failures }
  }
  writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`)
  console.log(`calls ${calls}, OpenAI requests ${openaiRequests}; measured cost $${(totalCost / 1e6).toFixed(6)}; wrote ${OUT}`)
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  process.stderr.write(`judge-010b FAILED: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
