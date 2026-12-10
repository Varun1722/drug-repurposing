import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { isRunId } from "@/lib/runs"
import { getRunBudget } from "@/lib/spend"

export const maxDuration = 30

type Context = { params: Promise<{ id: string }> }

/** The partial result: the stop, the estimate and its approval, each stage's state, and actual against estimated spend. Postgres only. */
export async function GET(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return NextResponse.json({ error: "Run not found." }, { status: 404 })
  try {
    const budget = await getRunBudget(getDb(), user.userId, id)
    return budget ? NextResponse.json(budget) : NextResponse.json({ error: "Run not found." }, { status: 404 })
  } catch (error) {
    console.error("[runs] database error:", error)
    return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
  }
}
