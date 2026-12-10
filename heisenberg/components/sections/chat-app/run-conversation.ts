import type { Drug } from "@/lib/display-types";
import type { RunStatus, RunSummary } from "@/lib/db-schema";
import { MAX_DOCKING_ROUND } from "@/lib/rounds";
import { describeDrugsWithoutStructure, runToView, type SavedRun } from "@/lib/run-view";
import { readDockSettings } from "@/lib/dock-settings";
import { readSummary } from "@/lib/saved-scores";
import type { DockingResult } from "@/lib/types";
import type { AssistantMessage, Conversation, Message, TraceStep } from "./conversation-store";
import type { DockMetrics, DockStatus, ResultsPanelProps } from "./results";

/**
 * Turns saved runs (the runs API) into what the chat app shows: a sidebar conversation from a list
 * row, and a thread plus results panel from a full saved run. Pure, so the rules are testable; the
 * store (conversation-store.ts) does the fetching.
 */

/** One row of GET /api/runs. */
export type RunListItem = {
  id: string;
  disease: string;
  title: string | null;
  favorite: boolean;
  status: RunStatus;
  stage: string | null;
  summary: RunSummary;
  createdAt: string;
  updatedAt: string;
};

/** The sidebar shows the user's title, or the disease until they rename the run. */
export const runTitle = (r: { title: string | null; disease: string }) => r.title ?? r.disease;

export function listItemToConversation(item: RunListItem): Conversation {
  return {
    id: item.id,
    title: runTitle(item),
    createdAt: Date.parse(item.createdAt),
    favorite: item.favorite,
    messages: [],
    run: { status: item.status, stage: item.stage, summary: readSummary(item.summary), updatedAt: Date.parse(item.updatedAt), loaded: false },
  };
}

/**
 * How a saved run reads in the Research Center. A run still marked "running" is shown as running
 * only while it was touched recently: the pipeline is driven from the browser, so a closed tab
 * leaves a run "running" for ever, and that is reported as stopped instead.
 */
export const STALE_RUN_MS = 60 * 60 * 1000;
export function runProgress(run: { status: RunStatus; updatedAt: number }, now: number): "running" | "completed" | "error" | "cancelled" {
  if (run.status === "done") return "completed";
  if (run.status === "failed") return "error";
  if (run.status === "cancelled") return "cancelled";
  return now - run.updatedAt < STALE_RUN_MS ? "running" : "cancelled";
}

/* ------------------------------------------------------------------ thread */

const STEP_LABEL: Record<string, string> = {
  review: "Literature review",
  structures: "Protein structures",
  analyze: "Reading the docking results",
  expand: "Widening the search",
  report: "Results report",
  paper: "Research paper",
};

type Output = Record<string, unknown> | null | undefined;
const count = (v: unknown) => (Array.isArray(v) ? v.length : undefined);
const plural = (n: number | undefined, word: string) => (n === undefined ? undefined : `${n} ${word}${n === 1 ? "" : "s"}`);

function summarize(step: string, o: Output): string | undefined {
  switch (step) {
    case "review":
      return [plural(count(o?.proteins), "protein"), plural(count(o?.drugs), "drug"), plural(o?.papersAnalyzed as number | undefined, "paper")]
        .filter(Boolean)
        .join(", ");
    case "structures":
      return plural(count(o?.targets), "target") && `${plural(count(o?.targets), "target")} with structures`;
    case "analyze":
      return typeof o?.hypothesis === "string" ? o.hypothesis : undefined;
    case "expand":
      return plural(count(o?.newTargets), "target") && `${plural(count(o?.newTargets), "new target")}`;
    default:
      return undefined;
  }
}

function traceOf(saved: SavedRun): TraceStep[] {
  const trace: TraceStep[] = saved.steps.map((s) => ({
    id: `${s.step}-${s.round}`,
    label: s.round > 1 ? `${STEP_LABEL[s.step] ?? s.step} (round ${s.round})` : (STEP_LABEL[s.step] ?? s.step),
    status: s.status === "done" ? "done" : "failed",
    output: s.status === "done" ? summarize(s.step, s.output as Output) : (s.error ?? "No reason was saved."),
  }));
  if (saved.dockingResults.length > 0) {
    const rounds = Math.max(...saved.dockingResults.map((r) => r.round));
    const docking: TraceStep = {
      id: "docking",
      label: "Docking",
      status: "done",
      output: `${plural(saved.dockingResults.length, "drug–protein pair")}, ${plural(rounds, "round")}`,
    };
    // Docking has no step row of its own; it sits after the structures and before the first reasoning step.
    const at = trace.findIndex((t) => /^(analyze|expand|report|paper)-/.test(t.id));
    trace.splice(at === -1 ? trace.length : at, 0, docking);
  }
  return trace;
}

const NOT_FINISHED = "_This run did not finish. The steps it completed are listed above, and the results it reached are in the panel._";

/** The thread of a saved run: the disease asked about, one answer built from the saved steps, then any follow-up chat. */
export function savedRunToMessages(saved: SavedRun): Message[] {
  const view = runToView(saved);
  const document = view.paperMd || view.resultsMd || view.reviewMd;
  const notes: string[] = [];
  if (view.status === "failed" && !document) notes.push("_This run failed before it produced a review._");
  else if (view.status === "running") notes.push(NOT_FINISHED);
  for (const f of view.failedSteps) notes.push(`_${STEP_LABEL[f.step] ?? f.step} failed: ${f.error}_`);
  const withoutStructure = describeDrugsWithoutStructure(view.drugsWithoutStructure);
  if (withoutStructure) notes.push(withoutStructure);

  const answer: AssistantMessage = {
    id: `${saved.run.id}-answer`,
    role: "assistant",
    mode: "Saved run",
    kind: "reasoning",
    status: "done",
    attempt: 0,
    phase: "answering",
    verbIndex: 0,
    text: [document, ...notes].filter(Boolean).join("\n\n"),
    trace: traceOf(saved),
  };

  const chat: Message[] = saved.chat
    .filter((m) => m.role !== "system")
    .map((m): Message =>
      m.role === "user"
        ? { id: m.id, role: "user", text: m.content }
        : { id: m.id, role: "assistant", mode: "Saved run", kind: "fast", status: "done", attempt: 0, phase: "answering", verbIndex: 0, text: m.content, trace: [] },
    );

  return [{ id: `${saved.run.id}-question`, role: "user", text: saved.run.disease }, answer, ...chat];
}

/* ------------------------------------------------------------------ results panel */

const SAVED_LABEL: Record<RunStatus, string> = {
  done: "Saved run (finished)",
  failed: "Saved run (failed)",
  running: "Saved run (not finished)",
  cancelled: "Saved run (cancelled)",
};

/** A drug's docking numbers come from its best result: the table has one row per drug name. */
export function dockMetricsByDrug(
  drugs: readonly Drug[],
  results: readonly Pick<DockingResult, "name" | "poseScore" | "vinaAffinity" | "settings">[],
): { metrics: Record<string, DockMetrics>; statuses: Record<string, DockStatus> } {
  const best = new Map<string, DockMetrics>();
  for (const r of results) {
    const key = r.name.toLowerCase();
    const cur = best.get(key);
    if (!cur || r.poseScore > cur.poseScore) best.set(key, { poseScore: r.poseScore, vinaAffinity: r.vinaAffinity, settings: readDockSettings(r.settings) });
  }
  const metrics: Record<string, DockMetrics> = {};
  const statuses: Record<string, DockStatus> = {};
  for (const d of drugs) {
    const m = best.get(d.name.toLowerCase());
    if (m) {
      metrics[d.id] = m;
      statuses[d.id] = "complete";
    }
  }
  return { metrics, statuses };
}

/** Read-only results panel props for a saved run. */
export function savedRunToPanelProps(saved: SavedRun): ResultsPanelProps {
  const view = runToView(saved);
  const { metrics, statuses: dockStatuses } = dockMetricsByDrug(view.drugs, view.dockingResults);
  return {
    phase: view.dockingResults.length > 0 ? "complete" : "ready",
    round: view.round,
    maxRounds: MAX_DOCKING_ROUND,
    subtitle: view.disease,
    proteins: view.proteins,
    drugs: view.drugs,
    warnings: view.failedSteps.map((f) => `${STEP_LABEL[f.step] ?? f.step} failed: ${f.error}`),
    metrics,
    dockStatuses,
    selectedDrugIds: new Set<string>(),
    savedRun: { label: SAVED_LABEL[view.status] },
    hasReport: false,
    reportGenerating: false,
  };
}
