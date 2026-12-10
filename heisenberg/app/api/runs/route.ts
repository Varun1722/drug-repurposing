import { NextResponse } from "next/server"
import { z } from "zod/v4"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { DEFAULT_RUN_MODE, RUN_MODES, estimateRun } from "@/lib/estimates"
import { llmModel } from "@/lib/llm-provider"
import { compactError } from "@/lib/retry"
import { countRecentRuns, createRunRecord, listRuns, maxRunsPerDay } from "@/lib/runs"
import { readRouteBody } from "@/lib/stage1-routes"

export const maxDuration = 30

const MAX_DISEASE_LENGTH = 200
/** Bytes of request body read: a disease name and two flags need far less. */
const BODY_BYTES_MAX = 2_048
const CreateBody = z.strictObject({
  disease: z.string(),
  mode: z.enum(RUN_MODES).optional(),
  approve: z.boolean().optional(),
})
const DAY_MS = 24 * 60 * 60 * 1000

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// The database's own error text can name hosts, so the caller gets a fixed message and the log gets the cause.
function unavailable(error: unknown) {
  console.error("[runs] database error:", error, compactError(error))
  return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
}

/**
 * Start a run: `{ disease, mode?, approve? }` in (strict; mode is `fast` or `deep`, absent means deep), `{ runId, mode,
 * estimate_sha256, approved }` out. The estimate is written with the run; `approve: true` approves it in the same call,
 * otherwise POST /api/runs/{id}/approve does. Every later step sends the runId back.
 */
export async function POST(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  // Read through the bounded reader: the cap limits memory, not only parsing.
  const text = await readRouteBody(req, BODY_BYTES_MAX).catch(() => "")
  const parsed = Buffer.byteLength(text) <= BODY_BYTES_MAX ? CreateBody.safeParse(parseJson(text)) : undefined
  const disease = parsed?.success ? parsed.data.disease.trim() : ""
  if (!parsed?.success || !disease || disease.length > MAX_DISEASE_LENGTH) {
    return NextResponse.json(
      { error: `disease is required (1 to ${MAX_DISEASE_LENGTH} characters); the body may hold only disease, mode (fast or deep) and approve (true or false), at most ${BODY_BYTES_MAX} bytes` },
      { status: 400 }
    )
  }
  const mode = parsed.data.mode ?? DEFAULT_RUN_MODE
  const estimate = estimateRun(mode)
  if (estimate.expected_total_microusd > estimate.ceilings.microusdMax || estimate.expected_total_tokens > estimate.ceilings.tokensMax) {
    return NextResponse.json({ error: "estimate_exceeds_ceiling" }, { status: 422 })
  }

  try {
    const db = getDb()
    const limit = maxRunsPerDay()
    // shortcut: check then insert, so two requests at once can pass together; fine for a per-user daily cap.
    if ((await countRecentRuns(db, user.userId, new Date(Date.now() - DAY_MS))) >= limit) {
      return NextResponse.json(
        { error: `Daily run limit reached (${limit} runs in 24 hours). Try again later.` },
        { status: 429 }
      )
    }
    const approve = parsed.data.approve === true
    const { runId, estimateSha256 } = await createRunRecord(db, user.userId, disease, llmModel(), { mode, approve })
    return NextResponse.json({ runId, mode, estimate_sha256: estimateSha256, approved: approve }, { status: 201 })
  } catch (error) {
    return unavailable(error)
  }
}

/** The caller's runs, newest first. */
export async function GET() {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    return NextResponse.json({ runs: await listRuns(getDb(), user.userId) })
  } catch (error) {
    return unavailable(error)
  }
}
