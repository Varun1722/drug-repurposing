import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { claimRunCall, saveRunStep, withoutPdbText } from "@/lib/runs"
import { queryPromptStructured, LLMOutputError } from "@/lib/llm"
import { llmProvider } from "@/lib/llm-provider"
import { DrugNameListSchema } from "@/lib/llm-schemas"
import { resolveCompounds, resolveStages, type Lookup } from "@/lib/lookups"
import { search3dSimilar } from "@/lib/pubchem"
import { readDockingResults, type WorkerResult } from "@/lib/saved-scores"
import type { ReasoningDecision, DockingTarget, Ligand, Stage } from "@/lib/types"
import { shortenDrugName } from "@/lib/types"
import { errorPayload, toWarning, type FailureWarning, RunStoppedError } from "@/lib/retry"
import { reportError, traced } from "@/lib/observability"

export const maxDuration = 120

async function handlePost(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const {
      decision,
      proteins,
      existingTargets,
      allDockingResults: sentResults = [],
      runId,
      round = 1,
    } = (await req.json()) as {
      runId?: unknown
      round?: number
      decision: ReasoningDecision
      proteins: string[]
      existingTargets: DockingTarget[]
      allDockingResults?: WorkerResult[]
    }
    // A page opened before the score rename still sends the old names (lib/saved-scores.ts).
    const allDockingResults = readDockingResults(sentResults)

    if (!decision || !proteins?.length) {
      return NextResponse.json(
        { error: "decision and proteins are required" },
        { status: 400 }
      )
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "expand")
    if (run instanceof Response) return run

    const newLigandsByProtein: Record<string, Ligand[]> = {}
    // PubChem calls that failed (after retries). An empty result with warnings
    // means "the search failed", not "nothing similar exists"; the UI says which.
    const warnings: FailureWarning[] = []

    // Stages come from ChEMBL in batches, the shared cache first (docs/upstream-rate-limits.md). A failure
    // costs the compound its stage, not its place in the run, and is reported like the PubChem ones.
    function stageFrom(stages: Map<string, Lookup<Stage>>, inchiKey: string, target: string): Stage {
      const found = inchiKey ? stages.get(inchiKey) : undefined
      if (!found) return "unknown"
      if ("error" in found) {
        warnings.push(toWarning(found.error, target))
        return "unknown"
      }
      return found.value
    }

    if (decision.action === "expand_3d_similar") {
      const seedCids = decision.seedCids || []

      // Fallback: extract CIDs from top docking results
      if (seedCids.length === 0 && allDockingResults.length > 0) {
        const sorted = [...allDockingResults].sort(
          (a, b) => b.poseScore - a.poseScore
        )
        for (const r of sorted) {
          const src = r.source || ""
          if (src.startsWith("pubchem_cid_")) {
            const cid = parseInt(src.split("_").pop() || "", 10)
            if (!isNaN(cid)) seedCids.push(cid)
          }
          if (seedCids.length >= 5) break
        }
      }

      // Search all seed CIDs in parallel
      const similarResults = await Promise.allSettled(seedCids.map((cid) => search3dSimilar(cid, 20)))
      const stages = await resolveStages(
        similarResults.flatMap((r) => (r.status === "fulfilled" ? r.value.map((c) => c.inchiKey).filter(Boolean) : []))
      )

      for (let i = 0; i < seedCids.length; i++) {
        const r = similarResults[i]
        if (r.status !== "fulfilled") {
          warnings.push(toWarning(r.reason, `CID ${seedCids[i]}`))
          continue
        }
        const cid = seedCids[i]
        for (const c of r.value) {
          if (!c.smiles) continue
          const stage = stageFrom(stages, c.inchiKey, `CID ${c.cid}`)
          const lig: Ligand = {
            name: shortenDrugName(c.iupacName, c.cid),
            smiles: c.smiles,
            mechanism: `3D-similar to CID ${cid} (ST≥0.80, CT≥0.50)`,
            fdaStatus: "Unknown — requires verification",
            source: `pubchem_3dsim_cid_${c.cid}_from_${cid}`,
            stage,
          }
          for (const protein of proteins) {
            if (!newLigandsByProtein[protein]) newLigandsByProtein[protein] = []
            newLigandsByProtein[protein].push(lig)
          }
        }
      }
    } else if (decision.action === "expand_class") {
      let drugNames = decision.drugNames || []

      // If no drug names provided, ask the LLM
      if (drugNames.length === 0 && decision.drugClass) {
        try {
          const parsed = await queryPromptStructured(
            "analysis/class_expansion",
            {
              drug_class: decision.drugClass,
              proteins: proteins.join(", "),
              exclude:
                allDockingResults
                  .slice(0, 20)
                  .map((r) => r.name)
                  .join(", ") || "(none)",
            },
            DrugNameListSchema,
            { maxTotalMs: 100_000 }
          )
          drugNames = parsed.drug_names
        } catch (error) {
          if (!(error instanceof LLMOutputError)) throw error
          // No names -> no new ligands -> the route returns an empty
          // newTargets list; the warning tells the UI why.
          reportError("expand", error, { level: "warning" })
          warnings.push({ source: llmProvider(), kind: error.kind, message: `Drug-name reply unusable: ${error.message}` })
        }
      }

      // Each name once, the shared cache first; then their stages in one ChEMBL batch.
      const compounds = await resolveCompounds(drugNames)
      const stages = await resolveStages(
        [...compounds.values()].flatMap((c) => ("value" in c && c.value?.inchiKey ? [c.value.inchiKey] : []))
      )

      for (const drugName of drugNames) {
        const found = compounds.get(drugName)
        if (!found) continue
        if ("error" in found) {
          warnings.push(toWarning(found.error, drugName))
          continue
        }
        const result = found.value
        if (!result?.smiles) continue
        const stage = result.inchiKey ? stageFrom(stages, result.inchiKey, drugName) : "unknown"

        const lig: Ligand = {
          name: drugName,
          smiles: result.smiles,
          mechanism: `Class expansion: ${decision.drugClass || "unknown"}`,
          fdaStatus: "Named as approved by the model; not verified",
          source: `pubchem_cid_${result.cid}`,
          stage,
        }
        for (const protein of proteins) {
          if (!newLigandsByProtein[protein]) newLigandsByProtein[protein] = []
          newLigandsByProtein[protein].push(lig)
        }
      }
    }

    // Build new targets for docking (only with new ligands, reusing PDB data)
    const newTargets: DockingTarget[] = []

    for (const protein of proteins) {
      const newLigands = newLigandsByProtein[protein] || []
      if (newLigands.length === 0) continue

      // Deduplicate against existing ligands
      const existing = existingTargets.find((t) => t.protein === protein)
      const existingSmiles = new Set(
        (existing?.ligands || []).map((l) => l.smiles)
      )
      const uniqueLigands = newLigands.filter(
        (l) => !existingSmiles.has(l.smiles)
      )

      if (uniqueLigands.length === 0) continue

      newTargets.push({
        protein,
        pdbId: existing?.pdbId || null,
        pdbContentB64: existing?.pdbContentB64 || null,
        ligands: uniqueLigands,
      })
    }

    const saved = await saveRunStep(user.userId, run.runId, {
      step: "expand",
      round,
      output: { decision, newTargets: withoutPdbText(newTargets), warnings },
    })
    if (saved) warnings.push(saved)

    return NextResponse.json({ newTargets, warnings })
  } catch (error) {
    if (!(error instanceof RunStoppedError)) reportError("expand", error)
    const { status, body } = errorPayload(error)
    return NextResponse.json(body, { status })
  }
}

export const POST = traced("expand", handlePost)
