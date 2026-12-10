import { NextResponse } from "next/server"
import { requireUser } from "@/lib/auth"
import { appendChat, claimRunCall, saveForRun } from "@/lib/runs"
import { queryPrompt } from "@/lib/llm"
import { errorPayload, RunStoppedError } from "@/lib/retry"
import { reportError, traced } from "@/lib/observability"

export const maxDuration = 60

// OWASP LLM10 (unbounded consumption): bound what reaches the model. A question is a sentence or a
// pasted abstract; the page's context (top 10 results, proteins, 2,000 characters of review) is about 5,000.
const MAX_QUESTION_CHARS = 4_000
const MAX_CONTEXT_CHARS = 20_000

async function handlePost(req: Request) {
  const user = await requireUser()
  if (user instanceof Response) return user

  try {
    const { question, context, runId } = (await req.json()) as {
      runId?: unknown
      question: string
      context: {
        disease?: string
        proteins?: string[]
        dockingResults?: {
          name: string
          /** GNINA CNN pose score, 0 to 1. */
          poseScore?: number
          protein: string
          mechanism: string
        }[]
        reviewSummary?: string
      }
    }

    if (!question) {
      return NextResponse.json(
        { error: "question is required" },
        { status: 400 }
      )
    }
    if (typeof question !== "string" || question.length > MAX_QUESTION_CHARS) {
      return NextResponse.json({ error: "A question can be at most 4,000 characters." }, { status: 400 })
    }
    if (JSON.stringify(context ?? {}).length > MAX_CONTEXT_CHARS) {
      return NextResponse.json({ error: "The chat context is over 20,000 characters." }, { status: 400 })
    }

    // Spends one call of the caller's run before any paid work (lib/runs.ts).
    const run = await claimRunCall(user.userId, runId, "chat")
    if (run instanceof Response) return run

    let contextStr = ""
    if (context.disease) {
      contextStr += `Disease: ${context.disease}\n`
    }
    if (context.proteins?.length) {
      contextStr += `Protein targets: ${context.proteins.join(", ")}\n`
    }
    if (context.dockingResults?.length) {
      contextStr += `\nTop docking results (pose score: GNINA CNN, 0 to 1; not a probability that the drug works):\n`
      for (const r of context.dockingResults) {
        // A page loaded before the rename still sends `confidence`: leave the score out rather than guess.
        const score = typeof r.poseScore === "number" ? `pose score ${r.poseScore.toFixed(2)}` : "no pose score"
        contextStr += `- ${r.name}: ${score} against ${r.protein} (${r.mechanism})\n`
      }
    }
    if (context.reviewSummary) {
      contextStr += `\nLiterature review excerpt:\n${context.reviewSummary}\n`
    }

    const answer = await queryPrompt("chat/answer", {
      context_block: contextStr ? `Context:\n${contextStr}\n\n` : "",
      question,
    }, { maxTotalMs: 50_000 })

    const saved = await saveForRun(user.userId, run.runId, (db, id) =>
      appendChat(db, id, [
        { role: "user", content: question },
        { role: "assistant", content: answer },
      ])
    )
    return NextResponse.json({ answer, ...(saved ? { warnings: [saved] } : {}) })
  } catch (error) {
    if (!(error instanceof RunStoppedError)) reportError("chat", error)
    const { status, body } = errorPayload(error)
    return NextResponse.json(body, { status })
  }
}

export const POST = traced("chat", handlePost)
