import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { cancelRunDockJobs, isRunId } from "@/lib/runs"
import { cancelRun } from "@/lib/spend"

// A cancel reads the docking worker's events and asks it to stop each running job: one call each, at most 20 s.
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

const notFound = () => NextResponse.json({ error: "Run not found." }, { status: 404 })

/**
 * Cancel a run: no paid attempt starts after this commits, an attempt in flight is aborted by its own process within a
 * second, and running docking jobs are asked to stop (their finished targets are saved). Everything already finished
 * stays. Idempotent: a second call answers the same `cancelled_at`.
 */
export async function POST(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()
  try {
    const db = getDb()
    const { result, run } = await cancelRun(db, user.userId, id)
    if (result === "not_found") return notFound()
    if (result === "run_finished") return NextResponse.json({ error: "run_finished" }, { status: 409 })
    const docking = await cancelRunDockJobs(db, id)
    return NextResponse.json({
      runId: id,
      status: "cancelled",
      stop_reason: run?.stopReason,
      cancelled_at: run?.cancelledAt,
      docking,
    })
  } catch (error) {
    console.error("[runs] database error:", error)
    return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
  }
}
