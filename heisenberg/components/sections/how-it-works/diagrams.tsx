import type { CSSProperties } from "react";

/**
 * The 5 step diagrams for #how-it-works, `viewBox="0 0 360 84"`.
 *
 * Path/coordinate data was captured live from https://ai.bio.xyz/'s rendered
 * `data-animation-active="true"` DOM (the spec's written prose described the
 * shapes but deliberately omitted exact path data — too long to inline).
 * Colors: `--sci-green`/`--sci-ch-grey` map 1:1 to this project's existing
 * `--color-bios-green`/`--color-bios-muted`; `--sci-border` (~10% alpha
 * foreground, used once below for Analyze's baseline) has no existing token,
 * so it's inlined as a literal hex rather than added to globals.css.
 *
 * Animation model (source confirmed, mechanics re-implemented as plain CSS
 * transitions rather than a JS rAF loop — visually equivalent, no extra
 * dependency):
 * - "Draw" elements (the primary line/path per shape) hold `stroke-dasharray`
 *   equal to their own length and transition `stroke-dashoffset` between
 *   that length (undrawn) and 0 (fully drawn) on the `active` flag.
 * - Decorative/guide elements (dashed arcs, tick marks, node squares/dots)
 *   simply cross-fade with `opacity`.
 * - Terminal "pulse" rings use Tailwind's `animate-ping` (scale+fade loop) —
 *   the closest built-in match to the source's own JS-driven scale/opacity
 *   ping on its terminal markers.
 * Un-drawing (scrolling away) runs the same transition in reverse, which
 * doubles as a reasonable stand-in for the source's "revert to empty" exit —
 * the source empties the `<svg>`'s children outright on exit; animating back
 * to the undrawn state achieves the same visual (nothing visible) without
 * fighting React mount/unmount timing.
 */

type DiagramProps = {
  active: boolean;
};

const GREEN = "var(--color-bios-green)";
const GREY = "var(--color-bios-muted)";
/** ~10% alpha foreground — the diagrams' own `--sci-border`, no existing token. */
const BORDER = "#c9d4e41a";

const DRAW_MS = 900;
const FADE_MS = 350;

function draw(length: number, active: boolean, delayMs = 0): CSSProperties {
  return {
    strokeDasharray: length,
    strokeDashoffset: active ? 0 : length,
    transition: `stroke-dashoffset ${DRAW_MS}ms ease-out ${delayMs}ms`,
  };
}

function fade(active: boolean, delayMs = 0, durationMs = FADE_MS): CSSProperties {
  return {
    opacity: active ? 1 : 0,
    transition: `opacity ${durationMs}ms ease-out ${delayMs}ms`,
  };
}

function PulseRing({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <circle
      cx={cx}
      cy={cy}
      r={r}
      fill="none"
      stroke={GREEN}
      strokeWidth={0.75}
      className="animate-ping"
      style={{ transformOrigin: "50% 50%", transformBox: "fill-box" }}
    />
  );
}

/** 01 — a stub line from a start dot forking into 3 branches: grey top/bottom, highlighted green middle. */
export function PlanDiagram({ active }: DiagramProps) {
  return (
    <svg viewBox="0 0 360 84" className="w-full" aria-hidden="true">
      <line
        x1={18}
        y1={42}
        x2={72}
        y2={42}
        stroke={GREY}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(54, active)}
      />
      <circle cx={18} cy={42} r={4.5} fill={GREEN} style={fade(active)} />

      {/* top branch — grey */}
      <path
        d="M 72.00 42.00 L 89.22 23.35 Q 96.00 16.00 106.00 16.00 L 296.00 16.00"
        fill="none"
        stroke={GREY}
        strokeWidth={0.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(258.9219732284991, active, 80)}
      />
      <path
        d="M 304 12 h 8 v 8 h -8 Z"
        fill="none"
        stroke={GREY}
        strokeWidth={0.75}
        strokeLinejoin="miter"
        strokeMiterlimit={8}
        style={fade(active, DRAW_MS)}
      />

      {/* middle branch — highlighted green */}
      <path
        d="M 72.00 42.00 L 86.00 42.00 Q 96.00 42.00 106.00 42.00 L 296.00 42.00"
        fill="none"
        stroke={GREEN}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(246.40000000000003, active)}
      />
      <path
        d="M 304 38 h 8 v 8 h -8 Z"
        fill="none"
        stroke={GREEN}
        strokeWidth={0.75}
        strokeLinejoin="miter"
        strokeMiterlimit={8}
        style={fade(active, DRAW_MS)}
      />

      {/* bottom branch — grey */}
      <path
        d="M 72.00 42.00 L 89.22 60.65 Q 96.00 68.00 106.00 68.00 L 296.00 68.00"
        fill="none"
        stroke={GREY}
        strokeWidth={0.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(258.9219732284991, active, 80)}
      />
      <path
        d="M 304 64 h 8 v 8 h -8 Z"
        fill="none"
        stroke={GREY}
        strokeWidth={0.75}
        strokeLinejoin="miter"
        strokeMiterlimit={8}
        style={fade(active, DRAW_MS)}
      />
    </svg>
  );
}

/** 02 — dashed concentric arcs fanning out, scattered candidate dots, one highlighted result converged on. */
export function SearchDiagram({ active }: DiagramProps) {
  const dots: Array<{ cx: number; cy: number }> = [
    { cx: 96, cy: 24 },
    { cx: 150, cy: 52 },
    { cx: 196, cy: 18 },
    { cx: 296, cy: 26 },
    { cx: 132, cy: 14 },
  ];
  const arcs = [
    "M 96 72 A 70 70 0 0 0 26 6",
    "M 156 72 A 130 130 0 0 0 26 6",
    "M 221 72 A 195 195 0 0 0 26 6",
    "M 286 72 A 260 260 0 0 0 26 6",
  ];

  return (
    <svg viewBox="0 0 360 84" className="w-full" aria-hidden="true">
      {arcs.map((d, i) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke={GREY}
          strokeWidth={0.75}
          strokeDasharray="2 5"
          strokeLinejoin="round"
          strokeLinecap="round"
          style={{ ...fade(active, i * 40), opacity: active ? 0.7 : 0 }}
        />
      ))}

      <circle cx={26} cy={72} r={4.5} fill={GREEN} style={fade(active)} />

      {dots.map(({ cx, cy }, i) => (
        <circle
          key={`${cx}-${cy}`}
          cx={cx}
          cy={cy}
          r={2.25}
          fill={GREY}
          style={fade(active, 100 + i * 60)}
        />
      ))}

      <circle cx={244} cy={44} r={3.5} fill={GREEN} style={fade(active, DRAW_MS)} />

      <line
        x1={26}
        y1={72}
        x2={244}
        y2={44}
        stroke={GREEN}
        strokeWidth={0.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(219.79080963497998, active)}
      />

      {active && <PulseRing cx={244} cy={44} r={8} />}
    </svg>
  );
}

/** 03 — a dashed baseline with ~26 tick marks and a smooth green curve traced across their tops. */
export function AnalyzeDiagram({ active }: DiagramProps) {
  const ticks: Array<{ x: number; y2: number }> = [
    { x: 14, y2: 61.7798925571773 },
    { x: 27.28, y2: 57.48417434402572 },
    { x: 40.56, y2: 61.771714538797326 },
    { x: 53.84, y2: 63.104764966758566 },
    { x: 67.12, y2: 55.095552806051685 },
    { x: 80.4, y2: 50.27678423130229 },
    { x: 93.68, y2: 51.327050594086984 },
    { x: 106.96, y2: 45.05138810494401 },
    { x: 120.24, y2: 33.012768905163064 },
    { x: 133.52, y2: 29.73427005947952 },
    { x: 146.8, y2: 32.22170418864726 },
    { x: 160.08, y2: 28.93911354253484 },
    { x: 173.36, y2: 27.16860327693915 },
    { x: 186.64, y2: 36.407654050852194 },
    { x: 199.92, y2: 45.22118296768435 },
    { x: 213.2, y2: 44.32074315845554 },
    { x: 226.48, y2: 44.69928574517051 },
    { x: 239.76, y2: 50.923126397475336 },
    { x: 253.04, y2: 50.621166353882465 },
    { x: 266.32, y2: 43.933457146451104 },
    { x: 279.6, y2: 45.61172141507892 },
    { x: 292.88, y2: 53.72477628475445 },
    { x: 306.16, y2: 54.60674555034214 },
    { x: 319.44, y2: 52.776366749931796 },
    { x: 332.72, y2: 59.058457039611596 },
    { x: 346, y2: 64.737166758644 },
  ];

  return (
    <svg viewBox="0 0 360 84" className="w-full" aria-hidden="true">
      <line
        x1={14}
        y1={70}
        x2={346}
        y2={70}
        stroke={BORDER}
        strokeWidth={0.75}
        strokeDasharray="2 5"
        style={fade(active)}
      />

      {ticks.map(({ x, y2 }, i) => (
        <line
          key={x}
          x1={x}
          y1={70}
          x2={x}
          y2={y2}
          stroke={GREY}
          strokeWidth={0.75}
          strokeLinejoin="miter"
          strokeMiterlimit={8}
          style={fade(active, i * 12)}
        />
      ))}

      <path
        d="M 14.00 55.78 Q 14.00 55.78 20.64 53.63 Q 27.28 51.48 33.92 53.63 Q 40.56 55.77 47.20 56.44 Q 53.84 57.10 60.48 53.10 Q 67.12 49.10 73.76 46.69 Q 80.40 44.28 87.04 44.80 Q 93.68 45.33 100.32 42.19 Q 106.96 39.05 113.60 33.03 Q 120.24 27.01 126.88 25.37 Q 133.52 23.73 140.16 24.98 Q 146.80 26.22 153.44 24.58 Q 160.08 22.94 166.72 22.05 Q 173.36 21.17 180.00 25.79 Q 186.64 30.41 193.28 34.81 Q 199.92 39.22 206.56 38.77 Q 213.20 38.32 219.84 38.51 Q 226.48 38.70 233.12 41.81 Q 239.76 44.92 246.40 44.77 Q 253.04 44.62 259.68 41.28 Q 266.32 37.93 272.96 38.77 Q 279.60 39.61 286.24 43.67 Q 292.88 47.72 299.52 48.17 Q 306.16 48.61 312.80 47.69 Q 319.44 46.78 326.08 49.92 Q 332.72 53.06 339.36 55.90 T 346.00 58.74"
        fill="none"
        stroke={GREEN}
        strokeWidth={1.25}
        strokeOpacity={0.92}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(393.16518096559804, active, 120)}
      />
    </svg>
  );
}

/** 04 — 4 grey curves fanning in from the left, converging to a point, continuing green to a pulsing terminal dot. */
export function SynthesizeDiagram({ active }: DiagramProps) {
  const branches: Array<{ d: string; length: number }> = [
    {
      d: "M 14.00 16.00 Q 14.00 16.00 67.00 18.34 Q 120.00 20.68 164.00 31.34 T 208.00 42.00",
      length: 216.31397225170207,
    },
    {
      d: "M 14.00 33.00 Q 14.00 33.00 67.00 33.81 Q 120.00 34.62 164.00 38.31 T 208.00 42.00",
      length: 213.7534224482758,
    },
    {
      d: "M 14.00 51.00 Q 14.00 51.00 67.00 50.19 Q 120.00 49.38 164.00 45.69 T 208.00 42.00",
      length: 213.7534224482758,
    },
    {
      d: "M 14.00 68.00 Q 14.00 68.00 67.00 65.66 Q 120.00 63.32 164.00 52.66 T 208.00 42.00",
      length: 216.31397225170207,
    },
  ];

  return (
    <svg viewBox="0 0 360 84" className="w-full" aria-hidden="true">
      {branches.map(({ d, length }, i) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke={GREY}
          strokeWidth={0.75}
          strokeLinejoin="round"
          strokeLinecap="round"
          style={draw(length, active, i * 60)}
        />
      ))}

      <line
        x1={208}
        y1={42}
        x2={332}
        y2={42}
        stroke={GREEN}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(124, active, 240)}
      />

      <circle cx={332} cy={42} r={4.5} fill={GREEN} style={fade(active, DRAW_MS)} />

      {active && <PulseRing cx={332} cy={42} r={10} />}
    </svg>
  );
}

/** 05 — a flat segment transitioning into an ascending curve, ending at a pulsing dot. */
export function DiscoverDiagram({ active }: DiagramProps) {
  return (
    <svg viewBox="0 0 360 84" className="w-full" aria-hidden="true">
      <line
        x1={14}
        y1={62}
        x2={132}
        y2={62}
        stroke={GREEN}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(118, active)}
      />
      <line
        x1={132}
        y1={62}
        x2={340}
        y2={62}
        stroke={GREY}
        strokeWidth={0.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(208, active, 80)}
      />
      <circle cx={132} cy={62} r={3.5} fill={GREEN} style={fade(active, 120)} />

      <path
        d="M 132.00 62.00 Q 132.00 62.00 164.00 55.00 Q 196.00 48.00 228.00 43.00 Q 260.00 38.00 281.00 31.50 T 302.00 25.00"
        fill="none"
        stroke={GREEN}
        strokeWidth={1.25}
        strokeOpacity={0.92}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={draw(191.68137147874506, active, 160)}
      />

      <circle cx={316} cy={20} r={3} fill={GREEN} style={fade(active, DRAW_MS)} />

      {active && <PulseRing cx={316} cy={20} r={9} />}
    </svg>
  );
}
