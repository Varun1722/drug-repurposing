# Observability plan: Langfuse + Sentry

Status: slices 0-2 implemented in code (web app: Sentry + Langfuse); not yet run against real Sentry/Langfuse projects. Slices 3-4 not started. Branch `feat/observability-plan`. What was decided while building it is in [Implementation notes](#implementation-notes) at the end.

## Why

Today we cannot answer basic questions about a run:

- **What does a run cost?** `.env.example` says a full run is "estimated at 30 to 60" paid calls, "not measured". `lib/openai.ts` throws away the `usage` block of every OpenAI reply, so we have no token or cost numbers at all.
- **Which prompt produced this output?** Prompts carry a content hash (`lib/prompts.ts`), but nothing records which hash a given reply came from, or how often a prompt's replies are unusable (`LLMOutputError` kinds are only `console.error`ed).
- **What broke, for whom, and in which run?** Errors go to `console.error` in 11 route handlers and a few libs. On Vercel those are short-lived function logs with no run id, user, release or grouping. The Modal docking worker's failures only show up as a failed job status.

## Split of responsibilities

| Tool | Owns | Does not own |
|---|---|---|
| **Langfuse** | Every LLM call: prompt id + hash, rendered input, output, model, tokens, cost, latency, re-asks, `LLMOutputError` kind. Retrieval that feeds a prompt (Exa, PubMed). Grouped by run (session) and user. Later: scores and eval datasets. | Crashes, stack traces, non-LLM HTTP failures. |
| **Sentry** | Errors and crashes (server routes, browser, Modal worker), releases and source maps, performance spans for routes and outbound `fetch`, alerts. | Prompt/response content (keep it out of Sentry). |

Shared keys on both sides so one can jump to the other: `runId`, `step` (analyze, review, expand, ...), `round`, Clerk `userId`, release (git SHA). Langfuse trace id goes into the Sentry event as a tag; the Sentry trace id goes into Langfuse trace metadata.

## Where it plugs in (choke points already exist)

The codebase already funnels the calls we care about through a few functions, so instrumentation stays small:

| Choke point | What to add |
|---|---|
| `lib/openai.ts` `postChatCompletion` / `structuredOnce` | One Langfuse *generation* per HTTP call: model, input messages, output, `usage` (tokens), latency, `finish_reason`. Re-ask in `queryOpenAIStructured` = second generation in the same span, tagged `attempt: 2`. `LLMOutputError` sets level `ERROR` + `kind`. |
| `lib/openai.ts` `queryPrompt` / `queryPromptStructured` | Wrap in a Langfuse span named after the prompt id; put `promptId` and `promptHash` in metadata. |
| `lib/retry.ts` `fetchWithRetry` | Sentry already auto-instruments `fetch` as spans. Add a breadcrumb per retry (source, kind, attempt, delay) and, on final `ExternalCallError`, tags `source` / `kind` / `status`. |
| `lib/exa.ts` `webSearch`, PubMed fetch in `app/api/review/route.ts` | Langfuse *retrieval* span (query, result count, URLs), so a review trace shows what the model was given. |
| Route handlers (`app/api/*/route.ts`) | Replace bare `console.error` with one helper `reportError(error, ctx)` that logs, sends to Sentry with run context, and marks the Langfuse trace failed. |
| `claimRunCall` (run/user resolved per request) | Set the request context (runId, step, round, userId) once, via `AsyncLocalStorage`, so the layers above read it without threading arguments through every call. |
| `services/docking/gnina_worker.py` (Modal) | `sentry-sdk` with `job_id` / `run_id` tags; continue the caller's trace from the `sentry-trace` / `baggage` headers sent by `lib/dock-jobs.ts`. |

Trace shape for one step:

```
trace  "review"  (session = runId, user = userId, tags: step, round, release)
├─ span        retrieval: exa.search
├─ span        retrieval: pubmed.esearch / efetch
├─ span        prompt: literature/review_first_pass  (hash)
│  └─ generation  openai chat.completions  (tokens, cost, latency)
└─ span        prompt: extraction/proteins  (hash)
   ├─ generation  attempt 1  → schema_mismatch
   └─ generation  attempt 2  → ok
```

## Things that will bite if ignored

1. **Serverless flush.** Vercel can freeze a function as soon as the response is sent. Both SDKs batch in the background, so we must flush at the end of each request (Next's `after()` is the clean hook). Without it traces go missing at random.
2. **Streaming routes.** `review`, `expand` and `structures` stream SSE. The trace must end when the stream closes (including client abort), not when the handler returns the `Response`.
3. **Both SDKs use OpenTelemetry.** Current Sentry Next.js and Langfuse JS SDKs are both OTel-based and can fight over the global tracer provider. Pick one setup in the spike: either Sentry owns the provider and Langfuse is added as an extra span processor, or Langfuse runs on its own isolated provider. Do not let both register globally.
4. **Secrets in telemetry.** `Authorization: Bearer <OPENAI_API_KEY>` and the Exa key are request headers. Sentry: `sendDefaultPii: false`, scrub headers in `beforeSend` / `beforeSendSpan`. Langfuse: only log messages and output, never the raw request init.
5. **Privacy.** Send only the Clerk `userId` (no email or name). Prompt inputs are disease names and public literature, which is fine for Langfuse; keep them out of Sentry. When the Clerk `user.deleted` webhook removes a user's runs, decide whether we also delete their Langfuse traces (Langfuse has a delete-traces API).
6. **`next.config.mjs` has `typescript.ignoreBuildErrors: true`.** Unrelated to observability, but Sentry's `withSentryConfig` wraps this file; keep the wrap minimal and don't hide more behind it.
7. **Versions.** Pin exact SDK versions after checking current releases and their Next 16 / React 19 support (not checked yet: the docs/search tools were offline while writing this).

## Slices

Each slice is one PR into `develop`, shippable on its own.

### Slice 0: spike (half a day, no merge)
- Check current versions of `@sentry/nextjs`, the Langfuse JS SDK (and its OTel packages), and `sentry-sdk` for Python; check Next 16 support.
- Prove the OTel setup from point 3 on one route (`/api/analyze`): one Sentry error and one Langfuse trace with a generation, both carrying the same `runId`, on a Vercel preview.
- Confirm flush behaviour on a streaming route.
- Output: the chosen setup written into this doc.

### Slice 1: Sentry for the web app
- `@sentry/nextjs` via `instrumentation.ts` (server + edge) and `instrumentation-client.ts` (browser), `withSentryConfig` for source maps.
- `environment` from `VERCEL_ENV`, `release` from `VERCEL_GIT_COMMIT_SHA`.
- `lib/observability.ts`: request context (`AsyncLocalStorage`) + `reportError(error, ctx)`; replace the route `console.error` calls.
- Grouping: `ExternalCallError` fingerprinted by `source + kind`; `LLMOutputError` sent as a warning fingerprinted by `prompt + kind`.
- Tests: `reportError` tags and fingerprints (mock transport), context propagation across `await`.
- Done when: a forced error in a preview deploy shows up in Sentry with runId, step, user and a readable stack.

### Slice 2: Langfuse for LLM calls
- Instrument `lib/openai.ts` as in the table above; keep the `usage` block instead of dropping it.
- Session = `runId`, user = Clerk `userId`, tags = step, round, model, release.
- Retrieval spans for Exa and PubMed.
- Flush via `after()`; end-of-stream handling for SSE routes.
- Tests: a fake OpenAI response with `usage` produces one generation with the right tokens, prompt hash and attempt number; a schema-mismatch re-ask produces two.
- Done when: one full run on preview shows as one Langfuse session with every step, and the session's total cost is visible.

### Slice 3: docking worker + distributed trace
- `sentry-sdk` in `services/docking/gnina_worker.py`; `lib/dock-jobs.ts` sends trace headers on submit.
- Done when: a failed docking job appears in Sentry linked to the web request that submitted it.

### Slice 4: alerts and dashboards
- Sentry alerts: any new issue in production; `ExternalCallError` with kind `quota` or `auth` (billing or key problems) immediately; error rate per route.
- Langfuse dashboards: cost per run, cost and p95 latency per prompt id, unusable-reply rate per prompt (`LLMOutputError` kind).
- Replace the "estimated at 30 to 60" note in `.env.example` and set `MAX_CALLS_PER_RUN` from measured numbers.

### Later (not in this plan)
- Langfuse scores from user feedback in the UI, and LLM-as-judge evals on key prompts.
- Langfuse datasets built from recorded fixtures (e.g. `tests/fixtures/protein-names/`) to compare prompt versions before merging a prompt change.
- Moving prompt management into Langfuse. Not now: prompts live in `prompts/` with hashes and tests, and that works. Langfuse only records which hash ran.

## New environment variables

| Name | Where | Notes |
|---|---|---|
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Vercel (all envs), local optional | DSN is not secret. Unset = Sentry off. |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Vercel build only | Source map upload. Token is secret. |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | Vercel server, local optional | Secret key server-only, never `NEXT_PUBLIC_`. Unset = Langfuse off. |
| `LANGFUSE_BASE_URL` | Vercel server | Cloud region (EU/US) or self-hosted URL. Exact variable name depends on SDK version: confirm in slice 0. |
| `SENTRY_DSN` | Modal secret | For the docking worker (slice 3). |

Both tools must be optional: with no keys set, local dev and tests run exactly as today.

## Open questions

1. Langfuse: Cloud (which region, EU or US?) or self-hosted? What limits come with the research access (events per month, retention)?
2. Sentry: which plan, and what error/span quota? This sets the trace sample rate (start at 100% on preview, lower on production if needed).
3. Separate Sentry projects for web and docking worker, or one project with tags? (Suggest two.)
4. On user deletion, do we delete their Langfuse traces too?
5. Should Python `services/stage1` (offline data prep) get Sentry now, or wait until it runs as a service?

## Implementation notes

Decisions made while building slices 0-2 (Nov 2026).

**Versions** (checked on npm, pinned): `@sentry/nextjs` 11.20.0, `@langfuse/tracing` and `@langfuse/otel` 6.1.1, OpenTelemetry `api` 1.9.1 / `core`, `sdk-trace-base`, `sdk-trace-node` 2.12.1 / exporters 0.223.2. The newest OpenTelemetry releases (`api` 1.10, `core` 3.x, exporters 0.301) are outside the peer ranges of Langfuse and the 2.12 trace SDK, so the OTel packages are pinned exactly; bump them together when Langfuse widens its ranges.

**OpenTelemetry setup:** Langfuse runs on its own `NodeTracerProvider` (`setLangfuseTracerProvider`), not registered globally; Sentry keeps the global one. This is the setup Langfuse's docs recommend next to Sentry ([existing Sentry setup](https://langfuse.com/faq/all/existing-sentry-setup)): Sentry's sampling never drops an LLM trace, and infrastructure spans never reach Langfuse (they would count against its quota). How `lib/observability.ts` handles the consequences:
- Parent spans are tracked with our own `AsyncLocalStorage` and passed to Langfuse explicitly, not through the global OpenTelemetry context. That context is Sentry's when Sentry is on, and missing when it is off (a first version relied on it, and with Sentry off every span became its own trace; a test caught it).
- Langfuse spans start from a fresh root context, or they would hang off Sentry's request span (in the other provider) and show as orphaned. Trade-off: the OpenAI, Exa and PubMed calls made inside a Langfuse span don't show as children of Sentry's request transaction. Errors, tags and the run context are unaffected.
- A route's trace is created by its first model call or search, not when the request arrives. A request refused before any paid work (signed out, over budget) leaves no trace, so junk requests can't use up the Langfuse quota.

**Sentry 11 data collection:** `sendDefaultPii` is gone; `dataCollection` replaces it, and its defaults collect request/response bodies, headers, query strings and stack-frame local variables. Here that would send prompts and replies, the OpenAI key (a local in `lib/openai.ts`) and the NCBI key and contact email (PubMed query strings). All of it is switched off in `lib/sentry-options.ts`; the user is the Clerk id, set explicitly.

**Where things are:**
| File | Role |
|---|---|
| `instrumentation.ts`, `instrumentation-client.ts` | Sentry init (server, browser); Langfuse registration; `onRequestError` for uncaught route errors. |
| `next.config.mjs` | `withSentryConfig` (from `@sentry/nextjs/config` in v11) for source-map upload. |
| `lib/observability.ts` | `traced(step, handler)` per route, `setRunContext` (called by `claimRunCall`), `observe` / `observeGeneration` spans, `reportError` for Sentry. |
| `lib/openai.ts` | Every chat completion is a generation (model, messages, reply, token usage incl. reasoning tokens); each prompt file is a span with its id and hash; a re-ask is a second generation with `attempt: 2`. |
| `lib/exa.ts`, `app/api/review/route.ts` | Exa and PubMed searches as retriever spans (query in, titles/URLs/PMIDs out). |
| `app/global-error.tsx` | Reports a crash in the root layout. |
| `tests/observability.test.ts` | Reads the real spans from an in-memory exporter. |

Routes `structures` and `dock/submit` make no model calls: `traced(..., { llm: false })` gives them Sentry run context but no Langfuse trace. The two streaming routes previously dropped a failed stream without logging it; they now report it.

**Not verified yet:** no Sentry or Langfuse project was connected, so nothing has been seen arriving in either. In particular unverified on Vercel: that `after()` ends a streaming route's trace after the stream closes and the flush completes before the function freezes, and source-map upload. A local dev run was blocked by a macOS folder-permission error, so the app was checked by `next build`, type check and tests only.

**Turning it on:** set the variables in `heisenberg/.env.example` (Sentry DSN for server and browser; Langfuse public/secret key and base URL) in Vercel and locally; `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` only for source maps.
