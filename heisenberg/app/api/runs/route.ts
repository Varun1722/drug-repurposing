import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { llmModel } from "@/lib/llm-provider"
import { compactError } from "@/lib/retry"
import { countRecentRuns, createRun, listRuns, maxRunsPerDay } from "@/lib/runs"

export const maxDuration = 30

const MAX_DISEASE_LENGTH = 200
const DAY_MS = 24 * 60 * 60 * 1000

// The database's own error text can name hosts, so the caller gets a fixed message and the log gets the cause.
function unavailable(error: unknown) {
  console.error("[runs] database error:", error, compactError(error))
  return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
}

/** Start a run: `{ disease }` in, `{ runId }` out. Every later step sends the runId back. */
export async function POST(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const body = (await req.json().catch(() => null)) as { disease?: unknown } | null
  const disease = typeof body?.disease === "string" ? body.disease.trim() : ""
  if (!disease || disease.length > MAX_DISEASE_LENGTH) {
    return NextResponse.json(
      { error: `disease is required (1 to ${MAX_DISEASE_LENGTH} characters)` },
      { status: 400 }
    )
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
    const runId = await createRun(db, user.userId, disease, llmModel())
    return NextResponse.json({ runId }, { status: 201 })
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
