import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { deleteRun, getRunDetail, isRunId } from "@/lib/runs"

export const maxDuration = 30

type Context = { params: Promise<{ id: string }> }

const notFound = () => NextResponse.json({ error: "Run not found." }, { status: 404 })

// A run that is not the caller's is "not found", the same answer as one that does not exist.

/** One run with its steps, docking results and chat. */
export async function GET(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()
  try {
    const detail = await getRunDetail(getDb(), user.userId, id)
    return detail ? NextResponse.json(detail) : notFound()
  } catch (error) {
    console.error("[runs] database error:", error)
    return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()
  try {
    return (await deleteRun(getDb(), user.userId, id)) ? new Response(null, { status: 204 }) : notFound()
  } catch (error) {
    console.error("[runs] database error:", error)
    return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
  }
}
