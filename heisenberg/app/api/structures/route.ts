import { searchPdb, pickBestStructure, downloadPdb } from "@/lib/pdb"
import { requireUser } from "@/lib/auth"
import { claimRunCall, saveRunStep, withoutPdbText } from "@/lib/runs"
import { compoundResolver, stageResolver } from "@/lib/lookups"
import { linkDrugsToProteins, uniqueProteins } from "@/lib/protein-match"
import { errorPayload, toWarning, type FailureWarning, RunStoppedError } from "@/lib/retry"
import type { ReviewDrug, DockingTarget, DrugWithoutStructure, Ligand, Stage } from "@/lib/types"
import { reportError, traced } from "@/lib/observability"
import { assert } from "@/lib/assert"

export const maxDuration = 120

// Every protein and drug becomes RCSB, PubChem and ChEMBL lookups from this server's IP, and PubChem
// blocks a client that keeps exceeding 5 requests/s. Real reviews peaked at 31 proteins and 151 drugs.
const MAX_PROTEINS = 100
const MAX_DRUGS = 500
// The real fan-out: one drug may list every protein (docs/upstream-rate-limits.md). Real peak: 147.
const MAX_PAIRS = 1_000

async function handlePost(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const { proteins: requested, drugs, runId } = (await req.json()) as {
      runId?: unknown
      proteins: string[]
      drugs: ReviewDrug[]
    }

    if (!requested?.length) {
      return new Response(
        JSON.stringify({ error: "proteins array is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }
    if (requested.length > MAX_PROTEINS || (drugs?.length ?? 0) > MAX_DRUGS) {
      return Response.json(
        { error: `One structure lookup takes at most ${MAX_PROTEINS} proteins and ${MAX_DRUGS} drugs.` },
        { status: 400 }
      )
    }
    // A protein named twice is looked up once. Which drugs go to which protein comes from the review's
    // own listing (lib/protein-match.ts).
    const proteins = uniqueProteins(requested)
    if (proteins.length === 0) {
      return Response.json({ error: "proteins array is required" }, { status: 400 })
    }
    const links = linkDrugsToProteins(proteins, drugs ?? [])
    if (links.drugsByProtein.reduce((n, list) => n + list.length, 0) > MAX_PAIRS) {
      return Response.json({ error: `One structure lookup takes at most ${MAX_PAIRS.toLocaleString("en-US")} drug-protein pairs.` }, { status: 400 })
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "structures")
    if (run instanceof Response) return run

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        function send(data: object) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(data)}\n\n`)
          )
        }

        const targets: DockingTarget[] = []
        // External calls that failed even after retries. Each is sent as a
        // "warning" event as it happens, and all are repeated in "complete", so
        // the UI can tell "PubChem failed for these" from "PubChem has nothing".
        const warnings: FailureWarning[] = []
        function warn(error: unknown, target: string) {
          const warning = toWarning(error, target)
          warnings.push(warning)
          send({ type: "warning", warning })
        }

        // Drugs PubChem has no structure for, per protein (index as in `proteins`), so the saved list keeps
        // protein order whichever protein finishes first.
        const withoutStructure: DrugWithoutStructure[][] = proteins.map(() => [])

        // Each distinct drug is looked up once for the whole request, the shared cache first (one read for
        // all names), and stages in ChEMBL batches (docs/upstream-rate-limits.md). Each protein waits only
        // for its own drugs, so it streams as soon as they are done; PDB searches run meanwhile.
        const lookupCompound = compoundResolver()
        const lookupStagesOf = stageResolver()
        const cacheRead = lookupCompound.prefetch(links.drugsByProtein.flat().map((d) => d.drug))

        try {
          // Inside this try, so a broken invariant is reported and saved as a failed step.
          assert(links.drugsByProtein.length === proteins.length, "linkDrugsToProteins returned one drug list per protein")
          const pairs = links.drugsByProtein.reduce((n, list) => n + list.length, 0)
          assert(pairs <= MAX_PAIRS, `${pairs} drug-protein pairs passed the ${MAX_PAIRS} check`)
          send({
            type: "progress",
            message: `Processing ${proteins.length} protein targets in parallel...`,
          })

          // Process all proteins in parallel
          const proteinPromises = proteins.map(async (protein, pi) => {
            // --- PDB search + SMILES lookups run concurrently ---
            const pdbPromise = (async () => {
              send({
                type: "progress",
                message: `Searching PDB for ${protein}... (${pi + 1}/${proteins.length})`,
              })

              let pdbId: string | null = null
              let pdbContentB64: string | null = null

              // A failure here costs this protein its structure, not the whole run.
              try {
                let candidates = await searchPdb(protein)
                if (candidates.length === 0) {
                  const gene = protein.split(/\s+/)[0]
                  if (gene !== protein) {
                    candidates = await searchPdb(gene)
                  }
                }

                if (candidates.length > 0) {
                  const best = await pickBestStructure(candidates)
                  if (best) {
                    pdbId = best.pdbId
                    send({
                      type: "progress",
                      message: `Downloading PDB structure ${best.pdbId} for ${protein}...`,
                    })
                    pdbContentB64 = await downloadPdb(best.pdbId)
                  }
                }
              } catch (error) {
                warn(error, protein)
              }

              return { pdbId, pdbContentB64 }
            })()

            const smilesPromise = (async () => {
              const ligands: Ligand[] = []
              const drugsForProtein = links.drugsByProtein[pi]

              send({
                type: "progress",
                message:
                  drugsForProtein.length > 0
                    ? `Looking up SMILES for ${drugsForProtein.length} drugs targeting ${protein}...`
                    : `No drug found for ${protein}; it will not be docked.`,
              })

              await cacheRead
              const compounds = await Promise.all(drugsForProtein.map((d) => lookupCompound(d.drug)))
              const stages = await lookupStagesOf(
                compounds.flatMap((c) => ("value" in c && c.value?.inchiKey ? [c.value.inchiKey] : []))
              )
              for (const [i, drugInfo] of drugsForProtein.entries()) {
                const found = compounds[i]
                if ("error" in found) {
                  // The lookup failed (not "no such compound"): leave the drug out, but say so.
                  warn(found.error, `${protein}/${drugInfo.drug}`)
                  continue
                }
                const result = found.value
                if (!result?.smiles) {
                  withoutStructure[pi].push({ protein, drug: drugInfo.drug, reason: "no_structure" })
                  continue
                }
                // A ChEMBL failure costs the drug its stage, not its place in the run.
                let stage: Stage = "unknown"
                const staged = result.inchiKey ? stages.get(result.inchiKey) : undefined
                if (staged && "error" in staged) warn(staged.error, `${protein}/${drugInfo.drug}`)
                else if (staged) stage = staged.value

                ligands.push({
                  name: drugInfo.drug,
                  smiles: result.smiles,
                  mechanism: drugInfo.mechanism || "",
                  fdaStatus: drugInfo.fdaStatus || "Unknown",
                  source: `pubchem_cid_${result.cid}`,
                  stage,
                  category: drugInfo.category,
                })
              }

              return ligands
            })()

            // Run PDB and SMILES lookups concurrently
            const [pdbResult, ligands] = await Promise.all([pdbPromise, smilesPromise])

            const target: DockingTarget = {
              protein,
              pdbId: pdbResult.pdbId,
              pdbContentB64: pdbResult.pdbContentB64,
              ligands,
            }

            // Emit this target immediately
            send({
              type: "target",
              target,
              index: pi,
              total: proteins.length,
            })

            return target
          })

          const results = await Promise.allSettled(proteinPromises)
          for (let i = 0; i < results.length; i++) {
            const r = results[i]
            if (r.status === "fulfilled") {
              targets.push(r.value)
            } else {
              warn(r.reason, proteins[i])
            }
          }

          const drugsWithoutStructure = withoutStructure.flat()
          const saved = await saveRunStep(user.userId, run.runId, {
            step: "structures",
            output: {
              targets: withoutPdbText(targets),
              proteinsWithoutDrugs: links.proteinsWithoutDrugs,
              drugsWithoutProtein: links.drugsWithoutProtein,
              drugsWithoutStructure,
            },
            warnings,
          })
          if (saved) {
            warnings.push(saved)
            send({ type: "warning", warning: saved })
          }

          send({
            type: "complete",
            targets,
            warnings,
            proteinsWithoutDrugs: links.proteinsWithoutDrugs,
            drugsWithoutProtein: links.drugsWithoutProtein,
            drugsWithoutStructure,
          })
        } catch (err) {
          const message = err instanceof Error ? err.message : "Unknown error"
          // A cancel or a limit is a stop, not a failure: nothing is reported and no step is saved as failed.
          if (!(err instanceof RunStoppedError)) {
            reportError("structures", err)
            await saveRunStep(user.userId, run.runId, { step: "structures", status: "failed", error: message, warnings })
          }
          send({ type: "error", message })
        }

        controller.close()
      },
    })

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    })
  } catch (error) {
    const { status, body } = errorPayload(error)
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  }
}

export const POST = traced("structures", handlePost, { llm: false })
