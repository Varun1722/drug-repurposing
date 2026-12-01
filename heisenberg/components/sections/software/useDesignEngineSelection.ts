"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SELECTION_ORDER, type SelectionId } from "./content";

/**
 * Shared selection state for the design-engine chart.
 *
 * Confirmed live (docs/specs/software.spec.md, Interaction States /
 * Cross-Agent Corrections #2): one state value drives the chart highlight,
 * the list rows, AND the description panel simultaneously; it is
 * time-based autoplay (not scroll-linked), and clicking any of the 18
 * equivalent buttons (9 chart-overlay + 9 list-row) pins the selection and
 * stops autoplay. The live site never resumes autoplay after a pin within
 * a session, so neither does this — this is a reasonable, spec-consistent
 * reading of "pauses autoplay" as "pins," not an independently-verified
 * live behavior beyond the pause-on-click itself.
 *
 * Dwell time (~3s/item) matches this project's own re-verified live
 * finding ("a 3-second idle wait with zero scroll input still changed the
 * selection").
 */
const AUTOPLAY_INTERVAL_MS = 3000;

export function useDesignEngineSelection(enabled: boolean) {
  const [selected, setSelected] = useState<SelectionId | null>(null);
  const [autoplay, setAutoplay] = useState(true);
  const indexRef = useRef(0);

  useEffect(() => {
    if (!enabled || !autoplay) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    const id = window.setInterval(() => {
      indexRef.current = (indexRef.current + 1) % SELECTION_ORDER.length;
      setSelected(SELECTION_ORDER[indexRef.current]);
    }, AUTOPLAY_INTERVAL_MS);

    return () => window.clearInterval(id);
  }, [enabled, autoplay]);

  const select = useCallback((id: SelectionId) => {
    setAutoplay(false);
    indexRef.current = SELECTION_ORDER.indexOf(id);
    setSelected(id);
  }, []);

  return { selected, select };
}
