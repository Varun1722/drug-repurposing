import { useSyncExternalStore } from "react";
import type { RunStatus, RunSummary } from "@/lib/db-schema";
import type { SavedRun } from "@/lib/run-view";
import { listItemToConversation, savedRunToMessages, type RunListItem } from "./run-conversation";
import { targetAnswer, targetBackend } from "./target/target-backend";
import type { TargetResult } from "./target/target-types";
import {
  buildRun,
  FAIL_TRACE_MS,
  RECONNECT_MS,
  shouldFail,
  THINKING_VERBS,
  VERB_INTERVAL_MS,
  type PlanEvent,
} from "./mock-content";

/**
 * Client-side conversation store. Most chats are mock (below); conversations with a `run` are
 * saved runs, loaded from the runs API (docs/ui-integration-plan.md, slice 3). Module-level on purpose:
 * `/chat` → `/chat/[id]` is a client navigation, so a run started on one page
 * keeps streaming on the next. Finished chats persist in sessionStorage; a run
 * that was in flight when the page unloaded is finalized on hydrate.
 *
 * State objects are replaced, never mutated (useSyncExternalStore needs a new
 * snapshot identity per change).
 */

export type TraceStep = {
  id: string;
  label: string;
  status: "running" | "done" | "failed";
  input?: string;
  output?: string;
};

export type UserMessage = { id: string; role: "user"; text: string; fresh?: boolean };

export type AssistantMessage = {
  id: string;
  role: "assistant";
  /** Composer mode the reply was requested in (Fast / Deep Research / Scientific Report). */
  mode: string;
  kind: "fast" | "reasoning";
  status: "streaming" | "done" | "error";
  /** 0 for the first run; Retry increments it (the mock only fails attempt 0). */
  attempt: number;
  /** Retry in flight: the thinking row shows "Reconnecting..." above it. */
  reconnecting?: boolean;
  /** thinking = "Thinking..." row, starting-agent = one-off line, working = trace, answering = article. */
  phase: "thinking" | "starting-agent" | "working" | "answering";
  verbIndex: number;
  text: string;
  trace: readonly TraceStep[];
  traceStartedAt?: number;
  thoughtMs?: number;
  feedback?: "up" | "down";
  fresh?: boolean;
  /** Target Analysis reply: the `target-result` artifact the right-hand panel renders. */
  target?: TargetResult;
};

export type Message = UserMessage | AssistantMessage;

export type ResearchTask = { id: string; kind: "literature"; text: string };

/** A Scientific Report run (docs/specs/chat-research-flow.spec.md). The mock always ends `failed`. */
export type ResearchRun = {
  /** Ids from CHAT_APP.research (depth / autonomy pills at send time). */
  depth: string;
  autonomy: string;
  objective: string;
  tasks: readonly ResearchTask[];
  status: "running" | "failed";
  startedAt: number;
  endedAt?: number;
  /** 0..4 — the active stage icon of the running view. */
  stage: number;
  /** Index into RESEARCH_FLOW.run.activity. */
  activityIndex: number;
  cost: string;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  favorite: boolean;
  messages: readonly Message[];
  /** Present on Scientific Report chats: the page renders `ResearchView` instead of the message thread. */
  research?: ResearchRun;
  /** Present on MD simulation chats: the thread shows the `MdToolCard` for this prompt (docs/chat/authed/MD-RECON.md). */
  md?: { query: string };
  /**
   * Present when this conversation is a saved run (the runs API), not a mock chat. The list row
   * arrives first; the thread and results panel are built when the run is opened (`loaded`).
   */
  run?: { status: RunStatus; stage: string | null; summary: RunSummary; updatedAt: number; loaded: boolean; error?: string; saved?: SavedRun };
};

type State = {
  loaded: boolean;
  /** The run list has been fetched (or the fetch failed). An unknown id is only "unknown" after this. */
  runsLoaded: boolean;
  /** Newest first. */
  order: readonly string[];
  byId: Readonly<Record<string, Conversation>>;
};

const INITIAL: State = { loaded: false, runsLoaded: false, order: [], byId: {} };
const STORAGE_KEY = "house-chat-conversations-v1";

let state: State = INITIAL;
const listeners = new Set<() => void>();

function setState(next: State) {
  state = next;
  listeners.forEach((l) => l());
  persistSoon();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useConversationStore(): State {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}

export function useConversation(id: string): Conversation | undefined {
  return useConversationStore().byId[id];
}

/* ------------------------------------------------------------------ persistence */

let persistTimer: ReturnType<typeof setTimeout> | undefined;

function persistSoon() {
  if (typeof window === "undefined" || !state.loaded) return;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      const byId: Record<string, Conversation> = {};
      const order = state.order.filter((id) => !state.byId[id]?.run); // saved runs live in the database
      for (const id of order) {
        const c = state.byId[id];
        byId[id] = {
          ...c,
          // `fresh` only drives the enter animation; undefined is dropped by JSON.
          messages: c.messages.map((m) => ({ ...m, fresh: undefined })),
        };
      }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ order, byId }));
    } catch {
      /* storage unavailable or full — the chat simply won't survive a reload */
    }
  }, 250);
}

function finalize(m: Message): Message {
  if (m.role === "user" || m.status !== "streaming") return m;
  return {
    ...m,
    status: "done",
    phase: "answering",
    thoughtMs: m.thoughtMs ?? 0,
    trace: m.trace.map((s) => (s.status === "running" ? { ...s, status: "done" as const } : s)),
  };
}

/** Load finished chats from sessionStorage once, on the client. */
export function hydrateFromStorage() {
  if (typeof window === "undefined") return;
  if (state.loaded) {
    // Back in the app after a while (e.g. from another tab): pick up runs made in the meantime.
    if (state.runsLoaded && Date.now() - lastRunsFetch > RUNS_REFRESH_MS) void loadRuns();
    return;
  }
  let order: readonly string[] = state.order;
  let byId: Readonly<Record<string, Conversation>> = state.byId;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { order: string[]; byId: Record<string, Conversation> };
      const restored: Record<string, Conversation> = {};
      for (const id of parsed.order) {
        const c = parsed.byId[id];
        if (c) {
          restored[id] = {
            ...c,
            messages: c.messages.map(finalize),
            // A research run in flight when the page unloaded ends in its (only) end state.
            research:
              c.research?.status === "running"
                ? { ...c.research, status: "failed", endedAt: c.research.endedAt ?? Date.now() }
                : c.research,
          };
        }
      }
      // Anything created before hydrate wins over a stale stored copy.
      byId = { ...restored, ...byId };
      order = [...state.order, ...parsed.order.filter((id) => restored[id] && !state.byId[id])];
    }
  } catch {
    /* corrupt payload — start empty */
  }
  setState({ ...state, loaded: true, order, byId });
  void loadRuns();
}

/* ------------------------------------------------------------------ saved runs (runs API) */

let lastRunsFetch = 0;
const RUNS_REFRESH_MS = 15_000;

const byNewest = (byId: Readonly<Record<string, Conversation>>) => (a: string, b: string) => byId[b].createdAt - byId[a].createdAt;

/**
 * Fetch the user's runs and merge them into the list beside the mock chats. A run that was already
 * opened keeps its thread; its title, star and status are replaced by the list's newer values.
 * A failed fetch leaves the mock chats as they are, and still ends the "loading" state.
 */
export async function loadRuns(): Promise<void> {
  lastRunsFetch = Date.now();
  try {
    const res = await fetch("/api/runs");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { runs } = (await res.json()) as { runs: RunListItem[] };
    const byId: Record<string, Conversation> = {};
    for (const [id, c] of Object.entries(state.byId)) if (!c.run) byId[id] = c;
    for (const item of runs) {
      const fresh = listItemToConversation(item);
      const prev = state.byId[item.id];
      byId[item.id] = prev?.run ? { ...prev, title: fresh.title, favorite: fresh.favorite, run: { ...prev.run, status: item.status, stage: item.stage, summary: item.summary, updatedAt: Date.parse(item.updatedAt) } } : fresh;
    }
    const order = Object.keys(byId).sort(byNewest(byId));
    setState({ ...state, runsLoaded: true, order, byId });
  } catch (error) {
    console.error("[runs] could not load the run list:", error);
    setState({ ...state, runsLoaded: true });
  }
}

/** Put a run that was just started in this tab at the top of the list. Its thread is live (run-sessions.ts), so nothing is fetched for it. */
export function addRunConversation(item: { id: string; disease: string }) {
  const now = Date.now();
  const conversation: Conversation = {
    id: item.id,
    title: item.disease,
    createdAt: now,
    favorite: false,
    messages: [],
    run: { status: "running", stage: null, summary: {}, updatedAt: now, loaded: true },
  };
  setState({ ...state, order: [item.id, ...state.order.filter((o) => o !== item.id)], byId: { ...state.byId, [item.id]: conversation } });
}

const opening = new Set<string>();

/** Fetch one saved run in full and build its thread and results panel. `retry` clears an earlier error. */
export async function loadRunDetail(id: string, retry = false): Promise<void> {
  const c = state.byId[id];
  if (!c?.run || c.run.loaded || opening.has(id) || (c.run.error && !retry)) return;
  opening.add(id);
  if (c.run.error) patchConversation(id, (cur) => ({ ...cur, run: { ...cur.run!, error: undefined } }));
  try {
    const res = await fetch(`/api/runs/${id}`);
    if (res.status === 404) return removeLocal(id); // deleted elsewhere: the page sends the user back to /chat
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const saved = (await res.json()) as SavedRun;
    patchConversation(id, (cur) => ({ ...cur, messages: savedRunToMessages(saved), run: { ...cur.run!, loaded: true, error: undefined, saved } }));
  } catch (error) {
    console.error("[runs] could not load the run:", error);
    patchConversation(id, (cur) => ({ ...cur, run: { ...cur.run!, error: "Couldn't load this run." } }));
  } finally {
    opening.delete(id);
  }
}

async function patchRun(id: string, body: { title?: string; favorite?: boolean }) {
  const res = await fetch(`/api/runs/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

function removeLocal(id: string) {
  const byId = { ...state.byId };
  delete byId[id];
  setState({ ...state, order: state.order.filter((o) => o !== id), byId });
}

/* ------------------------------------------------------------------ helpers */

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  return m > 0 ? `${m}m ${total % 60}s` : `${total}s`;
}

/** A reply is streaming. An errored reply is not busy: the composer stays usable. */
export function isBusy(c: Conversation | undefined): boolean {
  const last = c?.messages[c.messages.length - 1];
  return !!last && last.role === "assistant" && last.status === "streaming";
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function patchConversation(id: string, fn: (c: Conversation) => Conversation) {
  const c = state.byId[id];
  if (!c) return;
  setState({ ...state, byId: { ...state.byId, [id]: fn(c) } });
}

function patchAssistant(
  convId: string,
  msgId: string,
  fn: (m: AssistantMessage) => AssistantMessage,
) {
  patchConversation(convId, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.id === msgId && m.role === "assistant" ? fn(m) : m)),
  }));
}

/* ------------------------------------------------------------------ mock runner */

const timers = new Map<string, ReturnType<typeof setTimeout>[]>();

function later(msgId: string, ms: number, fn: () => void) {
  const t = setTimeout(fn, ms);
  const list = timers.get(msgId);
  if (list) list.push(t);
  else timers.set(msgId, [t]);
}

function cancelRun(msgId: string) {
  timers.get(msgId)?.forEach(clearTimeout);
  timers.delete(msgId);
}

function applyEvent(trace: readonly TraceStep[], e: PlanEvent): readonly TraceStep[] {
  if (e.op === "start") {
    return [...trace, { id: e.id, label: e.label ?? e.id, status: "running", input: e.input }];
  }
  return trace.map((s) =>
    s.id === e.id ? { ...s, status: e.op === "fail" ? "failed" : "done", output: e.output } : s,
  );
}

const CHARS_PER_TICK = 24;
const TICK_MS = 30;

function failMessage(convId: string, msgId: string) {
  patchAssistant(convId, msgId, (m) => ({ ...m, status: "error", reconnecting: false }));
  timers.delete(msgId);
}

function startRun(convId: string, msgId: string, prompt: string, mode: string, attempt = 0) {
  const plan = buildRun(prompt, mode);
  const fail = attempt === 0 && shouldFail(prompt);

  // Rotating thinking label (only while the row is showing).
  for (let at = VERB_INTERVAL_MS; at < plan.waitMs; at += VERB_INTERVAL_MS) {
    later(msgId, at, () =>
      patchAssistant(convId, msgId, (m) =>
        m.phase === "thinking"
          ? { ...m, verbIndex: (m.verbIndex + 1) % THINKING_VERBS.length }
          : m,
      ),
    );
  }

  let answerAt = plan.waitMs;
  if (plan.kind === "reasoning") {
    const traceAt = plan.waitMs + 400 + 1200;
    later(msgId, plan.waitMs, () =>
      patchAssistant(convId, msgId, (m) => ({ ...m, phase: "starting-agent" })),
    );
    later(msgId, plan.waitMs + 400, () =>
      patchAssistant(convId, msgId, (m) => ({ ...m, phase: "thinking", verbIndex: 0 })),
    );
    later(msgId, traceAt, () =>
      patchAssistant(convId, msgId, (m) => ({
        ...m,
        phase: "working",
        traceStartedAt: Date.now(),
      })),
    );
    for (const e of plan.events) {
      if (fail && e.at >= FAIL_TRACE_MS) continue;
      later(msgId, traceAt + e.at, () =>
        patchAssistant(convId, msgId, (m) => ({ ...m, trace: applyEvent(m.trace, e) })),
      );
    }
    if (fail) {
      later(msgId, traceAt + FAIL_TRACE_MS, () => failMessage(convId, msgId));
      return;
    }
    answerAt = traceAt + plan.traceEndMs;
    later(msgId, answerAt, () =>
      patchAssistant(convId, msgId, (m) => ({
        ...m,
        phase: "answering",
        thoughtMs: Date.now() - (m.traceStartedAt ?? Date.now()),
      })),
    );
  } else {
    if (fail) {
      later(msgId, plan.waitMs, () => failMessage(convId, msgId));
      return;
    }
    later(msgId, answerAt, () =>
      patchAssistant(convId, msgId, (m) => ({ ...m, phase: "answering" })),
    );
  }

  const ticks = Math.ceil(plan.text.length / CHARS_PER_TICK);
  for (let i = 1; i <= ticks; i++) {
    const last = i === ticks;
    later(msgId, answerAt + 80 + i * TICK_MS, () => {
      patchAssistant(convId, msgId, (m) => ({
        ...m,
        text: plan.text.slice(0, i * CHARS_PER_TICK),
        status: last ? "done" : "streaming",
      }));
      if (last) timers.delete(msgId);
    });
  }
}

function makeAssistant(mode: string): AssistantMessage {
  return {
    id: newId(),
    role: "assistant",
    mode,
    kind: mode === "Fast" ? "fast" : "reasoning",
    status: "streaming",
    attempt: 0,
    phase: "thinking",
    verbIndex: 0,
    text: "",
    trace: [],
    fresh: true,
  };
}

/* ------------------------------------------------------------------ actions */

export function createConversation(text: string, mode: string): string {
  const id = newId();
  const user: UserMessage = { id: newId(), role: "user", text, fresh: true };
  const assistant = makeAssistant(mode);
  const conv: Conversation = {
    id,
    title: text.trim(),
    createdAt: Date.now(),
    favorite: false,
    messages: [user, assistant],
  };
  setState({ ...state, order: [id, ...state.order], byId: { ...state.byId, [id]: conv } });
  startRun(id, assistant.id, text, mode);
  return id;
}

/**
 * New Target Analysis chat (docs/chat/authed/TARGET-ANALYSIS-RECON.md): one `target`
 * trace step runs while the backend resolves the query, then the one-line answer
 * arrives with the result artifact, which opens the panel.
 */
export function createTargetConversation(query: string): string {
  const id = newId();
  const startedAt = Date.now();
  const assistant: AssistantMessage = {
    ...makeAssistant("Fast"),
    phase: "working",
    traceStartedAt: startedAt,
    trace: [{ id: "target", label: "target", status: "running", input: query }],
  };
  const conv: Conversation = {
    id,
    title: query.trim(),
    createdAt: startedAt,
    favorite: false,
    messages: [{ id: newId(), role: "user", text: query, fresh: true }, assistant],
  };
  setState({ ...state, order: [id, ...state.order], byId: { ...state.byId, [id]: conv } });
  targetBackend
    .analyze(query)
    .then((result) => {
      const answer = targetAnswer(result);
      patchAssistant(id, assistant.id, (m) => ({
        ...m,
        phase: "answering",
        status: "done",
        text: answer,
        target: result,
        thoughtMs: Date.now() - startedAt,
        trace: m.trace.map((s) => ({ ...s, status: "done" as const, output: answer })),
      }));
    })
    .catch(() => failMessage(id, assistant.id));
  return id;
}

/**
 * New MD simulation chat. Like the source, sending with the MD tool selected
 * starts nothing: the chat has no messages and shows the run card, with the
 * prompt as its subtitle.
 */
export function createMdConversation(query: string): string {
  const id = newId();
  const conv: Conversation = {
    id,
    title: query.trim(),
    createdAt: Date.now(),
    favorite: false,
    messages: [],
    md: { query: query.trim() },
  };
  setState({ ...state, order: [id, ...state.order], byId: { ...state.byId, [id]: conv } });
  return id;
}

/**
 * New Scientific Report chat, created when the plan is accepted. Its one
 * message is the plan objective (the source shows the objective, not the raw
 * query, as the user bubble). The run timeline is driven by research-store.
 */
export function createResearchConversation(init: {
  title: string;
  objective: string;
  tasks: readonly ResearchTask[];
  depth: string;
  autonomy: string;
  cost: string;
}): string {
  const id = newId();
  const now = Date.now();
  const conv: Conversation = {
    id,
    title: init.title.trim(),
    createdAt: now,
    favorite: false,
    messages: [{ id: newId(), role: "user", text: init.objective, fresh: true }],
    research: {
      depth: init.depth,
      autonomy: init.autonomy,
      objective: init.objective,
      tasks: init.tasks,
      status: "running",
      startedAt: now,
      stage: 0,
      activityIndex: 0,
      cost: init.cost,
    },
  };
  setState({ ...state, order: [id, ...state.order], byId: { ...state.byId, [id]: conv } });
  return id;
}

export function patchResearchRun(id: string, fn: (r: ResearchRun) => ResearchRun) {
  patchConversation(id, (c) => (c.research ? { ...c, research: fn(c.research) } : c));
}

export function sendMessage(convId: string, text: string, mode: string) {
  const c = state.byId[convId];
  if (!c || isBusy(c)) return;
  const user: UserMessage = { id: newId(), role: "user", text, fresh: true };
  const assistant = makeAssistant(mode);
  patchConversation(convId, (cur) => ({ ...cur, messages: [...cur.messages, user, assistant] }));
  startRun(convId, assistant.id, text, mode);
}

export function regenerate(convId: string) {
  const c = state.byId[convId];
  if (!c || c.run || isBusy(c)) return;
  const lastIdx = c.messages.length - 1;
  const last = c.messages[lastIdx];
  const prompt = c.messages[lastIdx - 1];
  if (!last || last.role !== "assistant" || !prompt || prompt.role !== "user") return;
  cancelRun(last.id);
  const assistant = makeAssistant(last.mode);
  patchConversation(convId, (cur) => ({
    ...cur,
    messages: [...cur.messages.slice(0, lastIdx), assistant],
  }));
  startRun(convId, assistant.id, prompt.text, last.mode);
}

/** Retry a failed reply in place: "Reconnecting..." for a moment, then the run again (it succeeds). */
export function retryAssistant(convId: string, msgId: string) {
  const c = state.byId[convId];
  if (!c || isBusy(c)) return;
  const idx = c.messages.findIndex((m) => m.id === msgId);
  const msg = c.messages[idx];
  const prompt = c.messages[idx - 1];
  if (!msg || msg.role !== "assistant" || msg.status !== "error") return;
  if (!prompt || prompt.role !== "user") return;
  cancelRun(msgId);
  const attempt = (msg.attempt ?? 0) + 1;
  patchAssistant(convId, msgId, (m) => ({
    ...m,
    status: "streaming",
    attempt,
    phase: "thinking",
    verbIndex: 0,
    text: "",
    trace: [],
    traceStartedAt: undefined,
    thoughtMs: undefined,
    feedback: undefined,
    reconnecting: true,
  }));
  later(msgId, RECONNECT_MS, () =>
    patchAssistant(convId, msgId, (m) => ({ ...m, reconnecting: false })),
  );
  startRun(convId, msgId, prompt.text, msg.mode, attempt);
}

export function renameConversation(convId: string, title: string) {
  const next = title.trim();
  if (!next) return;
  const prev = state.byId[convId];
  patchConversation(convId, (c) => ({ ...c, title: next }));
  // A saved run is renamed on the server; if that fails the old title comes back.
  if (prev?.run) {
    patchRun(convId, { title: next }).catch((error) => {
      console.error("[runs] rename failed:", error);
      patchConversation(convId, (c) => ({ ...c, title: prev.title }));
    });
  }
}

export function deleteConversation(convId: string) {
  const c = state.byId[convId];
  if (!c) return;
  if (c.run) {
    // Gone at once; if the server refuses, the run comes back where it was.
    removeLocal(convId);
    fetch(`/api/runs/${convId}`, { method: "DELETE" })
      .then((res) => {
        if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
      })
      .catch((error) => {
        console.error("[runs] delete failed:", error);
        const byId = { ...state.byId, [convId]: c };
        setState({ ...state, byId, order: Object.keys(byId).sort(byNewest(byId)) });
      });
    return;
  }
  for (const m of c.messages) if (m.role === "assistant") cancelRun(m.id);
  const byId = { ...state.byId };
  delete byId[convId];
  setState({ ...state, order: state.order.filter((id) => id !== convId), byId });
}

export function toggleFavorite(convId: string) {
  const prev = state.byId[convId];
  if (!prev) return;
  const next = !prev.favorite;
  patchConversation(convId, (c) => ({ ...c, favorite: next }));
  if (prev.run) {
    patchRun(convId, { favorite: next }).catch((error) => {
      console.error("[runs] favourite failed:", error);
      patchConversation(convId, (c) => ({ ...c, favorite: prev.favorite }));
    });
  }
}

export function setFeedback(convId: string, msgId: string, feedback: "up" | "down") {
  patchAssistant(convId, msgId, (m) => ({
    ...m,
    feedback: m.feedback === feedback ? undefined : feedback,
  }));
}
