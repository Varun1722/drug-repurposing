import { getDb } from "@/lib/db"
import { stage1ClientFromEnv } from "@/lib/candidate-service"
import { createDossierRunFunction, defaultDossierDeps } from "@/lib/dossier-workflow"
import { inngestGuard } from "@/lib/inngest-guard"
import {
  createInngestClient,
  createStage1JobFunction,
  createStage1SweepFunction,
  defaultWorkflowDeps,
} from "@/lib/stage1-job-workflow"
import { serve } from "inngest/next"

// Inngest calls this route to run the stage 1 and dossier workflows' steps; `serve` checks Inngest's signature. A stage
// 1 step is one worker call and one SQL statement (the save step: two calls and two statements); a dossier step fits
// STEP_MS_MAX 55 s (lib/dossier-run.ts: a 45 s search or trace, or one judge call, plus a halt read and a save).
export const maxDuration = 60

const inngest = createInngestClient()
// The database and the worker's address are read when a run starts, so this module loads without them.
const handlers = serve({
  client: inngest,
  functions: [
    createStage1JobFunction(inngest, () => defaultWorkflowDeps(getDb(), stage1ClientFromEnv())),
    createStage1SweepFunction(inngest, () => ({ db: getDb() })),
    createDossierRunFunction(inngest, () => defaultDossierDeps(getDb())),
  ],
})

// Fails closed on any deployment (VERCEL_ENV set) in dev mode or without the signing key: lib/inngest-guard.ts.
export async function GET(...args: Parameters<typeof handlers.GET>) {
  const guard = inngestGuard(process.env)
  if (!guard.ok) return Response.json({ error: guard.reason }, { status: 503 })
  return handlers.GET(...args)
}

export async function POST(...args: Parameters<typeof handlers.POST>) {
  const guard = inngestGuard(process.env)
  if (!guard.ok) return Response.json({ error: guard.reason }, { status: 503 })
  return handlers.POST(...args)
}

export async function PUT(...args: Parameters<typeof handlers.PUT>) {
  const guard = inngestGuard(process.env)
  if (!guard.ok) return Response.json({ error: guard.reason }, { status: 503 })
  return handlers.PUT(...args)
}
