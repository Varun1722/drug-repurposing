import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { deleteRun, getRunDetail, isRunId, updateRun, type RunPatch } from "@/lib/runs"

export const maxDuration = 30

type Context = { params: Promise<{ id: string }> }

const MAX_TITLE_LENGTH = 200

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

/** Rename or star a run: `{ title?: string | null, favorite?: boolean }`. A null title shows the disease again. */
export async function PATCH(req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()

  const body = (await req.json().catch(() => null)) as { title?: unknown; favorite?: unknown } | null
  const patch: RunPatch = {}
  if (body?.title === null) patch.title = null
  else if (typeof body?.title === "string") {
    const title = body.title.trim()
    if (!title || title.length > MAX_TITLE_LENGTH) {
      return NextResponse.json({ error: `title must be 1 to ${MAX_TITLE_LENGTH} characters` }, { status: 400 })
    }
    patch.title = title
  } else if (body?.title !== undefined) {
    return NextResponse.json({ error: "title must be a string or null" }, { status: 400 })
  }
  if (typeof body?.favorite === "boolean") patch.favorite = body.favorite
  else if (body?.favorite !== undefined) return NextResponse.json({ error: "favorite must be true or false" }, { status: 400 })
  if (patch.title === undefined && patch.favorite === undefined) {
    return NextResponse.json({ error: "send a title or favorite to change" }, { status: 400 })
  }

  try {
    return (await updateRun(getDb(), user.userId, id, patch)) ? new Response(null, { status: 204 }) : notFound()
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
