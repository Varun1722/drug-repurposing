"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_DOCKING_ROUND } from "@/lib/rounds";
import type { Drug, Protein } from "@/lib/display-types";
import type { ReasoningDecision } from "@/lib/types";
import {
  SAMPLE_DECISION,
  SAMPLE_DISEASE,
  SAMPLE_DRUGS,
  SAMPLE_EXCLUDED,
  SAMPLE_EXPANSION,
  SAMPLE_PROTEINS,
  SAMPLE_WARNINGS,
} from "./fixtures";
import type { DockMetrics, DockStatus, ResultsPanelProps, ResultsPhase } from "./results-types";

/**
 * Drives the results panel with example data so every state can be seen and clicked through
 * without any API. A stand-in for the pipeline controller that slice 4 will wire up; delete it
 * together with fixtures.ts when the panel is fed by real data.
 */

export const SCENARIOS = [
  { key: "loading", label: "Reviewing literature" },
  { key: "ready", label: "Ready to dock" },
  { key: "running", label: "Docking a round" },
  { key: "reasoning", label: "Reviewing results" },
  { key: "approval", label: "Needs approval" },
  { key: "expanding", label: "Searching compounds" },
  { key: "complete", label: "Round complete" },
  { key: "saved", label: "Saved run (read-only)" },
  { key: "problems", label: "Warnings and empty" },
] as const;
export type ScenarioKey = (typeof SCENARIOS)[number]["key"];

interface S {
  phase: ResultsPhase;
  round: number;
  proteins: Protein[] | null;
  drugs: Drug[] | null;
  excluded: string[];
  warnings: string[];
  metrics: Record<string, DockMetrics>;
  statuses: Record<string, DockStatus>;
  selected: Set<string>;
  focused: string | null;
  decision: ReasoningDecision | null;
  savedRun: { label: string } | null;
  hasReport: boolean;
  reportGenerating: boolean;
}

/** Deterministic made-up scores, so a reload shows the same numbers. */
function score(name: string): DockMetrics {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { poseScore: 0.5 + (h % 45) / 100, affinity: -(6 + (h % 40) / 10) };
}
const scoresFor = (drugs: Drug[]) => Object.fromEntries(drugs.map((d) => [d.id, score(d.name)]));
const statusFor = (drugs: Drug[], s: DockStatus) => Object.fromEntries(drugs.map((d) => [d.id, s]));
const ids = (drugs: Drug[]) => new Set(drugs.map((d) => d.id));

const base: S = {
  phase: "ready",
  round: 1,
  proteins: SAMPLE_PROTEINS,
  drugs: SAMPLE_DRUGS,
  excluded: SAMPLE_EXCLUDED,
  warnings: [],
  metrics: {},
  statuses: {},
  selected: ids(SAMPLE_DRUGS),
  focused: null,
  decision: null,
  savedRun: null,
  hasReport: false,
  reportGenerating: false,
};

function seed(key: ScenarioKey): S {
  const docked = { metrics: scoresFor(SAMPLE_DRUGS), statuses: statusFor(SAMPLE_DRUGS, "complete") };
  switch (key) {
    case "loading":
      return { ...base, phase: "loading", proteins: null, drugs: null, excluded: [], selected: new Set() };
    case "ready":
      return base;
    case "running":
      return { ...base, phase: "running", statuses: statusFor(SAMPLE_DRUGS, "waiting") };
    case "reasoning":
      return { ...base, ...docked, phase: "reasoning" };
    case "approval":
      return { ...base, ...docked, phase: "awaiting-approval", decision: SAMPLE_DECISION, selected: new Set(["d1", "d2", "d8"]) };
    case "expanding":
      return { ...base, ...docked, phase: "expanding", selected: new Set(["d1", "d2", "d8"]) };
    case "complete": {
      const drugs = [...SAMPLE_DRUGS, ...SAMPLE_EXPANSION];
      return { ...base, drugs, metrics: scoresFor(drugs), statuses: statusFor(drugs, "complete"), phase: "complete", round: 2, selected: new Set(["d1", "d9"]) };
    }
    case "saved":
      return { ...base, ...docked, phase: "complete", selected: new Set(), savedRun: { label: "Saved run (finished)" }, hasReport: true };
    case "problems":
      return { ...base, drugs: [], proteins: [], excluded: [], selected: new Set(), warnings: SAMPLE_WARNINGS };
  }
}

export function useResultsDemo(initial: ScenarioKey = "ready") {
  const [scenario, setScenarioKey] = useState<ScenarioKey>(initial);
  const [s, setS] = useState<S>(() => seed(initial));
  const [log, setLog] = useState<string[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const after = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
  const note = (m: string) => setLog((l) => [m, ...l].slice(0, 6));

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const setScenario = useCallback((key: ScenarioKey) => {
    clear();
    setScenarioKey(key);
    setS(seed(key));
    setLog([]);
  }, []);

  // A docking round: walk the selected drugs one at a time, then hand over to "reasoning".
  useEffect(() => {
    if (s.phase !== "running" || !s.drugs) return;
    const t = setTimeout(() => {
      setS((cur) => {
        const order = (cur.drugs ?? []).filter((d) => cur.selected.has(d.id));
        const running = order.find((d) => cur.statuses[d.id] === "running");
        const next = order.find((d) => cur.statuses[d.id] === "waiting");
        const statuses = { ...cur.statuses };
        const metrics = { ...cur.metrics };
        if (running) {
          statuses[running.id] = "complete";
          metrics[running.id] = score(running.name);
        }
        if (next) statuses[next.id] = "running";
        return { ...cur, statuses, metrics, phase: next ? "running" : "reasoning" };
      });
    }, 800);
    return () => clearTimeout(t);
  }, [s.phase, s.statuses, s.drugs]);

  // Reasoning ends in either an approval request (more rounds allowed) or completion.
  useEffect(() => {
    if (s.phase !== "reasoning") return;
    const t = setTimeout(() => {
      setS((cur) =>
        cur.round < MAX_DOCKING_ROUND ? { ...cur, phase: "awaiting-approval", decision: SAMPLE_DECISION } : { ...cur, phase: "complete", decision: null },
      );
    }, 1500);
    return () => clearTimeout(t);
  }, [s.phase]);

  const expand = useCallback(() => {
    setS((cur) => ({ ...cur, phase: "expanding", decision: null }));
    after(1500, () =>
      setS((cur) => {
        const have = new Set((cur.drugs ?? []).map((d) => d.id));
        const added = SAMPLE_EXPANSION.filter((d) => !have.has(d.id));
        return {
          ...cur,
          phase: "ready",
          round: cur.round + 1,
          drugs: [...(cur.drugs ?? []), ...added],
          selected: ids(added),
          statuses: { ...cur.statuses, ...statusFor(added, "idle") },
        };
      }),
    );
  }, []);

  const props: ResultsPanelProps = {
    phase: s.phase,
    round: s.round,
    maxRounds: MAX_DOCKING_ROUND,
    subtitle: SAMPLE_DISEASE,
    proteins: s.proteins,
    drugs: s.drugs,
    excluded: s.excluded,
    warnings: s.warnings,
    metrics: s.metrics,
    dockStatuses: s.statuses,
    selectedDrugIds: s.selected,
    focusedDrugId: s.focused,
    decision: s.decision,
    savedRun: s.savedRun,
    hasReport: s.hasReport,
    reportGenerating: s.reportGenerating,
    onToggleDrug: (id) =>
      setS((cur) => {
        const sel = new Set(cur.selected);
        if (sel.has(id)) sel.delete(id);
        else sel.add(id);
        return { ...cur, selected: sel };
      }),
    onSelectAll: () => setS((cur) => ({ ...cur, selected: ids(cur.drugs ?? []) })),
    onDeselectAll: () => setS((cur) => ({ ...cur, selected: new Set() })),
    onFocusDrug: (id) => {
      setS((cur) => ({ ...cur, focused: id }));
      note(`Opened drug details (not built yet): ${id}`);
    },
    onRunDocking: () => {
      note(`Run GNINA on ${s.selected.size} drugs (round ${s.round})`);
      setS((cur) => {
        const order = (cur.drugs ?? []).filter((d) => cur.selected.has(d.id));
        const statuses = { ...cur.statuses, ...statusFor(order, "waiting") };
        if (order[0]) statuses[order[0].id] = "running";
        return { ...cur, phase: "running", statuses };
      });
    },
    onSearchSimilar: () => {
      note("Search similar compounds");
      expand();
    },
    onApproveExpansion: () => {
      note("Approved expansion");
      expand();
    },
    onSkipExpansion: () => {
      note("Skipped expansion");
      setS((cur) => ({ ...cur, phase: "complete", decision: null }));
    },
    onGenerateReport: () => {
      note("Generate report");
      setS((cur) => ({ ...cur, reportGenerating: true }));
      after(2000, () => setS((cur) => ({ ...cur, reportGenerating: false, hasReport: true })));
    },
    onViewReport: () => note("View report"),
  };

  return { scenario, setScenario, props, log };
}
