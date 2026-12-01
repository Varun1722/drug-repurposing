/**
 * Shared layout constants for the design-engine chart, used by the canvas
 * renderer, the hit-target button overlay, and the text/legend overlay so
 * all three layers agree on where things sit.
 *
 * `FILTER_X_PCT` is derived from two concrete data points
 * docs/specs/software.spec.md gives us: a quoted example inline style
 * `left:19.5%` (Layout/Components sections) and "the dashed divider at
 * left:58.5% sits exactly at the Selectivity checkpoint position" (DOM
 * Structure notes). Both land exactly on one evenly-spaced-by-13%-starting-
 * at-19.5% scheme (19.5, 32.5, 45.5, 58.5, 71.5, 84.5) — i.e. 58.5 is
 * literally 19.5 + 3*13, matching Selectivity being the 4th of 6 stops.
 * That is almost certainly the real layout, so we use it directly rather
 * than a generic even-spread guess. The remaining constants (merge/origin/
 * shortlist x, lane y) are spec-confirmed or (where the spec explicitly
 * calls them "canvas/JS-computed, not a fixed token") reasonable, clearly-
 * labeled choices — see README notes inline.
 */

/** Fixed-px lane origin — the right edge of the 12px-left + 98px-wide engine label box (spec: Components §Animation Mechanics, "≈x=110 css px"). */
export const ORIGIN_X_PX = 110;

/** Engine lane y-centerlines, as a fraction of chart CSS height (spec-confirmed: 33/52/71%). */
export const ENGINE_Y_PCT = [0.33, 0.52, 0.71] as const;

/** Where the 3 engine curves flatten into the shared pooled trunk, as % of chart width. Chosen just before the first filter checkpoint (19.5%). */
export const MERGE_X_PCT = 14;

/** The 6 filter checkpoint x-positions, as % of chart width — see module doc. */
export const FILTER_X_PCT = [19.5, 32.5, 45.5, 58.5, 71.5, 84.5] as const;

/** Dashed grouping divider between the "fast core" (filters 1-4) and "deeper validation" (5-6) pair — spec-confirmed exact value, sits at Selectivity's own x. */
export const GROUP_DIVIDER_X_PCT = 58.5;

/** Trunk end / shortlist convergence x, as % of chart width. Leaves room after the last filter (84.5%) for the "10" badge + funnel glyph. */
export const SHORTLIST_X_PCT = 94;

/** Vertical span of each filter hit-target / "you are here" indicator, matching the real site's `top-[12%] bottom-[18%]` class on the filter overlay buttons. */
export const FILTER_INDICATOR_TOP_PCT = 0.12;
export const FILTER_INDICATOR_BOTTOM_PCT = 0.18;
