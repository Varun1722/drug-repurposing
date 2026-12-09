// Whether /api/inngest may serve (slice 008b). Dev mode skips Inngest's signature check, so on a public URL
// anyone could run a function with chosen data: any deployment (VERCEL_ENV set: a preview is public too)
// refuses to serve in dev mode and without the signing key. A local `next dev` or `next start` has no
// VERCEL_ENV and serves with INNGEST_DEV=1. NODE_ENV is not consulted: a local `next start` is `production`
// and would break the restart demo.

export type InngestGuard = { ok: true } | { ok: false; reason: "dev_mode_on_deployment" | "signing_key_missing" }

/** `env` is process.env, read on every request, so a changed variable takes effect without a rebuild. */
export function inngestGuard(env: Readonly<Record<string, string | undefined>>): InngestGuard {
  if (!env.VERCEL_ENV) return { ok: true }
  if (env.INNGEST_DEV) return { ok: false, reason: "dev_mode_on_deployment" }
  if (!env.INNGEST_SIGNING_KEY) return { ok: false, reason: "signing_key_missing" }
  return { ok: true }
}
