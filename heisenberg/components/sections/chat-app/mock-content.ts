/**
 * Scripted replies for the conversation view. No model or search backend is
 * connected: Fast mode plays a short canned answer, Deep Research / Scientific
 * Report play a trace run (literature search → draft → agent) followed by a
 * longer markdown answer. Timings are compressed from the live capture
 * (docs/chat/authed/CONVERSATION-RECON.md § Timeline).
 */

/** The rotating label of the thinking row (live order; changes every 3.4s). */
export const THINKING_VERBS = [
  "Thinking...",
  "Calibrating...",
  "Postulating...",
  "Pipetting...",
  "Synthesizing...",
  "Cross-referencing...",
  "Hypothesizing...",
  "Sequencing...",
  "Titrating...",
] as const;
export const VERB_INTERVAL_MS = 3400;

export type PlanEvent = {
  /** ms after the trace starts. */
  at: number;
  op: "start" | "done" | "fail";
  id: string;
  label?: string;
  input?: string;
  output?: string;
};

export type RunPlan = {
  kind: "fast" | "reasoning";
  /** "Thinking..." row duration before anything else happens. */
  waitMs: number;
  events: readonly PlanEvent[];
  /** ms after the trace starts until the answer begins streaming. */
  traceEndMs: number;
  text: string;
};

/** A prompt starting with `/fail` makes the first attempt of its reply fail (retry succeeds). */
export function shouldFail(prompt: string): boolean {
  return /^\s*\/fail\b/i.test(prompt);
}
/** ms after the trace starts at which a failing reasoning run gives up. */
export const FAIL_TRACE_MS = 6000;
/** How long the "Reconnecting..." line shows after Retry. */
export const RECONNECT_MS = 2500;

function clean(prompt: string): string {
  const flat = prompt.replace(/^\s*\/fail\b/i, "").replace(/\s+/g, " ").replace(/[*`|_#]/g, "").trim();
  return flat.length > 140 ? `${flat.slice(0, 137)}...` : flat;
}

/** Title-length clip: whole words where possible, `...` when cut. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 12)).trimEnd()}...`;
}

const FAST = (q: string) => `This is a **mock response** from the HOUSE clone. No model is connected, so every question gets the same canned reply.

You asked: “${q}”

In the real product the answer streams in here as markdown. A few things it can contain:

- **Short paragraphs** set in a serif face
- **Bold** key terms and lists like this one
- Headings, tables and rules for longer answers (try Deep Research mode)

Switch the mode from the “+” menu to see the longer, multi-step version. To see the error state, start a message with **/fail**.`;

const REASONING = (q: string) => `# Mock research brief: ${clip(q, 60)}

## Executive Summary

This answer is **scripted**. The HOUSE clone has no model or search backend, but it plays the same sequence a long, reasoned reply goes through: a trace of tool calls, then the written answer.

Your question: “${q}”

---

### What the agent did

- **Searched** the literature index and the open web for relevant sources
- **Drafted** a summary from the strongest results
  - One search provider failed, so the agent fell back to another
  - The draft was cross-checked against the retrieved abstracts
- **Reviewed** the draft before answering

### How the modes compare

| Mode | Best when | Main trade-off |
|---|---|---|
| Fast | A quick factual answer is enough | No tool use, no sources |
| Deep Research | The question needs evidence from several sources | Takes longer, uses more credits |
| Scientific Report | You want a structured, citable write-up | Slowest to produce |

---

### Practical recommendation

- Start in **Fast** mode to frame the question
- Move to **Deep Research** once you know which evidence you need
- Ask for a **Scientific Report** when the result has to be shared

Everything on this page is placeholder text for layout purposes only.`;

export function buildRun(prompt: string, mode: string): RunPlan {
  const q = clean(prompt);
  if (mode === "Fast") {
    return { kind: "fast", waitMs: 4000, events: [], traceEndMs: 0, text: FAST(q) };
  }
  const query = `{"query":"${q.slice(0, 90)}"}`;
  return {
    kind: "reasoning",
    waitMs: 5000,
    traceEndMs: 10200,
    text: REASONING(q),
    events: [
      { at: 0, op: "start", id: "t1", label: "literature_search", input: query },
      { at: 500, op: "start", id: "t2", label: "search_internet", input: query },
      { at: 900, op: "start", id: "t3", label: "search_pubmed", input: query },
      {
        at: 1800,
        op: "fail",
        id: "t2",
        output: "The search provider returned no results. Falling back to the literature index.",
      },
      {
        at: 3800,
        op: "done",
        id: "t3",
        output:
          "Retrieved 12 abstracts matching the query. Ranked by relevance and recency; the top 5 were kept for drafting.",
      },
      { at: 4300, op: "start", id: "t4", label: "Literature draft", input: query },
      {
        at: 7000,
        op: "done",
        id: "t4",
        output:
          "Draft summary written from the 5 retained abstracts. Three consistent findings, one open question.",
      },
      { at: 7400, op: "start", id: "t5", label: "literature_agent", input: query },
      {
        at: 9400,
        op: "done",
        id: "t5",
        output: "Draft reviewed against the source abstracts. No unsupported claims flagged.",
      },
      {
        at: 9800,
        op: "done",
        id: "t1",
        output:
          "Literature search finished: 12 sources retrieved, 5 used. Handing the draft back to the orchestrator.",
      },
    ],
  };
}
