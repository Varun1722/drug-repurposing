import { createStore, PANEL_MAX, PANEL_MIN } from "../target/target-store";

/** Geometry of the results panel. Same 25–75 % clamp and expand behaviour as the target panel. */
type Panel = { open: boolean; widthPercent: number; expanded: boolean };
const panel = createStore<Panel>({ open: true, widthPercent: 50, expanded: false });

export const useResultsPanel = panel.use;
export const closeResultsPanel = () => panel.set((p) => ({ ...p, open: false }));
export const openResultsPanel = () => panel.set((p) => ({ ...p, open: true }));
export const setResultsPanelWidth = (pct: number) =>
  panel.set((p) => ({ ...p, expanded: false, widthPercent: Math.min(PANEL_MAX, Math.max(PANEL_MIN, pct)) }));
export const toggleResultsPanelExpanded = () => panel.set((p) => ({ ...p, expanded: !p.expanded }));
export const resultsPanelWidth = (p: Panel) => (p.expanded ? PANEL_MAX : p.widthPercent);

export { PANEL_MAX, PANEL_MIN };
