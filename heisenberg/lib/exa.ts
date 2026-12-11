// Exa web search client — replaces Perplexity's built-in web search for
// steps that need live grounding (e.g. broad repurposing-candidate discovery).

import { createHash } from "node:crypto"
import { z } from "zod/v4"
import { assert } from "./assert"
import type { Db } from "./db"
import { CONCURRENCY_WAIT_MS_MAX, exaReservation } from "./estimates"
import { currentRunId, currentStep, observe } from "./observability"
import { DispatchedStopError, LIT_DISCOVERY_RESULTS_MAX, LIT_JSON_BYTES_MAX, readCapped, type DiscoveryResult } from "./pubmed"
import { ExternalCallError, fetchWithRetry, responseJson, RunStoppedError } from "./retry"
import { isRunId } from "./runs"
import { gateDb, openPaidCall } from "./spend"

const EXA_SEARCH_URL = "https://api.exa.ai/search"

export interface ExaSearchResult {
  title: string
  url: string
  text: string
}

export function webSearch(query: string, numResults: number = 10): Promise<ExaSearchResult[]> {
  return observe("exa.search", { input: { query, numResults } }, () => exaSearch(query, numResults), {
    asType: "retriever",
    describe: (results) => results.map(({ title, url }) => ({ title, url })),
  })
}

async function exaSearch(query: string, numResults: number): Promise<ExaSearchResult[]> {
  const apiKey = process.env.EXA_API_KEY
  if (!apiKey) throw new Error("EXA_API_KEY not set")

  // Every attempt of a run's search passes the spend gate (reserve, dispatch, send, settle at the reservation: Exa
  // reports no per-request cost). No run in context (scripts, tests): no gate. Throws RunStoppedError for a cancel or a limit.
  const runId = currentRunId()
  const paid = runId
    ? openPaidCall({ db: gateDb(), runId, kind: "exa", step: currentStep(), microusd: exaReservation(numResults), tokens: 0, waitMs: CONCURRENCY_WAIT_MS_MAX })
    : undefined
  // A search has no side effects, so repeating it is safe. Throws
  // ExternalCallError if Exa still fails after the retries.
  const res = await fetchWithRetry(
    EXA_SEARCH_URL,
    {
      method: "POST",
      signal: paid?.signal,
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        type: "auto",
        numResults,
        contents: { text: { maxCharacters: 1500 } },
      }),
    },
    { source: "exa", timeoutMs: 30_000, gate: paid?.gate }
  ).finally(() => paid?.close())

  const data = await responseJson<{ results?: Record<string, unknown>[] }>(res, "exa")
  return (data.results || []).map((r) => ({
    title: (r.title as string) || "",
    url: (r.url as string) || "",
    text: (r.text as string) || "",
  }))
}

/**
 * Format Exa search results into a numbered, citable block for an LLM prompt.
 */
export function formatSearchResultsForPrompt(results: ExaSearchResult[]): string {
  return results
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}\n    URL: ${r.url}\n    ${r.text.slice(0, 1000)}\n`
    )
    .join("\n")
}

/** ms one discovery request may take; the trace's own signal ends it sooner at its deadline. */
const DISCOVERY_TIMEOUT_MS = 30_000
/** The parts of a search response that are read: the result URLs, in rank order, at most the numResults asked for. Nothing else is kept. */
const DiscoveryResponseSchema = z.object({ results: z.array(z.object({ url: z.string() })).max(LIT_DISCOVERY_RESULTS_MAX) })

/**
 * The literature trace's discovery call for one run's step (010c1): every call reserves `exaReservation(10)` through the
 * spend gate (a cancel, deadline, budget or approval refusal throws RunStoppedError and sends nothing; a cancel after
 * the request was sent throws DispatchedStopError, a RunStoppedError), sends the 010b
 * recorder's request (publications, no text, no highlights, 10 results) once, and settles at the reservation. Keeps
 * only the result URLs (and their ranks) and the response's sha256: no title, text or other byte of the response
 * (Exa's terms); a failure's message names the HTTP status only. Throws AssertionError for a run id that is not a uuid
 * or an empty step: there is no discovery outside a run.
 */
export function exaDiscover(ctx: { db: Db; runId: string; step: string }): (query: string, signal: AbortSignal) => Promise<DiscoveryResult> {
  assert(isRunId(ctx.runId), "exaDiscover: runId is not a uuid")
  assert(ctx.step.trim() !== "", "exaDiscover: step is empty")
  return async (query, signal) => {
    const apiKey = process.env.EXA_API_KEY
    if (!apiKey) throw new Error("EXA_API_KEY not set")
    // A trace already past its deadline reserves nothing.
    signal.throwIfAborted()
    // `signal` (the trace's deadline) also ends a wait for a slot: the trace's time bounds the wait, not only waitMs.
    const paid = openPaidCall({ db: ctx.db, runId: ctx.runId, kind: "exa", step: ctx.step, microusd: exaReservation(LIT_DISCOVERY_RESULTS_MAX), tokens: 0, waitMs: CONCURRENCY_WAIT_MS_MAX, signal })
    let bytes: Uint8Array | null
    try {
      const res = await fetchWithRetry(
        EXA_SEARCH_URL,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.any([signal, paid.signal]),
          headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ query, type: "auto", category: "publication", numResults: LIT_DISCOVERY_RESULTS_MAX, contents: { text: false, highlights: false } }),
        },
        // One attempt: each one is paid, and a run plans one Exa call per trace (DOSSIER_EXA_CALLS_MAX); a failure is recorded by the trace.
        { source: "exa", timeoutMs: DISCOVERY_TIMEOUT_MS, gate: paid.gate, policy: { maxAttempts: 1 } }
      )
      bytes = await readCapped(res, LIT_JSON_BYTES_MAX)
    } catch (error) {
      // The gate's watcher runs only after a dispatch: a stop it raised ended a request Exa received and the ledger charged.
      if (error instanceof RunStoppedError && paid.signal.aborted) throw new DispatchedStopError(error.reason)
      // The trace stores a failure's message: Exa's body text (quoted in fetchWithRetry's message) must not reach it.
      if (!(error instanceof ExternalCallError)) throw error
      throw new ExternalCallError("exa", error.kind, `exa: HTTP ${error.status ?? "-"}`, { status: error.status, attempts: error.attempts, retryable: false })
    } finally {
      paid.close()
    }
    const retrievedAt = new Date().toISOString()
    if (bytes === null) throw new ExternalCallError("exa", "bad_response", `exa: response over ${LIT_JSON_BYTES_MAX} bytes`)
    let json: unknown
    try {
      json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
    } catch {
      throw new ExternalCallError("exa", "bad_response", "exa: response was not UTF-8 JSON")
    }
    const parsed = DiscoveryResponseSchema.safeParse(json)
    if (!parsed.success) throw new ExternalCallError("exa", "bad_response", `exa: response schema: ${parsed.error.issues[0].code}`)
    return {
      retrieved_at: retrievedAt,
      response_sha256: createHash("sha256").update(bytes).digest("hex"),
      results: parsed.data.results.map((r, i) => ({ rank: i + 1, url: r.url })),
    }
  }
}
