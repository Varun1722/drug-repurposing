import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { readDossierExport } from "@/lib/dossier-export"
import { isRunId } from "@/lib/runs"

export const maxDuration = 30

type Context = { params: Promise<{ id: string; revision: string }> }

const notFound = () => NextResponse.json({ error: "Run not found." }, { status: 404 })

/** One stored dossier revision, its bytes verbatim after the hash, schema and rebuild checks. Postgres only. */
export async function GET(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id, revision } = await params
  if (!isRunId(id) || !/^[1-9]\d{0,8}$/.test(revision)) return notFound()
  try {
    const stored = await readDossierExport(getDb(), user.userId, id, Number(revision))
    if (stored === null) return notFound()
    return new Response(stored.body, {
      headers: { "content-type": "application/json; charset=utf-8", "x-content-sha256": stored.bodySha256 },
    })
  } catch (error) {
    console.error("[runs] database error:", error)
    return NextResponse.json({ error: "Run storage is unavailable." }, { status: 503 })
  }
}
