// Exa web search client — replaces Perplexity's built-in web search for
// steps that need live grounding (e.g. broad repurposing-candidate discovery).

import { CONCURRENCY_WAIT_MS_MAX, exaReservation } from "./estimates"
import { currentRunId, currentStep, observe } from "./observability"
import { fetchWithRetry, responseJson } from "./retry"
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
