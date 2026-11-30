// Browser-side Sentry: uncaught errors and page-load / navigation timing.
// No session replay: it would record research content and use quota.

import * as Sentry from "@sentry/nextjs"
import { scrubEvent, sentryDataCollection, sentryTracesSampleRate } from "./lib/sentry-options"

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? "development",
  tracesSampleRate: sentryTracesSampleRate,
  dataCollection: sentryDataCollection,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubEvent,
  beforeSendTransaction: scrubEvent,
})

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
