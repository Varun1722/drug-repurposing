// The literature judge (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010b, D8):
// one model call per available record of a trace, proposing per passage whether it entails the claim. The only module
// that calls the judge, through lib/llm.ts (its spend gate and token budget inside a run). It sends the claim and the
// record's passages with their kind and label, nothing else: not the query, the lineage, the retraction state or
// other records. Each reply is kept verbatim; a proposal decides nothing (only a recorded human confirmation does).

import { createHash } from "node:crypto"
import { text as storableText } from "./candidate-records"
import { INPUT_BYTES_MAX, LLM_RATES } from "./estimates"
import { judgeRequestBody, LLMOutputError, queryJudge } from "./llm"
import { availableRecords, EntailmentReplySchema, fitProposals, verdictsOfReply, type JudgedPassage, type JudgeV1, type ProposalV1 } from "./literature-records"
import { renderPrompt } from "./prompts"
import { PROMPT_SOURCES } from "./prompts.generated"
import type { LiteratureCapture } from "./pubmed"
import { ExternalCallError, RunStoppedError } from "./retry"
import type { RunHalt } from "./spend"
import { toStrictJsonSchema } from "./strict-schema"

export const JUDGE_PROMPT_ID = "literature/entailment"
export const JUDGE_SCHEMA_NAME = "literature_entailment"
/** The providers LITERATURE_JUDGE_MODEL's grammar names, and each one's model family (Gate B's PROVIDER_FAMILIES). */
const PROVIDER_FAMILIES = { openai: "gpt", anthropic: "claude", google: "gemini" } as const
/** The judge models enabled now, each with its pinned reasoning effort; each also needs a price in LLM_RATES (D8). */
const JUDGE_MODELS: Readonly<Record<string, { effort: string }>> = { "openai:gpt-6.2-sol": { effort: "medium" } }
const VALUE = /^([a-z]+):([A-Za-z0-9][A-Za-z0-9._-]{0,99})$/

export interface JudgeConfig {
  provider: "openai"
  model: string
  family: string
  effort: string
}

export type JudgeConfigErrorKind = "provider_not_enabled" | "unpriced_model" | "malformed"

/** LITERATURE_JUDGE_MODEL refused, before any call. */
export class JudgeConfigError extends Error {
  name = "JudgeConfigError"
  readonly kind: JudgeConfigErrorKind
  constructor(kind: JudgeConfigErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

/**
 * The judge LITERATURE_JUDGE_MODEL names (`<provider>:<model id>`), or null when it is unset or blank. Throws
 * JudgeConfigError: `malformed` for any other shape; `provider_not_enabled` for any provider but openai (anthropic and
 * google are named by the grammar, not enabled); `unpriced_model` for an OpenAI model without a judge entry and a
 * price in LLM_RATES (only openai:gpt-6.2-sol now).
 */
export function judgeConfig(env: Readonly<Record<string, string | undefined>>): JudgeConfig | null {
  const raw = (env.LITERATURE_JUDGE_MODEL ?? "").trim()
  if (raw === "") return null
  const match = VALUE.exec(raw)
  if (match === null) throw new JudgeConfigError("malformed", "LITERATURE_JUDGE_MODEL is not <provider>:<model id>")
  const [, provider, model] = match
  if (provider !== "openai") throw new JudgeConfigError("provider_not_enabled", `${provider.slice(0, 20)} is not an enabled judge provider (only openai)`)
  const key = `${provider}:${model}`
  const pinned = JUDGE_MODELS[key]
  if (pinned === undefined || LLM_RATES[key] === undefined) throw new JudgeConfigError("unpriced_model", `${key} has no judge entry and price`)
  return { provider, model, family: PROVIDER_FAMILIES[provider], effort: pinned.effort }
}

/** What one judge call is given; the model sees `system` and `user` only (`pmid` names the record for the caller). */
export interface JudgeCallRequest {
  pmid: string
  config: JudgeConfig
  system: string
  user: string
  schema_name: string
  json_schema: Record<string, unknown>
}

export interface JudgeCallReply {
  /** The model's text, verbatim. */
  reply: string
  tokens: { input: number; output: number } | null
}

export interface JudgeDeps {
  /** One model call: callJudge (lib/llm.ts) in production. */
  call: (request: JudgeCallRequest) => Promise<JudgeCallReply>
  /** Milliseconds. */
  now: () => number
  /** Called before every call (lib/spend.ts's readRunHalt for a run); non-null: no further call. */
  halt: () => Promise<RunHalt | null>
}

/** The production call: lib/llm.ts's queryJudge with the config's own model and effort. */
export function callJudge(request: JudgeCallRequest): Promise<JudgeCallReply> {
  const { config, system, user, schema_name, json_schema } = request
  return queryJudge({ model: config.model, effort: config.effort, system, user, schemaName: schema_name, jsonSchema: json_schema })
}

const NOT_CONFIGURED: JudgeV1 = { state: "not_configured", provider: null, model: null, family: null, effort: null, prompt_sha256: null }

/**
 * The judge's proposals for a capture: one call per available record (PMID order), each sent the claim and every
 * passage of that record (sup and sub spans written back). A reply that fails the schema or names a passage not sent,
 * a prompt over INPUT_BYTES_MAX, a failed call or a halt leaves that record without verdicts, `failure` saying why; a
 * halt also ends the calls. A reply over LIT_JUDGE_REPLY_CHARS_MAX or past the proposals' byte budget is not stored
 * (`reply_too_large: <chars>`).
 * `judge` null: not_configured, no call. Throws JudgeConfigError for a config judgeConfig would refuse and
 * LiteratureRecordError for a capture the build refuses, both before any call.
 */
export async function proposeEntailment(
  capture: LiteratureCapture,
  claimText: string,
  judge: JudgeConfig | null,
  deps: JudgeDeps
): Promise<{ judge: JudgeV1; proposals: ProposalV1[] }> {
  if (judge === null) return { judge: NOT_CONFIGURED, proposals: [] }
  const config = judgeConfig({ LITERATURE_JUDGE_MODEL: `${judge.provider}:${judge.model}` })
  if (config === null || config.effort !== judge.effort || config.family !== judge.family) throw new JudgeConfigError("malformed", "the judge config is not judgeConfig's")
  const records = availableRecords(capture)
  const json_schema = toStrictJsonSchema(EntailmentReplySchema)
  const proposals: ProposalV1[] = []
  let stop: string | null = null
  // Bounded: one iteration per available record (at most records_max).
  for (const record of records) {
    const sent = record.passages.map((p) => p.index)
    const base = { pmid: record.pmid, passages: sent, reply: null, tokens: null, retrieved_at: null, verdicts: null }
    if (stop === null) {
      const halt = await deps.halt()
      if (halt !== null) stop = `stopped: ${halt.state === "cancelled" ? "cancelled" : halt.reason}`
    }
    if (stop !== null) {
      proposals.push({ ...base, failure: stop })
      continue
    }
    const passages = record.passages.map((p) => ({ passage_index: p.index, kind: p.kind, label: p.label, text: withScripts(p) }))
    const prompt = renderPrompt(JUDGE_PROMPT_ID, { claim: claimText, passages: JSON.stringify(passages, null, 2) })
    const request: JudgeCallRequest = { pmid: record.pmid, config, system: prompt.system, user: prompt.user, schema_name: JUDGE_SCHEMA_NAME, json_schema }
    const bytes = Buffer.byteLength(judgeRequestBody({ model: config.model, effort: config.effort, system: prompt.system, user: prompt.user, schemaName: JUDGE_SCHEMA_NAME, jsonSchema: json_schema }))
    if (bytes > INPUT_BYTES_MAX) {
      proposals.push({ ...base, failure: `prompt_too_large: ${bytes} bytes` })
      continue
    }
    let answer: JudgeCallReply
    try {
      answer = await deps.call(request)
    } catch (error) {
      if (error instanceof RunStoppedError) {
        stop = `stopped: ${error.reason}`
        proposals.push({ ...base, failure: stop })
        continue
      }
      if (error instanceof ExternalCallError || error instanceof LLMOutputError) {
        proposals.push({ ...base, failure: `call_failed: ${error.kind}` })
        continue
      }
      throw error
    }
    const retrieved_at = new Date(deps.now()).toISOString()
    if (!storableText.safeParse(answer.reply).success) {
      proposals.push({ ...base, failure: "schema: reply is not storable text" })
      continue
    }
    const derived = verdictsOfReply(answer.reply, sent)
    const outcome = "failure" in derived ? { verdicts: null, failure: derived.failure } : { verdicts: derived.verdicts, failure: null }
    proposals.push({ ...base, reply: answer.reply, tokens: answer.tokens, retrieved_at, ...outcome })
  }
  // Replies over LIT_JUDGE_REPLY_CHARS_MAX or past the proposals' byte budget are not stored (reply_too_large).
  const fitted = fitProposals(proposals)
  const failed = fitted.length > 0 && fitted.every((p) => p.failure !== null)
  const prompt_sha256 = createHash("sha256").update(PROMPT_SOURCES[JUDGE_PROMPT_ID], "utf8").digest("hex")
  return { judge: { state: failed ? "failed" : "used", provider: config.provider, model: config.model, family: config.family, effort: config.effort, prompt_sha256 }, proposals: fitted }
}

const SCRIPTS = new Set(["sup", "sub"])

/**
 * A passage's text with its sup and sub spans written back as <sup>…</sup> and <sub>…</sub>, so "10<sup>-5</sup>" is
 * not read as "10-5" (Amendments 2026-12-11, science finding 5); other markup is not sent. Spans nest (XML), so at
 * one offset the closing tags come first, innermost first, then the opening tags, outermost first.
 */
export function withScripts(p: Pick<JudgedPassage, "text" | "markup">): string {
  const spans = p.markup.map((m, order) => ({ ...m, order })).filter((m) => SCRIPTS.has(m.tag) && m.end > m.start)
  const tags = spans.flatMap((m) => [
    { at: m.start, close: false, order: m.order, tag: `<${m.tag}>` },
    { at: m.end, close: true, order: m.order, tag: `</${m.tag}>` },
  ])
  tags.sort((x, y) => x.at - y.at || (x.close === y.close ? (x.close ? y.order - x.order : x.order - y.order) : x.close ? -1 : 1))
  let out = ""
  let from = 0
  for (const t of tags) {
    out += p.text.slice(from, t.at) + t.tag
    from = t.at
  }
  return out + p.text.slice(from)
}
