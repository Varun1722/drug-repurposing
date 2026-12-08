import { apiFetch } from "@/lib/api-fetch";
import { chunkDockTargets, dockInBatches } from "@/lib/dock-batches";
import { pollDockJobUntilDone } from "@/lib/dock-polling";
import type { Drug, Protein } from "@/lib/display-types";
import { describeNotDocked } from "@/lib/protein-match";
import type { FailureWarning } from "@/lib/retry";
import { expansionDrugs, seedCids } from "@/lib/run-expansion";
import { describeDrugsWithoutStructure, dockableDrugs, dockingResultToDisplay, mergeDuplicateDrugs, mergeTargets, reviewDrugToDisplay, reviewProteinsToDisplay } from "@/lib/run-view";
import { mayExpandAfter } from "@/lib/rounds";
import { StreamError, readSSEStream } from "@/lib/sse";
import { attachStages } from "@/lib/stage";
import type { DockingResult, DockingTarget, DrugWithoutStructure, ReasoningDecision, ReviewDrug } from "@/lib/types";
import { describeSaveFailure, describeWarnings, errorMessageFrom } from "@/lib/warnings";
import { readDockSettings } from "@/lib/dock-settings";
import type { AssistantMessage, Message } from "./conversation-store";
import type { DockMetrics, DockStatus, ResultsPhase } from "./results";
import { dockMetricsByDrug } from "./run-conversation";

/**
 * One live research run, driven from the browser: the literature review, the structure lookup,
 * docking rounds, the reasoning step with its expansion approval, the report and follow-up
 * questions. Kept out of React so it can be tested against a fake network and survive navigating
 * between pages.
 *
 * The UI reads `getSnapshot()` (a new object on every change) and calls the action methods. The
 * results panel and the thread are both drawn from the snapshot, so they cannot disagree.
 *
 * Differences from the original page, on purpose: an expansion always counts as a new docking round
 * (the original only did when the AI proposed it, so a "search similar" round was docked under the
 * old number), and after an expansion only the new compounds are selected (the original also kept
 * the top five selected, which docked them a second time).
 *
 * Like the original, a run lives in the browser tab: closing it stops the run, and it is then
 * shown as a saved run that did not finish. Moving this to a server-side workflow is roadmap item 2.
 */

export interface SessionState {
  runId: string;
  disease: string;
  phase: ResultsPhase;
  /** The run could not go on (the review or the structure lookup failed). */
  fatal: string | null;
  /** The current docking round, 1-based. */
  round: number;
  proteins: Protein[] | null;
  drugs: Drug[] | null;
  /** Names of review drugs left out because no structure was found. */
  excluded: string[];
  warnings: string[];
  selected: ReadonlySet<string>;
  dockStatuses: Record<string, DockStatus>;
  metrics: Record<string, DockMetrics>;
  decision: ReasoningDecision | null;
  hasReport: boolean;
  reportGenerating: boolean;
  /** A follow-up question is waiting for its answer. */
  asking: boolean;
  messages: readonly Message[];
}

export interface SessionDeps {
  /** Pause between docking status checks. Tests pass an instant one. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const MODE = "Drug Repurposing";
const POST = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const message = (error: unknown) => (error instanceof Error ? error.message : "Unknown error");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export class RunSession {
  private state: SessionState;
  private listeners = new Set<() => void>();
  private seq = 0;
  private busy = false;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  // What the later steps need and the snapshot does not carry.
  private proteinNames: string[] = [];
  private targets: DockingTarget[] = [];
  private allResults: DockingResult[] = [];
  private hypotheses: string[] = [];
  private expansionHistory: { round: number; action: string; rationale: string }[] = [];
  private reviewMd = "";
  private resultsMd = "";

  constructor(
    readonly runId: string,
    readonly disease: string,
    deps: SessionDeps = {},
  ) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = deps.now ?? Date.now;
    this.state = {
      runId,
      disease,
      phase: "loading",
      fatal: null,
      round: 1,
      proteins: null,
      drugs: null,
      excluded: [],
      warnings: [],
      selected: new Set(),
      dockStatuses: {},
      metrics: {},
      decision: null,
      hasReport: false,
      reportGenerating: false,
      asking: false,
      messages: [{ id: `${runId}-q`, role: "user", text: disease }],
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.state;

  private set(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /* ------------------------------------------------------------------ thread */

  private addMessage(m: Message) {
    this.set({ messages: [...this.state.messages, m] });
  }

  private patchAssistant(id: string, fn: (m: AssistantMessage) => AssistantMessage) {
    this.set({ messages: this.state.messages.map((m) => (m.id === id && m.role === "assistant" ? fn(m) : m)) });
  }

  /** A reply that streams its steps (the thread's trace deck) until `finishTurn`. */
  private newTurn(): string {
    const id = `${this.runId}-a${++this.seq}`;
    this.addMessage({
      id,
      role: "assistant",
      mode: MODE,
      kind: "reasoning",
      status: "streaming",
      attempt: 0,
      phase: "working",
      verbIndex: 0,
      text: "",
      trace: [],
      traceStartedAt: this.now(),
    });
    return id;
  }

  private stepStart(turn: string, id: string, label: string) {
    this.patchAssistant(turn, (m) => ({ ...m, trace: [...m.trace, { id, label, status: "running" }] }));
  }
  private stepNote(turn: string, id: string, output: string) {
    this.patchAssistant(turn, (m) => ({ ...m, trace: m.trace.map((s) => (s.id === id ? { ...s, output } : s)) }));
  }
  private stepEnd(turn: string, id: string, status: "done" | "failed", output?: string) {
    this.patchAssistant(turn, (m) => ({
      ...m,
      trace: m.trace.map((s) => (s.id === id ? { ...s, status, output: output ?? s.output } : s)),
    }));
  }

  private finishTurn(turn: string, text: string) {
    this.patchAssistant(turn, (m) => ({
      ...m,
      status: "done",
      phase: "answering",
      text,
      thoughtMs: m.traceStartedAt ? this.now() - m.traceStartedAt : 0,
      trace: m.trace.map((s) => (s.status === "running" ? { ...s, status: "failed" as const, output: s.output ?? "Stopped" } : s)),
    }));
  }

  /** A short reply that does not stream: a note or an answer. */
  private note(text: string) {
    this.addMessage({
      id: `${this.runId}-n${++this.seq}`,
      role: "assistant",
      mode: MODE,
      kind: "fast",
      status: "done",
      attempt: 0,
      phase: "answering",
      verbIndex: 0,
      text,
      trace: [],
    });
  }

  /* ------------------------------------------------------------------ step 1: review and structures */

  /** Run the literature review and the structure lookup. Call once. */
  start = async () => {
    if (this.busy) return;
    this.busy = true;
    const turn = this.newTurn();
    const failedCalls: FailureWarning[] = [];
    let reviewDrugs: ReviewDrug[] = [];
    let papers = 0;
    let step = "review";
    try {
      this.stepStart(turn, "review", "Literature review");
      const reviewRes = await apiFetch("/api/review", POST({ disease: this.disease, runId: this.runId }));
      if (!reviewRes.ok) throw new Error(await errorMessageFrom(reviewRes, `Review API error: ${reviewRes.status}`));
      await readSSEStream(
        reviewRes,
        (event) => {
          if (event.type === "progress") this.stepNote(turn, "review", event.message as string);
          else if (event.type === "proteins") {
            this.proteinNames = event.proteins as string[];
            this.set({ proteins: reviewProteinsToDisplay(this.proteinNames) });
          } else if (event.type === "review") {
            this.reviewMd = event.reviewMd as string;
            papers = (event.papersAnalyzed as number) || 0;
          } else if (event.type === "drugs") {
            reviewDrugs = event.drugs as ReviewDrug[];
            const shown = mergeDuplicateDrugs(reviewDrugs.map(reviewDrugToDisplay));
            this.set({ drugs: shown, selected: new Set(shown.map((d) => d.id)) });
          } else if (event.type === "warning") failedCalls.push(event.warning as FailureWarning);
        },
        "literature review",
      );
      this.stepEnd(turn, "review", "done", [plural(this.proteinNames.length, "protein"), plural(reviewDrugs.length, "drug"), plural(papers, "paper")].join(", "));

      step = "structures";
      this.stepStart(turn, "structures", "Protein structures");
      const structRes = await apiFetch("/api/structures", POST({ proteins: this.proteinNames, drugs: reviewDrugs, runId: this.runId }));
      if (!structRes.ok) throw new Error(await errorMessageFrom(structRes, `Structures API error: ${structRes.status}`));
      const collected: DockingTarget[] = [];
      let notDocked = { proteinsWithoutDrugs: [] as string[], drugsWithoutProtein: [] as string[] };
      let withoutStructure: DrugWithoutStructure[] = [];
      try {
        await readSSEStream(
          structRes,
          (event) => {
            if (event.type === "progress") this.stepNote(turn, "structures", event.message as string);
            else if (event.type === "target") {
              const target = event.target as DockingTarget;
              collected.push(target);
              this.set({ proteins: this.state.proteins?.map((p) => (p.name === target.protein ? { ...p, pdbId: target.pdbId } : p)) ?? null });
            } else if (event.type === "complete") {
              this.targets = (event.targets as DockingTarget[]) || collected;
              notDocked = {
                proteinsWithoutDrugs: (event.proteinsWithoutDrugs as string[]) ?? [],
                drugsWithoutProtein: (event.drugsWithoutProtein as string[]) ?? [],
              };
              withoutStructure = (event.drugsWithoutStructure as DrugWithoutStructure[]) ?? [];
            } else if (event.type === "warning") failedCalls.push(event.warning as FailureWarning);
          },
          "structure lookup",
        );
      } catch (error) {
        // The lookup stopped early: the proteins that finished are still usable. With none, fail.
        if (!(error instanceof StreamError) || collected.length === 0) throw error;
        failedCalls.push({ source: "structure lookup", kind: "bad_response", message: error.message });
      }
      if (this.targets.length === 0 && collected.length > 0) this.targets = collected;

      const dockable = dockableDrugs(reviewDrugs, collected);
      const dockableNames = new Set(dockable.map((d) => d.name.toLowerCase()));
      const excluded = [...new Set(reviewDrugs.map((d) => d.drug).filter((n) => n && !dockableNames.has(n.toLowerCase())))];
      this.stepEnd(turn, "structures", "done", `${plural(this.targets.length, "target")} with structures`);

      this.set({
        drugs: dockable,
        selected: new Set(dockable.map((d) => d.id)),
        excluded,
        warnings: failedCalls.length > 0 ? [`${describeWarnings(failedCalls)}, so some candidates or structures may be missing.`] : [],
        phase: "ready",
      });
      this.finishTurn(turn, this.reviewMd || "The literature review returned no text.");
      const left = [describeDrugsWithoutStructure(withoutStructure), describeNotDocked(notDocked)].filter(Boolean).join("\n\n");
      this.note(
        `I analysed ${plural(papers, "paper")} and found ${plural(this.proteinNames.length, "protein target")} with ${plural(dockable.length, "dockable candidate")}.` +
          (left ? `\n\n${left}` : "") +
          (dockable.length > 0 ? "\n\nAll dockable drugs are selected. Deselect any you do not want, then run GNINA from the panel." : ""),
      );
    } catch (error) {
      const why = message(error);
      this.stepEnd(turn, step, "failed", why);
      this.finishTurn(turn, `The run stopped: ${why}`);
      this.set({ fatal: why, phase: "ready" });
    } finally {
      this.busy = false;
    }
  };

  /* ------------------------------------------------------------------ selection */

  toggleDrug = (id: string) => {
    if (this.state.phase === "running" || this.state.phase === "reasoning" || this.state.phase === "expanding") return;
    const next = new Set(this.state.selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.set({ selected: next });
  };
  selectAll = () => {
    if (this.state.phase === "running" || this.state.phase === "reasoning" || this.state.phase === "expanding") return;
    this.set({ selected: new Set((this.state.drugs ?? []).map((d) => d.id)) });
  };
  deselectAll = () => {
    if (this.state.phase === "running" || this.state.phase === "reasoning" || this.state.phase === "expanding") return;
    this.set({ selected: new Set() });
  };

  /* ------------------------------------------------------------------ step 2 and 3: docking, then reasoning */

  /** Dock the selected drugs, then ask the model whether to widen the search. */
  runDocking = async () => {
    const st = this.state;
    if (this.busy || st.phase !== "ready" || !st.drugs || this.targets.length === 0) return;
    const chosen = st.drugs.filter((d) => st.selected.has(d.id));
    const names = new Set(chosen.map((d) => d.name.toLowerCase()));
    const dockTargets = this.targets
      .map((t) => ({ ...t, ligands: t.ligands.filter((l) => names.has(l.name.toLowerCase())) }))
      .filter((t) => t.ligands.length > 0);
    if (dockTargets.length === 0) {
      this.note("None of the selected drugs matched a ligand that can be docked. Check the selection and try again.");
      return;
    }

    this.busy = true;
    const round = st.round;
    const turn = this.newTurn();
    this.set({
      phase: "running",
      decision: null,
      dockStatuses: { ...st.dockStatuses, ...Object.fromEntries(chosen.map((d) => [d.id, "waiting" as const])) },
    });
    try {
      this.stepStart(turn, "dock", `Docking round ${round}`);
      const batches = chunkDockTargets(dockTargets);
      const dockBatch = async (batch: DockingTarget[], index: number) => {
        const prefix = batches.length > 1 ? `Batch ${index + 1} of ${batches.length}: ` : "";
        const submit = await apiFetch("/api/dock/submit", POST({ targets: batch, round, runId: this.runId }));
        if (!submit.ok) throw new Error(`Dock submit failed: ${await errorMessageFrom(submit, `HTTP ${submit.status}`)}`);
        const { jobId, warnings } = (await submit.json()) as { jobId: string; warnings?: unknown };
        const saveNote = describeSaveFailure(warnings);
        if (saveNote) this.note(saveNote);

        let batchResults: DockingResult[] = [];
        await pollDockJobUntilDone({
          jobId,
          fetchStatus: (since) => apiFetch(`/api/dock/status?jobId=${encodeURIComponent(jobId)}&since=${since}`),
          sleep: this.sleep,
          onRetry: (failed, max) => this.stepNote(turn, "dock", `${prefix}Status check failed (${failed}/${max}); retrying…`),
          onEvents: (events) => {
            for (const event of events) {
              if (event.type === "progress") this.stepNote(turn, "dock", `${prefix}${event.message}`);
              else if (event.type === "target_complete") {
                batchResults = [...batchResults, ...event.results];
                this.markDocked(event.results);
              } else if (event.type === "complete") batchResults = event.allResults;
            }
          },
        });
        return attachStages(batchResults, batch);
      };

      // A later batch that fails keeps the earlier results.
      const { results, stoppedAt } = await dockInBatches({ batches, dockBatch });
      if (stoppedAt) {
        const kept = stoppedAt.batch - 1;
        this.note(`Docking stopped at batch ${stoppedAt.batch} of ${stoppedAt.of}: ${stoppedAt.message}. Results from the ${plural(kept, "earlier batch")} are kept; the rest was not docked.`);
      }
      this.allResults = [...this.allResults, ...results];
      this.stepEnd(turn, "dock", "done", `${plural(results.length, "result")}`);

      // One table row per drug, best score first; the five best stay selected for a similarity search.
      const sorted = [...this.allResults].sort((a, b) => b.poseScore - a.poseScore);
      const docked = mergeDuplicateDrugs(sorted.map(dockingResultToDisplay));
      const { metrics, statuses } = dockMetricsByDrug(docked, this.allResults.map((r) => ({ name: r.name, poseScore: r.poseScore, vinaAffinity: r.vinaAffinity })));
      this.set({ drugs: docked, metrics, dockStatuses: statuses, selected: new Set(docked.slice(0, 5).map((d) => d.id)), phase: "reasoning" });

      const top = sorted.slice(0, 3).map((r, i) => `${i + 1}. ${r.name}: pose score ${r.poseScore.toFixed(2)} (${r.proteinTarget})`);
      let text = `Docked ${plural(results.length, "drug–protein pair")}.` + (top.length > 0 ? `\n\nTop hits:\n${top.join("\n")}` : "");

      // The model reads the results and may propose widening the search; the user approves or skips it.
      let proposal: ReasoningDecision | null = null;
      this.stepStart(turn, "analyze", "Reading the docking results");
      try {
        const res = await apiFetch("/api/analyze", POST({ disease: this.disease, dockingResults: this.allResults, round, hypotheses: this.hypotheses, expansionHistory: this.expansionHistory, runId: this.runId }));
        if (!res.ok) throw new Error(await errorMessageFrom(res, `HTTP ${res.status}`));
        const decision = (await res.json()) as ReasoningDecision & { warnings?: unknown };
        const saveNote = describeSaveFailure(decision.warnings);
        if (saveNote) this.note(saveNote);
        this.hypotheses = [...this.hypotheses, decision.hypothesis];
        this.expansionHistory = [...this.expansionHistory, { round, action: decision.action, rationale: decision.rationale }];
        this.stepEnd(turn, "analyze", "done", decision.hypothesis);
        text += `\n\n**AI analysis:** ${decision.rationale}`;
        if (decision.action !== "proceed" && mayExpandAfter(round)) proposal = decision;
      } catch (error) {
        this.stepEnd(turn, "analyze", "failed", message(error));
        text += `\n\nThe analysis step was unavailable (${message(error)}), so no further expansion is suggested. The docking results are unaffected.`;
      }
      this.finishTurn(turn, text);
      this.set({ decision: proposal, phase: proposal ? "awaiting-approval" : "complete" });
    } catch (error) {
      const why = message(error);
      this.stepEnd(turn, "dock", "failed", why);
      this.finishTurn(turn, `Docking failed: ${why}`);
      // Nothing docked: back to choosing, with the waiting marks cleared. Otherwise keep what finished.
      const kept = Object.fromEntries(Object.entries(this.state.dockStatuses).map(([id, s]) => [id, s === "complete" ? s : ("idle" as const)]));
      this.set({ phase: this.allResults.length > 0 ? "complete" : "ready", dockStatuses: kept });
    } finally {
      this.busy = false;
    }
  };

  /** Mark drugs complete, with their numbers, as each target finishes. */
  private markDocked(results: DockingResult[]) {
    const drugs = this.state.drugs ?? [];
    const statuses = { ...this.state.dockStatuses };
    const metrics = { ...this.state.metrics };
    for (const r of results) {
      const drug = drugs.find((d) => d.name.toLowerCase() === r.name.toLowerCase());
      if (!drug) continue;
      statuses[drug.id] = "complete";
      if (!metrics[drug.id] || r.poseScore > metrics[drug.id].poseScore) metrics[drug.id] = { poseScore: r.poseScore, vinaAffinity: r.vinaAffinity, settings: readDockSettings(r.settings) };
    }
    this.set({ dockStatuses: statuses, metrics });
  }

  /* ------------------------------------------------------------------ expansion */

  approveExpansion = () => {
    const decision = this.state.decision;
    if (!decision) return;
    return this.expand(decision, decision.action === "expand_class" ? "Widening to related drug classes" : "Searching for structurally similar compounds");
  };

  skipExpansion = () => {
    if (!this.state.decision) return;
    this.set({ decision: null, phase: "complete" });
    this.note("Okay. You can search for similar compounds, generate the report, or ask questions about the results.");
  };

  /** The user asked for similar compounds, starting from the selected drugs. */
  searchSimilar = () => {
    const st = this.state;
    if (st.phase !== "complete" || !mayExpandAfter(st.round) || this.allResults.length === 0) return;
    const names = new Set((st.drugs ?? []).filter((d) => st.selected.has(d.id)).map((d) => d.name.toLowerCase()));
    const cids = seedCids(this.allResults, names);
    if (cids.length === 0) {
      this.note("None of the selected compounds has a PubChem id to search from.");
      return;
    }
    return this.expand(
      { action: "expand_3d_similar", rationale: "You asked for similar compounds.", hypothesis: "Structurally similar compounds may bind the same targets.", seedCids: cids },
      `Searching for compounds similar to ${plural(cids.length, "seed molecule")}`,
    );
  };

  private async expand(decision: ReasoningDecision, label: string) {
    if (this.busy) return;
    this.busy = true;
    const round = this.state.round;
    this.set({ phase: "expanding", decision: null });
    const turn = this.newTurn();
    try {
      this.stepStart(turn, "expand", label);
      const res = await apiFetch("/api/expand", POST({ decision, proteins: this.proteinNames, existingTargets: this.targets, allDockingResults: this.allResults, round, runId: this.runId }));
      if (!res.ok) throw new Error(await errorMessageFrom(res, `HTTP ${res.status}`));
      const data = (await res.json()) as { newTargets: DockingTarget[]; warnings?: FailureWarning[] };
      const warnings = data.warnings ?? [];
      const slow = warnings.length > 0 ? `\n\n${describeWarnings(warnings)}, so the search may be incomplete.` : "";

      const current = this.state.drugs ?? [];
      const added = expansionDrugs(data.newTargets, current.length, round + 1);
      if (added.length === 0) {
        // "Found nothing" and "the search failed" are different results.
        this.stepEnd(turn, "expand", "done", "Nothing new");
        this.finishTurn(turn, warnings.length > 0 ? `The search did not complete: ${describeWarnings(warnings)}. That is not the same as finding nothing; try again in a moment.` : "No new compounds were found beyond what the run already has.");
        this.set({ phase: "complete" });
        return;
      }
      this.targets = mergeTargets(this.targets, data.newTargets);
      const merged = mergeDuplicateDrugs([...current, ...added]);
      const addedNames = new Set(added.map((d) => d.name.toLowerCase()));
      const fresh = merged.filter((d) => addedNames.has(d.name.toLowerCase()));
      this.stepEnd(turn, "expand", "done", plural(added.length, "new compound"));
      this.finishTurn(turn, `Found ${plural(added.length, "new compound")}. They are selected in the panel: review them and run GNINA for round ${round + 1}.${slow}`);
      this.set({
        round: round + 1,
        drugs: merged,
        selected: new Set(fresh.map((d) => d.id)),
        dockStatuses: { ...this.state.dockStatuses, ...Object.fromEntries(fresh.map((d) => [d.id, "idle" as const])) },
        phase: "ready",
      });
    } catch (error) {
      this.stepEnd(turn, "expand", "failed", message(error));
      this.finishTurn(turn, `The search failed: ${message(error)}. You can still generate the report or try again.`);
      this.set({ phase: "complete" });
    } finally {
      this.busy = false;
    }
  }

  /* ------------------------------------------------------------------ report and questions */

  /** Write the results report, then assemble the paper from it and the literature review. */
  generateReport = async () => {
    if (this.state.reportGenerating || this.allResults.length === 0 || this.state.phase === "running" || this.state.phase === "expanding") return;
    this.set({ reportGenerating: true });
    const turn = this.newTurn();
    let paper = "";
    try {
      this.stepStart(turn, "report", "Results report");
      const reportRes = await apiFetch("/api/report", POST({ disease: this.disease, allResults: this.allResults, targets: this.targets, runId: this.runId }));
      if (reportRes.ok) {
        const data = (await reportRes.json()) as { resultsMd: string; warnings?: unknown };
        this.resultsMd = data.resultsMd;
        const saveNote = describeSaveFailure(data.warnings);
        if (saveNote) this.note(saveNote);
        this.stepEnd(turn, "report", "done");
      } else {
        this.stepEnd(turn, "report", "failed", await errorMessageFrom(reportRes, `HTTP ${reportRes.status}`));
      }

      this.stepStart(turn, "paper", "Research paper");
      const paperRes = await apiFetch("/api/paper", POST({ reviewMd: this.reviewMd, resultsMd: this.resultsMd, runId: this.runId }));
      if (paperRes.ok) {
        const data = (await paperRes.json()) as { paperMd?: string; warnings?: unknown };
        paper = data.paperMd ?? "";
        const saveNote = describeSaveFailure(data.warnings);
        if (saveNote) this.note(saveNote);
        this.stepEnd(turn, "paper", paper ? "done" : "failed", paper ? undefined : "The paper came back empty");
      } else {
        this.stepEnd(turn, "paper", "failed", await errorMessageFrom(paperRes, `HTTP ${paperRes.status}`));
      }
      const text = paper || this.resultsMd;
      this.finishTurn(turn, text || "The report could not be generated. Try again in a moment.");
      this.set({ hasReport: text !== "" });
    } catch (error) {
      this.finishTurn(turn, `The report could not be generated: ${message(error)}`);
    } finally {
      this.set({ reportGenerating: false });
    }
  };

  /** A follow-up question about the results, answered from the run's own data. */
  ask = async (question: string) => {
    const text = question.trim();
    if (!text || this.state.asking || this.state.phase === "loading" || this.state.fatal) return;
    this.addMessage({ id: `${this.runId}-u${++this.seq}`, role: "user", text });
    this.set({ asking: true });
    try {
      const context = {
        disease: this.disease,
        proteins: this.proteinNames,
        dockingResults: this.allResults.slice(0, 10).map((r) => ({ name: r.name, poseScore: r.poseScore, protein: r.proteinTarget, mechanism: r.mechanism })),
        reviewSummary: this.reviewMd.slice(0, 2000),
      };
      const res = await apiFetch("/api/chat", POST({ question: text, context, runId: this.runId }));
      if (res.ok) {
        const data = (await res.json()) as { answer: string; warnings?: unknown };
        this.note(data.answer);
        const saveNote = describeSaveFailure(data.warnings);
        if (saveNote) this.note(saveNote);
      } else {
        this.note(await errorMessageFrom(res, "Sorry, I couldn't answer that. Try asking something else."));
      }
    } catch (error) {
      this.note(`Sorry, I couldn't answer that: ${message(error)}`);
    } finally {
      this.set({ asking: false });
    }
  };
}

