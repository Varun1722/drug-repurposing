// Sentry options shared by the server (instrumentation.ts) and the browser
// (instrumentation-client.ts).
//
// Sentry 11 collects a lot by default: request and response bodies, headers,
// URL query strings and local variables in stack frames. Here that would send
// prompts and replies (OpenAI request bodies), research inputs, and secrets
// (the OpenAI key is a local in lib/openai.ts; PubMed URLs carry the NCBI key
// and contact email). Keep all of it out: prompts belong in Langfuse, and the
// user is identified by Clerk id only (setRunContext in lib/observability.ts).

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
