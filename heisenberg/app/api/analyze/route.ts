import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { claimRunCall, saveRunStep } from "@/lib/runs"
import { queryPromptStructured, LLMOutputError } from "@/lib/llm"
import { ReasoningDecisionSchema } from "@/lib/llm-schemas"
import { errorPayload, RunStoppedError } from "@/lib/retry"
import { MAX_DOCKING_ROUND, mayExpandAfter } from "@/lib/rounds"
import { readDockingResults, type WorkerResult } from "@/lib/saved-scores"
import type { ReasoningDecision } from "@/lib/types"
import { reportError, traced } from "@/lib/observability"

export const maxDuration = 60

async function handlePost(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const {
      disease,
      dockingResults: sentResults,
      round,
      hypotheses = [],
      expansionHistory = [],
      runId,
    } = (await req.json()) as {
      runId?: unknown
      disease: string
      dockingResults?: WorkerResult[]
      round: number
      hypotheses?: string[]
      expansionHistory?: { round: number; action: string; rationale: string }[]
    }
    // A page opened before the score rename still sends the old names (lib/saved-scores.ts).
    const dockingResults = readDockingResults(sentResults ?? [])

    if (!disease || !dockingResults.length) {
      return NextResponse.json(
        { error: "disease and dockingResults are required" },
        { status: 400 }
      )
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "analyze")
    if (run instanceof Response) return run

    const respond = async (decision: ReasoningDecision) => {
      const saved = await saveRunStep(user.userId, run.runId, { step: "analyze", round, output: decision })
      return NextResponse.json(saved ? { ...decision, warnings: [saved] } : decision)
    }

    // At the limit there is nothing to decide, so do not ask the model.
    if (!mayExpandAfter(round)) {
      const decision: ReasoningDecision = {
        action: "proceed",
        rationale: "Max rounds reached, proceeding to synthesis.",
        hypothesis: "",
      }
      return await respond(decision)
    }

    // Build top 30 summary
    const topResults = [...dockingResults]
      .sort((a, b) => b.poseScore - a.poseScore)
      .slice(0, 30)
      .map((r) => ({
        name: r.name,
        pose_score: Math.round(r.poseScore * 10000) / 10000,
        mechanism: (r.mechanism || "").slice(0, 100),
        fda_status: (r.fdaStatus || "").slice(0, 60),
        protein: r.proteinTarget || "",
        source: r.source || "",
        round: r.round || 1,
      }))

    let decision: ReasoningDecision
    try {
      const parsed = await queryPromptStructured(
        "analysis/reasoning_decision",
        {
          disease,
          round,
          max_round: MAX_DOCKING_ROUND,
          hypotheses: JSON.stringify(hypotheses),
          expansion_history: JSON.stringify(expansionHistory),
          top_results: JSON.stringify(topResults, null, 2),
        },
        ReasoningDecisionSchema,
        // Leave headroom under maxDuration so a stuck call fails with a clean
        // error instead of the platform killing the request.
        { maxTotalMs: 50_000 }
      )
      decision = {
        action: parsed.action,
        rationale: parsed.rationale,
        hypothesis: parsed.hypothesis,
      }
      if (parsed.action === "expand_3d_similar") {
        decision.seedCids = parsed.seed_cids ?? []
      }
      if (parsed.action === "expand_class") {
        decision.drugClass = parsed.drug_class ?? ""
        decision.drugNames = parsed.drug_names ?? []
      }
    } catch (error) {
      if (!(error instanceof LLMOutputError)) throw error
      // The reply was unusable (refusal, truncation, ...). Don't expand on a
      // guess, and say why in the rationale so it shows up in the history.
      reportError("analyze", error, { level: "warning" })
      decision = {
        action: "proceed",
        rationale: `(Reasoning step produced no usable result: ${error.kind}. Proceeding to synthesis.)`,
        hypothesis: "",
      }
    }

    return await respond(decision)
  } catch (error) {
    if (!(error instanceof RunStoppedError)) reportError("analyze", error)
    const { status, body } = errorPayload(error)
    return NextResponse.json(body, { status })
  }
}

export const POST = traced("analyze", handlePost)
