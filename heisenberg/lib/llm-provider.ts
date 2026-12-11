// Which chat-completions service the app talks to, and what differs between them.
//
// OpenAI and GLM (Z.ai) both speak the OpenAI chat-completions protocol, so lib/llm.ts has one
// request path. This file holds only what changes per provider: the endpoint, the key, the
// model, the reasoning setting, and how a reply is forced into a schema.
//
// Chosen by LLM_PROVIDER ("openai", the default, or "glm"). Read on every call, so a test can
// switch it, and a deploy changes it by env var alone.

import { OUTPUT_TOKENS_MAX } from "./estimates"

export type LLMProvider = "openai" | "glm"

export interface ProviderConfig {
  /** Also the `source` on failures and warnings ("openai", "glm"). */
  provider: LLMProvider
  url: string
  apiKey: string
  model: string
  /** Request fields sent on every call (the reasoning setting and the output cap). Also recorded on the trace. */
  params: Record<string, string | number>
  /**
   * "json_schema": the API enforces the schema (OpenAI strict mode).
   * "json_object": the API only guarantees JSON. GLM documents no json_schema mode, so the schema
   * goes into the prompt and our own Zod check is the only enforcement.
   */
  structured: "json_schema" | "json_object"
}

type Env = Record<string, string | undefined>

const OPENAI_URL = "https://api.openai.com/v1/chat/completions"
const OPENAI_DEFAULT_MODEL = "gpt-5.6-terra"
// Reasoning effort for OpenAI. A model without reasoning rejects it (HTTP 400).
const OPENAI_REASONING_EFFORT = "medium"

// The international Z.ai endpoint. China (open.bigmodel.cn) and the coding-plan endpoint use other
// base URLs and other keys: set GLM_BASE_URL for those.
const GLM_BASE_URL = "https://api.z.ai/api/paas/v4"
const GLM_DEFAULT_MODEL = "glm-5.3"

/** The provider named by LLM_PROVIDER, "openai" when unset. Never needs a key. */
export function llmProvider(env: Env = process.env): LLMProvider {
  const name = (env.LLM_PROVIDER ?? "").trim().toLowerCase() || "openai"
  if (name === "openai" || name === "glm") return name
  throw new Error(`LLM_PROVIDER must be "openai" or "glm", not "${name}"`)
}

/** The model a call will use, without needing the key (a run records it when it starts). */
export function llmModel(env: Env = process.env): string {
  return llmProvider(env) === "glm"
    ? env.GLM_MODEL?.trim() || GLM_DEFAULT_MODEL
    : env.OPENAI_MODEL?.trim() || OPENAI_DEFAULT_MODEL
}

/** Everything one call needs. Throws if the chosen provider's key is not set. */
export function providerConfig(env: Env = process.env): ProviderConfig {
  const provider = llmProvider(env)
  const model = llmModel(env)

  if (provider === "glm") {
    const apiKey = env.GLM_API_KEY?.trim()
    if (!apiKey) throw new Error("GLM_API_KEY not set")
    const base = (env.GLM_BASE_URL?.trim() || GLM_BASE_URL).replace(/\/+$/, "")
    // GLM thinks by default (GLM-5.3 cannot turn it off) and its documented effort values depend
    // on the model, so nothing is sent unless GLM_REASONING_EFFORT is set.
    const effort = env.GLM_REASONING_EFFORT?.trim()
    return {
      provider,
      url: `${base}/chat/completions`,
      apiKey,
      model,
      // The cap is explicit in every request (slice 008c): it bounds one attempt's cost, and its reservation assumes it.
      params: { max_tokens: OUTPUT_TOKENS_MAX, ...(effort ? { reasoning_effort: effort } : {}) },
      structured: "json_object",
    }
  }

  const apiKey = env.OPENAI_API_KEY
  if (!apiKey) throw new Error("OPENAI_API_KEY not set")
  return {
    provider,
    url: OPENAI_URL,
    apiKey,
    model,
    params: { reasoning_effort: OPENAI_REASONING_EFFORT, max_completion_tokens: OUTPUT_TOKENS_MAX },
    structured: "json_schema",
  }
}

/** The literature judge's request fields (slice 010b): its pinned reasoning effort and the output cap. */
export function judgeParams(effort: string): ProviderConfig["params"] {
  return { reasoning_effort: effort, max_completion_tokens: OUTPUT_TOKENS_MAX }
}

/**
 * The literature judge's own model on the OpenAI path (slice 010b): OPENAI_API_KEY, the model and effort its
 * LITERATURE_JUDGE_MODEL config pins, strict structured output. The generator's LLM_PROVIDER and OPENAI_MODEL are not read.
 */
export function judgeProviderConfig(model: string, effort: string, env: Env = process.env): ProviderConfig {
  const apiKey = env.OPENAI_API_KEY
  if (!apiKey) throw new Error("OPENAI_API_KEY not set")
  return { provider: "openai", url: OPENAI_URL, apiKey, model, params: judgeParams(effort), structured: "json_schema" }
}
