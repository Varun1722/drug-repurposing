import { useSyncExternalStore } from "react";
import type { BinderDraft, BinderEngineId, ExplorationDepth, TargetResult } from "./target-types";

/**
 * Module-level state of the Target Analysis UI: the result panel's geometry and
 * the binder campaign draft the card and the panel's lower half both edit
 * (live: a server-side draft). Objects are replaced, never mutated.
 */

export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T | ((prev: T) => T)) {
      value = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
      listeners.forEach((l) => l());
    },
    use: () =>
      useSyncExternalStore(
        (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
        () => value,
        () => initial,
      ),
  };
}

/* ------------------------------------------------------------------ panel */

/** Live clamps the width to 25–75 %; "expand run view" jumps to the top of that range. */
export const PANEL_MIN = 25;
export const PANEL_MAX = 75;
const PANEL_DEFAULT = 50;

type Panel = { open: boolean; widthPercent: number; expanded: boolean; settingsHidden: boolean };
const panel = createStore<Panel>({ open: true, widthPercent: PANEL_DEFAULT, expanded: false, settingsHidden: false });

export const useTargetPanel = panel.use;
export const closeTargetPanel = () => panel.set((p) => ({ ...p, open: false }));
export const openTargetPanel = () => panel.set((p) => ({ ...p, open: true }));
export const setTargetPanelWidth = (pct: number) =>
  panel.set((p) => ({ ...p, expanded: false, widthPercent: Math.min(PANEL_MAX, Math.max(PANEL_MIN, pct)) }));
export const toggleTargetPanelExpanded = () => panel.set((p) => ({ ...p, expanded: !p.expanded }));
/** The campaign card's "Hide settings" / "Show settings" folds the panel's depth + settings area. */
export const toggleCampaignSettings = () => panel.set((p) => ({ ...p, settingsHidden: !p.settingsHidden }));
/** Effective width (%): the expanded view always takes the maximum. */
export const panelWidth = (p: Panel) => (p.expanded ? PANEL_MAX : p.widthPercent);

/* ------------------------------------------------------------------ campaign draft */

export const DEPTHS: readonly ExplorationDepth[] = [
  { id: "smoke", label: "Smoke", units: 3 },
  { id: "test", label: "Test", units: 10 },
  { id: "small", label: "Small", units: 25 },
  { id: "medium", label: "Medium", units: 50 },
  { id: "full", label: "Full", units: 100 },
];

export const ENGINES: readonly { id: BinderEngineId; name: string; dot: string; rawPerUnit: number; costPerUnit: number }[] = [
  { id: "pxdesign", name: "PXDesign", dot: "bg-[#b68cf2]", rawPerUnit: 1, costPerUnit: 0.2 },
  { id: "boltzgen", name: "BoltzGen", dot: "bg-[#42a8d4]", rawPerUnit: 1, costPerUnit: 0.2 },
  { id: "rfd3", name: "RFd3", dot: "bg-[#10b981]", rawPerUnit: 8, costPerUnit: 0.4 },
  { id: "bindcraft2", name: "BindCraft2", dot: "bg-[#f43f5e]", rawPerUnit: 1, costPerUnit: 0 },
];

/** The top 25 residues by evidence are selected by default (the live cap). */
export const DEFAULT_HOTSPOTS = 25;

export function defaultDraft(result: TargetResult): BinderDraft {
  return {
    budget: 10,
    engines: ENGINES.map((e) => e.id),
    binderLength: [30, 40],
    offTarget: "standard",
    hotspots: result.metadata.rankedResidues.slice(0, DEFAULT_HOTSPOTS).map((r) => r.position),
  };
}

/**
 * shortcut: mock cost model. Calibrated to the single live data point (10 units,
 * four engines = $8, ≈110 raw designs; BindCraft2 generation is excluded from the
 * price). Replace with the service's estimate.
 */
export function estimate(draft: BinderDraft) {
  const on = ENGINES.filter((e) => draft.engines.includes(e.id));
  return {
    cost: on.reduce((s, e) => s + e.costPerUnit, 0) * draft.budget,
    raw: on.reduce((s, e) => s + e.rawPerUnit, 0) * draft.budget,
    perEngine: on.map((e) => ({ ...e, expectedRaw: e.rawPerUnit * draft.budget })),
  };
}

const drafts = createStore<Readonly<Record<string, BinderDraft>>>({});

export const useDrafts = drafts.use;
export const ensureDraft = (id: string, result: TargetResult) =>
  drafts.set((d) => (d[id] ? d : { ...d, [id]: defaultDraft(result) }));
export const patchDraft = (id: string, patch: Partial<BinderDraft>) =>
  drafts.set((d) => (d[id] ? { ...d, [id]: { ...d[id], ...patch } } : d));
export const toggleHotspot = (id: string, position: number) =>
  drafts.set((d) => {
    const cur = d[id];
    if (!cur) return d;
    const has = cur.hotspots.includes(position);
    return { ...d, [id]: { ...cur, hotspots: has ? cur.hotspots.filter((p) => p !== position) : [...cur.hotspots, position] } };
  });
