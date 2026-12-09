import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { storageUnavailable } from "@/lib/runs"
import { STAGE1_JOBS_IN_FLIGHT_MAX } from "@/lib/stage-jobs"
import { createInngestClient } from "@/lib/stage1-job-workflow"
import { handleReadStage1, handleStartStage1, readRouteBody } from "@/lib/stage1-routes"

// Start and read the run's stage 1 jobs. Both answer from this process at once: the work runs in the
// Inngest function (/api/inngest), so closing the browser or restarting this process changes nothing.
export const maxDuration = 30

type Context = { params: Promise<{ id: string }> }

const inngest = createInngestClient()

/** `{ kind: "candidates" | "treatment_overlap", request }`: 202 once the event is sent; see handleStartStage1. */
export async function POST(req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  try {
    const reply = await handleStartStage1(
      {
        db: getDb(),
        send: async (event) => {
          await inngest.send(event)
        },
        inFlightMax: STAGE1_JOBS_IN_FLIGHT_MAX,
      },
      user.userId,
      id,
      await readRouteBody(req)
    )
    return Response.json(reply.body, { status: reply.status })
  } catch (error) {
    return storageUnavailable(error)
  }
}

/** The run's stage 1 outcomes, saved candidates and overlap record reference, from Postgres only. */
export async function GET(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  try {
    const reply = await handleReadStage1(getDb(), user.userId, id)
    return Response.json(reply.body, { status: reply.status })
  } catch (error) {
    return storageUnavailable(error)
  }
}
