import { sql } from "drizzle-orm"
import { assert, AssertionError } from "@/lib/assert"
import { requireUser } from "@/lib/auth"
import { canonicalJson, ManifestV1Schema, sha256 } from "@/lib/candidate-records"
import { getDb } from "@/lib/db"
import { getDossierRun } from "@/lib/dossier-records"
import { diseaseOfManifest } from "@/lib/dossier-run"
import { sendDossierRunEvent } from "@/lib/dossier-workflow"
import { GateBGuardError, requireRunPurpose } from "@/lib/gate-b-guard"
import { isRunId, storageUnavailable } from "@/lib/runs"

// Start and read the run's dossier run (slice 010c). Both answer at once: the work runs in the Inngest function
// "dossier-run" (/api/inngest), so closing the browser changes nothing.
export const maxDuration = 30

type Context = { params: Promise<{ id: string }> }

const refuse = (error: string, status: number) => Response.json({ error }, { status })
const notFound = () => refuse("Run not found.", 404)

interface RunFacts {
  plan: string
  approved: boolean
  cancelled: boolean
  stop_reason: string | null
  late: boolean
  manifests: { manifest: unknown; sha256: string }[] | null
  dossier_run_id: string | null
  /** Selected candidates of the dossier run with no review yet. */
  unreviewed: number
}

/**
 * POST: 202 `{ runId, state: "requested" }` once "dossier/run.requested" is sent for a run with no dossier run; 202
 * `{ runId, state: "resumed" }` once it is sent for a dossier run with a selected candidate not yet reviewed (each step
 * reuses what was saved, so a resume pays only for what is missing; the function skips an event while one runs); 200
 * `{ runId, dossierRunId, state: "complete" }` when every selected candidate has a review (no event). A resume passes
 * the same checks as a start. 404 not the caller's run; 409
 * `step_not_in_plan` (not a disease_dossier run), `run_cancelled`, `approval_required`, `candidates_not_saved`,
 * `selector_input_mismatch` (not one raw candidates manifest); 429 past its deadline or budget; 403 `held_out_disease`
 * (the Gate B guard; nothing is sent); 503 storage unavailable.
 */
export async function POST(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()
  const runId = id.toLowerCase()
  try {
    const result = await getDb().execute(sql`
      SELECT coalesce(r.estimate ->> 'plan', 'docking_first') AS plan,
        (r.approved_estimate_sha256 IS NOT NULL AND r.approved_estimate_sha256 = r.estimate_sha256) AS approved,
        r.cancelled_at IS NOT NULL AS cancelled, r.stop_reason, coalesce(r.deadline_at <= now(), false) AS late,
        (SELECT json_agg(json_build_object('manifest', m.manifest, 'sha256', m.manifest_sha256)) FROM run_manifests m WHERE m.run_id = r.id) AS manifests,
        (SELECT d.id FROM dossier_runs d WHERE d.run_id = r.id) AS dossier_run_id,
        (SELECT count(*)::int FROM dossier_runs d, jsonb_array_elements(d.dossier_run -> 'selection' -> 'selected') s
         WHERE d.run_id = r.id AND NOT EXISTS (SELECT 1 FROM dossier_reviews v WHERE v.run_id = r.id AND v.candidate_id = (s ->> 'candidate_id')::uuid)) AS unreviewed
      FROM runs r WHERE r.id = ${runId} AND r.owner_id = ${user.userId}`)
    const [run] = (result as unknown as { rows: RunFacts[] }).rows
    if (run === undefined) return notFound()
    if (run.plan !== "disease_dossier") return refuse("step_not_in_plan", 409)
    if (run.dossier_run_id !== null && Number(run.unreviewed) === 0) return Response.json({ runId, dossierRunId: run.dossier_run_id, state: "complete" }, { status: 200 })
    // claimRunCall's words and statuses (lib/runs.ts).
    if (run.cancelled) return refuse("run_cancelled", 409)
    if (!run.approved) return refuse("approval_required", 409)
    if (run.stop_reason === "deadline" || run.late) return refuse("This run has passed its time limit. Start a new run.", 429)
    if (run.stop_reason !== null) return refuse("This run has used its approved budget. Start a new run.", 429)
    const manifests = run.manifests ?? []
    if (manifests.length === 0) return refuse("candidates_not_saved", 409)
    const parsed = ManifestV1Schema.safeParse(manifests[0].manifest)
    assert(parsed.success && sha256(canonicalJson(manifests[0].manifest)) === manifests[0].sha256, "stored candidates manifest does not parse or its hash differs")
    if (manifests.length > 1 || parsed.data.request.variant !== "raw") return refuse("selector_input_mismatch", 409)
    const disease = parsed.data.envelope.disease === null ? null : diseaseOfManifest(parsed.data)
    if (disease === null) return refuse("selector_input_mismatch", 409)
    requireRunPurpose(disease, "product")
    await sendDossierRunEvent({ runId, ownerId: user.userId })
    return Response.json({ runId, state: run.dossier_run_id === null ? "requested" : "resumed" }, { status: 202 })
  } catch (error) {
    if (error instanceof GateBGuardError) return refuse("held_out_disease", 403)
    if (error instanceof AssertionError) throw error
    return storageUnavailable(error)
  }
}

/** The run's dossier run, reviews and edges, every pointer re-checked, from Postgres only. */
export async function GET(_req: Request, { params }: Context) {
  const user = await requireUser()
  if (user instanceof Response) return user

  const { id } = await params
  if (!isRunId(id)) return notFound()
  try {
    const dossier = await getDossierRun(getDb(), user.userId, id)
    if (dossier === null) return notFound()
    return Response.json(dossier)
  } catch (error) {
    // A stored record that fails its re-check is a bug, not an outage: surface it as a 500.
    if (error instanceof AssertionError) throw error
    return storageUnavailable(error)
  }
}
