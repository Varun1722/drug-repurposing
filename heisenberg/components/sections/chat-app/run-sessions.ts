import { useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { MAX_DOCKING_ROUND } from "@/lib/rounds";
import { errorMessageFrom } from "@/lib/warnings";
import { addRunConversation, loadRuns } from "./conversation-store";
import type { ResultsPanelProps } from "./results";
import { RunSession, type SessionState } from "./run-session";

/**
 * The live runs of this browser tab. Module-level on purpose, like the conversation store: `/chat`
 * to `/chat/[id]` is a client navigation, so a run started on one page keeps going on the next.
 * Reloading the tab drops them (the run is then shown as a saved run that did not finish).
 */

const sessions = new Map<string, RunSession>();
const listeners = new Set<() => void>();
const subscribeRegistry = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const noSubscribe = () => () => {};

/** The longest disease the runs API accepts (app/api/runs/route.ts). */
export const MAX_DISEASE_LENGTH = 200;

/**
 * Create the saved run, put it in the sidebar, and start the pipeline in the background. Resolves
 * with the run id as soon as the run exists, so the page can open it. Rejects with a message the
 * user can read (limit reached, storage unavailable, too long).
 */
export async function startDiseaseRun(disease: string): Promise<string> {
  const text = disease.trim();
  if (!text) throw new Error("Enter a disease or condition.");
  if (text.length > MAX_DISEASE_LENGTH) throw new Error(`Name the disease or condition in under ${MAX_DISEASE_LENGTH} characters.`);

  const res = await apiFetch("/api/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disease: text, approve: true }) });
  if (!res.ok) {
    throw new Error(res.status === 429 ? await errorMessageFrom(res, "Daily run limit reached.") : "The run could not start: run storage is unavailable. Try again in a minute.");
  }
  const { runId } = (await res.json()) as { runId: string };

  const session = new RunSession(runId, text);
  sessions.set(runId, session);
  listeners.forEach((l) => l());
  addRunConversation({ id: runId, disease: text });
  // When it ends, refresh the list so the sidebar and Research Center show how it ended.
  void session.start().finally(() => void loadRuns());
  return runId;
}

/** The live run with this id, and its current state; undefined for a run that is only saved. */
export function useRunSession(id: string): { session: RunSession; state: SessionState } | undefined {
  const session = useSyncExternalStore(subscribeRegistry, () => sessions.get(id), () => undefined);
  const state = useSyncExternalStore(session ? session.subscribe : noSubscribe, session ? session.getSnapshot : () => undefined, () => undefined);
  return session && state ? { session, state } : undefined;
}

/** The results panel for a live run: its state in, its actions out. */
export function sessionToPanelProps(session: RunSession, state: SessionState, extra: { onViewReport?: () => void } = {}): ResultsPanelProps {
  return {
    phase: state.phase,
    round: state.round,
    maxRounds: MAX_DOCKING_ROUND,
    subtitle: state.disease,
    proteins: state.proteins,
    drugs: state.drugs,
    excluded: state.excluded,
    warnings: state.fatal ? [state.fatal, ...state.warnings] : state.warnings,
    metrics: state.metrics,
    dockStatuses: state.dockStatuses,
    selectedDrugIds: state.selected,
    decision: state.decision,
    hasReport: state.hasReport,
    reportGenerating: state.reportGenerating,
    onToggleDrug: session.toggleDrug,
    onSelectAll: session.selectAll,
    onDeselectAll: session.deselectAll,
    onRunDocking: session.runDocking,
    onSearchSimilar: session.searchSimilar,
    onApproveExpansion: session.approveExpansion,
    onSkipExpansion: session.skipExpansion,
    onGenerateReport: session.generateReport,
    onViewReport: extra.onViewReport,
  };
}
