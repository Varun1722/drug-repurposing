import { submitDockJob } from "@/lib/dock-jobs"
import { requireUser } from "@/lib/auth"
import { createDockJob, saveForRun } from "@/lib/runs"
import { errorPayload } from "@/lib/retry"
import type { DockingTarget } from "@/lib/types"

// Just kicks off the Modal job and returns — no need for the 600s budget
// the old blocking route needed.
export const maxDuration = 30

export async function POST(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const { targets, round = 1, runId } = (await req.json()) as {
      runId?: unknown
      targets: DockingTarget[]
      round?: number
    }

    if (!targets?.length) {
      return Response.json(
        { error: "targets array is required" },
        { status: 400 }
      )
    }

    const { jobId } = await submitDockJob(targets, round)
    // The job is already running, so a failed save is a warning, not a failed submit.
    const saved = await saveForRun(user.userId, runId, (db, id) => createDockJob(db, id, jobId, round))
    return Response.json({ jobId, ...(saved ? { warnings: [saved] } : {}) })
  } catch (error) {
    const { status, body } = errorPayload(error)
    return Response.json(body, { status })
  }
}
