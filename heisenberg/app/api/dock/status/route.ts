import { pollDockJob } from "@/lib/dock-jobs"
import { requireUser } from "@/lib/auth"
import { saveFinishedDockJob } from "@/lib/runs"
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

    const status = await pollDockJob(jobId, Number.isFinite(since) ? since : 0)
    // When the job is done, save its results to the run (only for a job of the caller's own run).
    const saved = status.done ? await saveFinishedDockJob(user.userId, jobId) : undefined
    return Response.json(saved ? { ...status, warnings: [saved] } : status)
  } catch (error) {
    const { status, body } = errorPayload(error)
    return Response.json(body, { status })
  }
}
