import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { claimRunCall, saveRunStep } from "@/lib/runs"
import { queryPrompt } from "@/lib/llm"
import { promptVersions } from "@/lib/prompts"
import { errorPayload, routeBudget, RunStoppedError } from "@/lib/retry"
import { readDockingResults, type WorkerResult } from "@/lib/saved-scores"
import { STAGE_LABELS, groupForReport } from "@/lib/stage"
import type { DockingResult, DockingTarget } from "@/lib/types"
import { reportError, traced } from "@/lib/observability"

export const maxDuration = 180

const CATEGORY_TABLE_HEADER =
  "| Rank | Compound | Pose score | Mechanism | Stage (ChEMBL) | Source |\n" +
  "|------|----------|------------|-----------|------------|--------|\n"

/**
 * Per-protein ranked tables for one compound category, in the layout the
 * report/* prompts expect.
 */
function formatCategoryBlock(
  results: DockingResult[],
  targets: DockingTarget[]
): string {
  const blocks: string[] = []
  for (const target of targets) {
    const compounds = results
      .filter((r) => (r.proteinTarget || "unknown") === target.protein)
      .sort((a, b) => b.poseScore - a.poseScore)
    if (compounds.length === 0) continue
    const header =
      `### Protein: ${target.protein}  (PDB: ${target.pdbId || "N/A"})\n` +
      `- Compounds in this category: ${compounds.length}\n`
    const rows = compounds
      .map(
        (c, i) =>
          `| ${i + 1} | ${c.name.slice(0, 80)} | ${c.poseScore.toFixed(4)} ` +
          `| ${(c.mechanism || "").slice(0, 60)} | ${STAGE_LABELS[c.stage ?? "unknown"]} ` +
          `| ${c.source || ""} |\n`
      )
      .join("")
    blocks.push(header + CATEGORY_TABLE_HEADER + rows)
  }
  return blocks.length > 0 ? blocks.join("\n") : "(none)"
}

function toTitleCase(text: string): string {
  return text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
}

async function handlePost(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const { disease, allResults: sentResults, targets, runId } = (await req.json()) as {
      runId?: unknown
      disease: string
      allResults?: WorkerResult[]
      targets: DockingTarget[]
    }
    // A page opened before the score rename still sends the old names (lib/saved-scores.ts).
    const allResults = readDockingResults(sentResults ?? [])

    if (!disease || !allResults.length) {
      return NextResponse.json(
        { error: "disease and allResults are required" },
        { status: 400 }
      )
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "report")
    if (run instanceof Response) return run

    // Build overview per target
    const resultsByProtein: Record<string, DockingResult[]> = {}
    for (const r of allResults) {
      const prot = r.proteinTarget || "unknown"
      if (!resultsByProtein[prot]) resultsByProtein[prot] = []
      resultsByProtein[prot].push(r)
    }

    // Sort each target's results
    for (const prot of Object.keys(resultsByProtein)) {
      resultsByProtein[prot].sort(
        (a, b) => b.poseScore - a.poseScore
      )
    }

    // Four blocks; withdrawn and unknown-stage compounds are set aside, not candidates (lib/stage.ts).
    const classified = groupForReport(allResults)

    // Build overview text
    let overviewText = `## Docking Overview\n\n`
    overviewText += `- Disease: ${disease}\n`
    overviewText += `- Total compounds docked: ${allResults.length}\n`
    overviewText += `- Protein targets: ${targets.map((t) => t.protein).join(", ")}\n`
    overviewText += `- Pose score: GNINA CNN pose score, 0 to 1, of the best pose generated for each drug and protein. It rates the docked pose, not whether the drug works.\n`
    overviewText += `- Stage: development stage from ChEMBL. "Approved" means approved by at least one regulator in any country, not necessarily for ${disease}. "Unknown" means ChEMBL has no usable answer, which says nothing about how much the compound has been tested. Withdrawn and unknown-stage compounds are not repurposing candidates, whatever their pose score.\n\n`

    for (const target of targets) {
      const results = resultsByProtein[target.protein] || []
      overviewText += `### ${target.protein} (PDB: ${target.pdbId || "N/A"})\n\n`
      overviewText += `| Rank | Drug | Pose score | Stage (ChEMBL) | Mechanism |\n`
      overviewText += `|------|------|-------|------------|------------|\n`
      for (const [i, r] of results.slice(0, 15).entries()) {
        overviewText += `| ${i + 1} | ${r.name} | ${r.poseScore.toFixed(4)} | ${STAGE_LABELS[r.stage ?? "unknown"]} | ${r.mechanism.slice(0, 60)} |\n`
      }
      overviewText += "\n"
    }

    const disease_purposed = formatCategoryBlock(classified.disease_purposed, targets)
    const repurposing = formatCategoryBlock(classified.repurposing, targets)
    const not_approved = formatCategoryBlock(classified.not_approved, targets)
    const set_aside = formatCategoryBlock(classified.set_aside, targets)

    // The three calls share one deadline, so retries cannot outlast maxDuration.
    const budget = routeBudget(170_000)
    const methodology = await queryPrompt("report/methodology", {
      disease,
      overview: overviewText,
    }, { maxTotalMs: budget() })
    const results = await queryPrompt("report/results", {
      disease,
      disease_title: toTitleCase(disease),
      overview: overviewText,
      disease_purposed,
      repurposing,
      not_approved,
      set_aside,
    }, { maxTotalMs: budget() })
    const conclusion = await queryPrompt("report/conclusion", {
      disease,
      overview: overviewText,
      repurposing,
    }, { maxTotalMs: budget() })

    const resultsMd =
      `# Results: Drug Repurposing Analysis for ${disease}\n\n` +
      `## Methodology\n\n${methodology}\n\n` +
      `## Results\n\n${results}\n\n` +
      `## Conclusion\n\n${conclusion}\n`

    const versions = promptVersions(["report/methodology", "report/results", "report/conclusion"])
    const saved = await saveRunStep(user.userId, run.runId, {
      step: "report",
      output: { resultsMd },
      promptVersions: versions,
    })
    return NextResponse.json({ resultsMd, promptVersions: versions, ...(saved ? { warnings: [saved] } : {}) })
  } catch (error) {
    if (!(error instanceof RunStoppedError)) reportError("report", error)
    const { status, body } = errorPayload(error)
    return NextResponse.json(body, { status })
  }
}

export const POST = traced("report", handlePost)
