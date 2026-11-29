import { pollDockJob } from "@/lib/dock-jobs"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { findOwnedDockJob, saveFinishedDockJob, storageUnavailable } from "@/lib/runs"
import { errorPayload } from "@/lib/retry"

// One quick read of the job's event log — fast regardless of how long the
// underlying Modal job has been running.
export const maxDuration = 30

export async function GET(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const url = new URL(req.url)
    const jobId = url.searchParams.get("jobId")
    const sinceParam = url.searchParams.get("since")
    const since = sinceParam ? Number(sinceParam) : 0

    if (!jobId) {
      return Response.json(
        { error: "jobId query param is required" },
        { status: 400 }
      )
    }

    // Only the caller's own jobs: a job id alone must not let anyone read another user's docking run.
    let owned
    try {
      owned = await findOwnedDockJob(getDb(), user.userId, jobId)
    } catch (error) {
      return storageUnavailable(error)
    }
    if (!owned) return Response.json({ error: "Docking job not found." }, { status: 404 })

    const status = await pollDockJob(jobId, Number.isFinite(since) ? since : 0)
    // When the job is done, save its results to the run.
    const saved = status.done ? await saveFinishedDockJob(user.userId, jobId) : undefined
    return Response.json(saved ? { ...status, warnings: [saved] } : status)
  } catch (error) {
    const { status, body } = errorPayload(error)
    return Response.json(body, { status })
  }
}
