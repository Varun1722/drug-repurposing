import { useSyncExternalStore } from "react";
import { createResearchConversation, patchResearchRun } from "./conversation-store";
import { buildPlan, RESEARCH_FLOW, type ResearchPlan } from "./research-content";

/**
 * Planning state of a Scientific Report that has been sent but not yet
 * accepted (docs/specs/chat-research-flow.spec.md § 1–2). Module-level like
 * conversation-store: the planning screens live in place on `/chat`, and the
 * run timeline that starts on Accept keeps ticking across the navigation to
 * `/chat/[id]`. State objects are replaced, never mutated.
 */

export type PlanningPhase = "analyzing" | "questions" | "generating" | "plan" | "accepting";

export type Planning = {
  id: string;
  query: string;
  /** Ids from CHAT_APP.research (the composer pills at send time). */
  depth: string;
  autonomy: string;
  phase: PlanningPhase;
  /** Active question index. */
  step: number;
  answers: readonly string[];
  plan: ResearchPlan | null;
  feedback: string;
};

const QUESTION_COUNT = RESEARCH_FLOW.questions.length;

let state: Planning | null = null;
const listeners = new Set<() => void>();
let timers: ReturnType<typeof setTimeout>[] = [];

function emit(next: Planning | null) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePlanning(): Planning | null {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

function clearTimers() {
  timers.forEach(clearTimeout);
  timers = [];
}

/** Run `fn` after `ms`, but only while the same planning session is still current. */
function later(id: string, ms: number, fn: () => void) {
  timers.push(
    setTimeout(() => {
      if (state?.id === id) fn();
    }, ms),
  );
}

function patch(fn: (p: Planning) => Planning) {
  if (state) emit(fn(state));
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

/* ------------------------------------------------------------------ actions */

/** Send in Scientific Report mode: toast + locked composer, then the first question. */
export function startPlanning(query: string, depth: string, autonomy: string) {
  clearTimers();
  const id = newId();
  emit({
    id,
    query: query.trim(),
    depth,
    autonomy,
    phase: "analyzing",
    step: 0,
    answers: Array.from({ length: QUESTION_COUNT }, () => ""),
    plan: null,
    feedback: "",
  });
  later(id, RESEARCH_FLOW.timing.analyzeMs, () =>
    patch((p) => ({ ...p, phase: "questions", step: 0 })),
  );
}

export function setAnswer(step: number, text: string) {
  patch((p) => ({ ...p, answers: p.answers.map((a, i) => (i === step ? text : a)) }));
}

export function goToStep(step: number) {
  patch((p) => ({ ...p, step: Math.min(Math.max(step, 0), QUESTION_COUNT - 1) }));
}

function generatePlan(keepFeedback: boolean) {
  if (!state) return;
  const id = state.id;
  patch((p) => ({
    ...p,
    phase: "generating",
    plan: null,
    feedback: keepFeedback ? "" : p.feedback,
  }));
  later(id, RESEARCH_FLOW.timing.generateMs, () =>
    patch((p) => ({ ...p, phase: "plan", plan: buildPlan(p.query, p.answers) })),
  );
}

/** Last question answered/skipped → "Generating your research plan..." → plan review. */
export function continueToPlan() {
  if (state?.phase === "questions") generatePlan(false);
}

export function setFeedback(text: string) {
  patch((p) => ({ ...p, feedback: text }));
}

/** Enter in the feedback box: regenerate (the mock returns the same plan). */
export function submitFeedback() {
  if (state?.phase === "plan" && state.feedback.trim()) generatePlan(true);
}

/** Drive the failed-run timeline of a freshly created research chat. */
function startTimeline(convId: string) {
  const { timing, run } = RESEARCH_FLOW;
  const stages = run.stages.length;
  const lines = run.activity.length;
  const ticks = Math.floor(timing.runMs / timing.activityMs);

  for (let i = 1; i <= ticks; i++) {
    setTimeout(
      () =>
        patchResearchRun(convId, (r) =>
          r.status === "running"
            ? {
                ...r,
                activityIndex: i % lines,
                stage: Math.min(Math.floor((i * stages) / (ticks + 1)), stages - 1),
              }
            : r,
        ),
      i * timing.activityMs,
    );
  }
  setTimeout(
    () =>
      patchResearchRun(convId, (r) =>
        r.status === "running" ? { ...r, status: "failed", endedAt: Date.now() } : r,
      ),
    timing.runMs,
  );
}

/**
 * Accept: button turns to "Processing...", then the chat is created and opened.
 * `onAccepted(convId)` is where the caller navigates to `/chat/<id>`.
 */
export function acceptPlan(onAccepted: (convId: string) => void) {
  const current = state;
  if (!current || current.phase !== "plan" || !current.plan) return;
  const { id, plan, query, depth, autonomy } = current;
  patch((p) => ({ ...p, phase: "accepting" }));
  later(id, RESEARCH_FLOW.timing.acceptMs, () => {
    const convId = createResearchConversation({
      title: query,
      objective: plan.objective,
      tasks: plan.tasks.map((t) => ({ ...t })),
      depth,
      autonomy,
      cost: RESEARCH_FLOW.run.cost,
    });
    startTimeline(convId);
    clearTimers();
    emit(null);
    onAccepted(convId);
  });
}

/** "Skip planning": accept the default plan right away, from any planning screen. */
export function skipPlanning(onAccepted: (convId: string) => void) {
  const current = state;
  if (!current || current.phase === "analyzing" || current.phase === "accepting") return;
  clearTimers();
  const plan = buildPlan(current.query, current.answers);
  emit({ ...current, phase: "plan", plan });
  acceptPlan(onAccepted);
}

export function cancelPlanning() {
  clearTimers();
  emit(null);
}
