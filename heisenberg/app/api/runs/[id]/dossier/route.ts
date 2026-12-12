import { requireUser } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { DOSSIER_EXPORT_V2_BYTES_MAX, exportDossier, type ExportOptionsV2 } from "@/lib/dossier-export"
import { DOSSIER_ENTRIES_PER_RUN_MAX, DossierError, getRunRegistry } from "@/lib/dossier-registry"
import { REDISTRIBUTABLE_LICENCES } from "@/lib/evidence-records"
import { GateBGuardError } from "@/lib/gate-b-guard"
import { isRunId } from "@/lib/runs"

// Viewing a run's dossier means exporting it (010c D5): this exports the run's current head as schema revision 2, the
// pattern of 009's revision route (owner, 404, 503) around exportDossier. The same pins and options return the same
// revision, so a repeated request writes nothing.
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

const refuse = (error: string, status: number) => Response.json({ error }, { status })

/**
 * POST: 200 `{ revision, exportId, asOfSeq, recordsAsOf, bodySha256, bodyBytes }` for the run's registry head under
 * every redistributable licence; then GET /research-center/runs/[id]/dossier/[revision]. 404 not the caller's run; 409
 * a concurrent save or export (retry); 422 a refused export (over a cap, a licence, a version), message as given; 403
 * `held_out_disease` (the Gate B guard, I5); 503 storage unavailable. Nothing is written on a refusal.
 */
export async function POST(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return refuse("Run not found.", 404)
  try {
    const entries = await getRunRegistry(getDb(), user.userId, id)
    if (entries === null) return refuse("Run not found.", 404)
    const options: ExportOptionsV2 = {
      schemaRevision: 2,
      asOfSeq: entries.length === 0 ? 0 : entries[entries.length - 1].seq,
      ordering: "v2",
      rights: { licences: [...REDISTRIBUTABLE_LICENCES] },
      bytesMax: DOSSIER_EXPORT_V2_BYTES_MAX,
      entriesMax: DOSSIER_ENTRIES_PER_RUN_MAX,
    }
    const exported = await exportDossier(getDb(), user.userId, id, options)
    if (exported === null) return refuse("Run not found.", 404)
    return Response.json(exported, { status: 200 })
  } catch (error) {
    if (error instanceof GateBGuardError) return refuse("held_out_disease", 403)
    // An entry appended since the head was read makes asOfSeq fall below it: a retry exports the new head.
    if (error instanceof DossierError) return refuse(error.message, error.kind === "conflict" || error.kind === "invalid" ? 409 : 422)
    console.error("[runs] database error:", error)
    return refuse("Run storage is unavailable.", 503)
  }
}
