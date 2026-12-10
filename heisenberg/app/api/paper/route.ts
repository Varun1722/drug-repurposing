import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { claimRunCall, saveRunStep } from "@/lib/runs"
import { queryPrompt } from "@/lib/llm"
import { promptVersions } from "@/lib/prompts"
import { errorPayload, routeBudget, RunStoppedError } from "@/lib/retry"
import { reportError, traced } from "@/lib/observability"

export const maxDuration = 300

async function handlePost(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const { reviewMd, resultsMd, runId } = (await req.json()) as {
      runId?: unknown
      reviewMd: string
      resultsMd: string
    }

    if (!reviewMd || !resultsMd) {
      return NextResponse.json(
        { error: "reviewMd and resultsMd are required" },
        { status: 400 }
      )
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "paper")
    if (run instanceof Response) return run

    // The four calls share one deadline, so retries cannot outlast maxDuration.
    const budget = routeBudget(285_000)
    const abstract = await queryPrompt("paper/abstract", {
      review_text: reviewMd.slice(0, 3000),
      results_text: resultsMd.slice(0, 3000),
    }, { maxTotalMs: budget() })
    const introduction = await queryPrompt("paper/introduction", {
      sections: reviewMd.slice(0, 5000),
    }, { maxTotalMs: budget() })
    const mergedResults = await queryPrompt("paper/results", {
      results_text: resultsMd,
    }, { maxTotalMs: budget() })
    const conclusion = await queryPrompt("paper/conclusion_from_full_text", {
      review_text: reviewMd.slice(0, 2000),
      results_text: resultsMd.slice(0, 2000),
    }, { maxTotalMs: budget() })

    // Assemble final paper
    const paperMd =
      `# Drug Repurposing Analysis\n\n` +
      `## Abstract\n\n${abstract}\n\n` +
      `---\n\n` +
      `## 1. Introduction and Background\n\n${introduction}\n\n` +
      `---\n\n` +
      `## 2. Results\n\n${mergedResults}\n\n` +
      `---\n\n` +
      `## 3. Conclusion\n\n${conclusion}\n`

    const versions = promptVersions([
      "paper/abstract",
      "paper/introduction",
      "paper/results",
      "paper/conclusion_from_full_text",
    ])
    const saved = await saveRunStep(user.userId, run.runId, {
      step: "paper",
      output: { paperMd },
      promptVersions: versions,
    })
    return NextResponse.json({ paperMd, promptVersions: versions, ...(saved ? { warnings: [saved] } : {}) })
  } catch (error) {
    if (!(error instanceof RunStoppedError)) reportError("paper", error)
    const { status, body } = errorPayload(error)
    return NextResponse.json(body, { status })
  }
}

export const POST = traced("paper", handlePost)
