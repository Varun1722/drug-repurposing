import { submitDockJob } from "@/lib/dock-jobs"
import { DOCK_LIMITS, chunkDockTargets } from "@/lib/dock-batches"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { claimRunCall, createDockJob } from "@/lib/runs"
import { errorPayload } from "@/lib/retry"
import type { DockingTarget } from "@/lib/types"
import { reportError, traced } from "@/lib/observability"

// Just kicks off the Modal job and returns — no need for the 600s budget
// the old blocking route needed.
export const maxDuration = 30

async function handlePost(req: Request) {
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
    // One job is what the page sends (lib/dock-batches.ts): a bigger one would spend one claimed call on any amount of GPU work.
    if (chunkDockTargets(targets).length > 1) {
      return Response.json(
        { error: `One docking job takes at most ${DOCK_LIMITS.maxTargets} targets and ${DOCK_LIMITS.maxPairs} target-drug pairs.` },
        { status: 400 }
      )
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId)
    if (run instanceof Response) return run

    const { jobId } = await submitDockJob(targets, round)
    // Status polls only answer for a recorded job of the caller's, so an unrecorded job's results could
    // never be collected: say so now rather than let every poll fail. (The Modal job itself keeps running.)
    try {
      await createDockJob(getDb(), run.runId, jobId, round)
    } catch (error) {
      reportError("dock-submit", error, { extra: { jobId } })
      return Response.json(
        { error: "The docking job started but could not be recorded to your run, so its results cannot be collected. Try again." },
        { status: 503 }
      )
    }
    return Response.json({ jobId })
  } catch (error) {
    const { status, body } = errorPayload(error)
    return Response.json(body, { status })
  }
}

export const POST = traced("dock-submit", handlePost, { llm: false })
