import { useCallback, useEffect, useRef, useState } from "react";
import { YEARS } from "./content";

/** Autoplay dwell per year. */
export const AUTOPLAY_MS = 2600;

/**
 * The section's whole state machine (docs/specs/legibility-curve.spec.md,
 * "Interaction model"): the displayed year is `hovered ?? selected ?? autoYear`.
 *
 * - `hovered`: mouse pointer preview (never selects, never touches the clip).
 * - `selected`: click / tap / Enter / Space toggle; Escape or Close clears it.
 * - `autoYear`: round-robin autoplay cursor, running only while
 *   `active && selected === null && hovered === null`.
 */
export function useLegibilityState(active: boolean) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [autoYear, setAutoYear] = useState<string | null>(null);

  const cursor = useRef(0);
  const firstTickDone = useRef(false);
  const lastHovered = useRef<string | null>(null);

  useEffect(() => {
    if (!active || selected !== null || hovered !== null) return;
    const tick = () => {
      setAutoYear(YEARS[cursor.current % YEARS.length]);
      cursor.current += 1;
    };
    // The very first activation fires immediately; later (re)starts wait
    // one full interval.
    let immediate: number | undefined;
    if (!firstTickDone.current) {
      immediate = window.setTimeout(() => {
        firstTickDone.current = true;
        tick();
      }, 0);
    }
    const id = window.setInterval(tick, AUTOPLAY_MS);
    return () => {
      window.clearInterval(id);
      if (immediate !== undefined) window.clearTimeout(immediate);
    };
  }, [active, selected, hovered]);

  // Escape closes the selected moment (listener only while selected).
  useEffect(() => {
    if (selected === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  const onHover = useCallback((year: string | null) => {
    if (year !== null) {
      lastHovered.current = year;
    } else if (lastHovered.current !== null) {
      // Autoplay resumes from the marker that was just left.
      setAutoYear(lastHovered.current);
      cursor.current = YEARS.indexOf(lastHovered.current) + 1;
    }
    setHovered(year);
  }, []);

  const onSelect = useCallback((year: string) => {
    setSelected((prev) => (prev === year ? null : year));
  }, []);

  const close = useCallback(() => setSelected(null), []);

  return {
    current: hovered ?? selected ?? autoYear,
    selected,
    onHover,
    onSelect,
    close,
  };
}
