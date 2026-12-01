// Sentry options shared by the server (instrumentation.ts) and the browser
// (instrumentation-client.ts).
//
// Sentry 11 collects a lot by default: request and response bodies, headers,
// URL query strings and local variables in stack frames. Here that would send
// prompts and replies (LLM request bodies), research inputs, and secrets
// (the LLM key is a local in lib/llm-provider.ts; PubMed URLs carry the NCBI key
// and contact email). Keep all of it out: prompts belong in Langfuse, and the
// user is identified by Clerk id only (setRunContext in lib/observability.ts).

import { scrub } from "./retry"

export const sentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  stackFrameVariables: false,
}

// Low traffic for now: keep every trace. Lower this if the Sentry quota runs short.
export const sentryTracesSampleRate = 1.0

/**
 * Sentry `beforeSend`, `beforeSendTransaction` and `beforeBreadcrumb` (span
 * attributes such as url.full carry the same URLs): hide anything key-shaped (see
 * scrub in lib/retry.ts) in every string of the event, wherever it sits: error
 * messages, breadcrumb URLs (a fetch breadcrumb keeps the full PubMed URL with
 * its api_key), request data, extras. Our own ExternalCallError text is
 * scrubbed already; this covers everything else.
 */
export function scrubEvent<E>(event: E): E {
  return deepScrub(event, new WeakSet()) as E
}

// The NCBI contact email rides in PubMed URLs: personal data, not a key.
const EMAIL_PARAM = /([?&](?:email|tool)=)[^&\s"']+/gi

function deepScrub(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return scrub(value).replace(EMAIL_PARAM, "$1[redacted]")
  if (!value || typeof value !== "object" || seen.has(value)) return value
  seen.add(value)
  const record = value as Record<string, unknown>
  for (const key of Object.keys(record)) record[key] = deepScrub(record[key], seen)
  return value
}
