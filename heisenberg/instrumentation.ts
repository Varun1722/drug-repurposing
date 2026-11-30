// Runs once per server instance, before any request (Next.js instrumentation hook).
// Sentry for errors in both server runtimes; Langfuse for LLM traces (Node only:
// every route that calls a model runs on Node). See docs/observability-plan.md.

import * as Sentry from "@sentry/nextjs"
import { scrubEvent, sentryDataCollection, sentryTracesSampleRate } from "./lib/sentry-options"

export async function register() {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.VERCEL_ENV ?? "development",
    tracesSampleRate: sentryTracesSampleRate,
    dataCollection: sentryDataCollection,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubEvent,
    beforeSendTransaction: scrubEvent,
  })

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerLangfuse } = await import("./lib/observability")
    registerLangfuse()
  }
}

// Errors a route does not catch itself (route handlers, server components).
export const onRequestError = Sentry.captureRequestError
