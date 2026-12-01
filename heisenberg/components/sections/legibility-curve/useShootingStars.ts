import { useEffect, useRef, useState } from "react";
import { columnHeight, columnWeight, type CellConfig } from "./cells";
import { MILESTONE_COLS } from "./content";

export const STAR_SPAWN_MS = 2200;
export const STAR_CELL_MS = 720;
export const STAR_ROW_STAGGER_MS = 55;

export type Star = {
  id: number;
  col: number;
  /** Top row of the column's fill (`rows - k(col)`). */
  targetRow: number;
};

/**
 * Occasional bright flash climbing one filled column of the overlay grid.
 * Runs only while `enabled` (in view, page visible, motion allowed). Columns
 * qualify if they have fill, lie inside the revealed area and are not a
 * milestone column.
 */
export function useShootingStars(
  enabled: boolean,
  config: CellConfig,
  revealCol: number,
): readonly Star[] {
  const [stars, setStars] = useState<readonly Star[]>([]);
  const nextId = useRef(0);
  const timeouts = useRef(new Set<number>());

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      let col = -1;
      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = Math.floor(Math.random() * config.cols);
        const w = columnWeight(config, candidate);
        if (
          columnHeight(config, candidate) > 0 &&
          w <= revealCol &&
          !MILESTONE_COLS.includes(Math.round(w))
        ) {
          col = candidate;
          break;
        }
      }
      if (col < 0) return;
      const targetRow = config.rows - columnHeight(config, col);
      const star: Star = { id: nextId.current++, col, targetRow };
      setStars((prev) => [...prev, star]);
      const lifetime =
        (config.rows - 1 - targetRow) * STAR_ROW_STAGGER_MS + STAR_CELL_MS;
      const t = window.setTimeout(() => {
        timeouts.current.delete(t);
        setStars((prev) => prev.filter((s) => s.id !== star.id));
      }, lifetime);
      timeouts.current.add(t);
    }, STAR_SPAWN_MS);
    return () => window.clearInterval(id);
  }, [enabled, config, revealCol]);

  useEffect(() => {
    const pending = timeouts.current;
    return () => {
      pending.forEach((t) => window.clearTimeout(t));
      pending.clear();
    };
  }, []);

  return enabled ? stars : [];
}
