import { NextResponse } from "next/server"
import { z } from "zod/v4"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { isRunId } from "@/lib/runs"
import { readRouteBody } from "@/lib/stage1-routes"
import { approveRun } from "@/lib/spend"

export const maxDuration = 30

type Context = { params: Promise<{ id: string }> }

/** Bytes of request body read: a sha256 in a one-field object. */
const BODY_BYTES_MAX = 512
const ApproveBody = z.strictObject({ estimate_sha256: z.string().regex(/^[0-9a-f]{64}$/) })

const notFound = () => NextResponse.json({ error: "Run not found." }, { status: 404 })

/** Approve exactly the stored estimate: `{ estimate_sha256 }` must be its hash. Idempotent: a second call answers the same deadline. */
export async function POST(req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()
  // Read through the bounded reader: the cap limits memory, not only parsing.
  const text = await readRouteBody(req, BODY_BYTES_MAX).catch(() => "")
  let json: unknown = null
  try {
    json = JSON.parse(text)
  } catch {
    // Not JSON: refused below.
  }
  const body = Buffer.byteLength(text) <= BODY_BYTES_MAX ? ApproveBody.safeParse(json) : undefined
  if (!body?.success) {
    return NextResponse.json({ error: "send { estimate_sha256 }: the 64-character hash of the run's estimate" }, { status: 400 })
  }
  try {
    const { result, deadlineAt } = await approveRun(getDb(), user.userId, id, body.data.estimate_sha256)
    if (result === "not_found") return notFound()
    if (result === "estimate_mismatch") return NextResponse.json({ error: "estimate_mismatch" }, { status: 409 })
    return NextResponse.json({ runId: id, approved: true, approval_basis: "approve_route", deadline_at: deadlineAt })
  } catch (error) {
    console.error("[runs] database error:", error)
    return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
  }
}
