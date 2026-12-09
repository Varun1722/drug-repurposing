import { verifyWebhook } from "@clerk/nextjs/webhooks"
import type { NextRequest } from "next/server"
import { getDb } from "@/lib/db"
import { deleteRunsOf, storageUnavailable } from "@/lib/runs"

// Clerk calls this when something happens to an account; set it up in the Clerk dashboard under
// Webhooks (endpoint /api/webhooks/clerk, event user.deleted) and put its signing secret in
// CLERK_WEBHOOK_SIGNING_SECRET. There is no user session here: the signature is the only check
// (tests/auth.test.ts lists this route as signed). A deleted account takes its saved runs with it.
export const maxDuration = 30

export async function POST(req: NextRequest) {
  let evt
  try {
    evt = await verifyWebhook(req)
  } catch (error) {
    // A missing secret is our setup problem; anything else is a delivery we must not trust.
    if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET) {
      console.error("[webhooks/clerk] CLERK_WEBHOOK_SIGNING_SECRET is not set")
      return Response.json({ error: "Webhook signing secret is not configured." }, { status: 503 })
    }
    console.error("[webhooks/clerk] rejected a delivery:", error instanceof Error ? error.message : error)
    return Response.json({ error: "Invalid signature." }, { status: 400 })
  }

  // Other events are acknowledged so Clerk does not keep retrying them.
  if (evt.type !== "user.deleted" || !evt.data.id) return Response.json({ ignored: evt.type })

  try {
    const deleted = await deleteRunsOf(getDb(), evt.data.id)
    // Kept on purpose: the only audit trail of runs deleted on a user's request (warn, since info is not allowed).
    console.warn(`[webhooks/clerk] user.deleted: removed ${deleted} run(s)`)
    return Response.json({ deleted })
  } catch (error) {
    // 503 makes Clerk retry the delivery later.
    return storageUnavailable(error)
  }
}
