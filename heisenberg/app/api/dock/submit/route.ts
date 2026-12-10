import { submitDockJob } from "@/lib/dock-jobs"
import { DOCK_LIMITS, chunkDockTargets } from "@/lib/dock-batches"
import { requireUser } from "@/lib/auth"
import { DOCK_SUBMIT_MICROUSD } from "@/lib/estimates"
import { attemptKey, paidOnce } from "@/lib/spend"
import { ROUND_MAX } from "@/lib/stage-jobs"
import { getDb } from "@/lib/db"
import { claimRunCall, createDockJob, markDockJobCancelled } from "@/lib/runs"
import { cancelDockJob } from "@/lib/dock-jobs"
import { runs } from "@/lib/db-schema"
import { eq } from "drizzle-orm"
import { errorPayload, RunStoppedError } from "@/lib/retry"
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

    // A docking round is a small positive integer: it is in the reservation key and the job row (never 1.5 or 1e21).
    if (!Number.isSafeInteger(round) || round < 1 || round > ROUND_MAX) {
      return Response.json({ error: `round must be an integer from 1 to ${ROUND_MAX}` }, { status: 400 })
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "dock")
    if (run instanceof Response) return run

    // Reserves the submit's worst case, checks the cancel again, sends, and settles at the reservation (Modal reports no cost).
    const key = attemptKey("dock", String(round))
    const { jobId } = await paidOnce(getDb(), { runId: run.runId, key, kind: "dock", microusd: DOCK_SUBMIT_MICROUSD, tokens: 0 }, () =>
      submitDockJob(targets, round)
    )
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
    // A cancel that committed while the submit was in flight did not see this job (its row did not exist yet): stop it here.
    const [state] = await getDb().select({ at: runs.cancelledAt }).from(runs).where(eq(runs.id, run.runId))
    if (state?.at) {
      await markDockJobCancelled(getDb(), jobId, await cancelDockJob(jobId))
      return Response.json({ error: "run_cancelled" }, { status: 409 })
    }
    return Response.json({ jobId })
  } catch (error) {
    // The submits cap is its own word, not a stop reason: the run goes on with everything but docking.
    if (error instanceof RunStoppedError && error.reason === "dock_limit") return Response.json({ error: "dock_limit" }, { status: 429 })
    const { status, body } = errorPayload(error)
    return Response.json(body, { status })
  }
}

export const POST = traced("dock-submit", handlePost, { llm: false })
