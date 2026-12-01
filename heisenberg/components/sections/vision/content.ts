/**
 * Verbatim copy for the "The vision" section (docs/specs/vision.spec.md,
 * "Content (verbatim)"). `animation` selects which Lottie file a row plays:
 * fold -> design.dark.json, chain -> build.dark.json, body -> treat.dark.json.
 */

export type FigureVariant = "fold" | "chain" | "body";

export interface VisionStep {
  index: string;
  title: string;
  body: string;
  animation: FigureVariant;
}

export const HEADING =
  "The vision: from a design on screen to a vial in your hand.";

export const STEPS: readonly VisionStep[] = [
  {
    index: "01",
    title: "Design",
    body: "Model a target, design a binder, and watch it fold on screen.",
    animation: "fold",
  },
  {
    index: "02",
    title: "Build",
    body: "HOUSE hardware turns the best designs into real vials, unattended.",
    animation: "chain",
  },
  {
    index: "03",
    title: "Treat",
    body: "A validated candidate becomes a therapy. The loop closes.",
    animation: "body",
  },
];

/**
 * Lottie data (bodymovin 5.7.0, 208x208, 240 frames @ 60fps = 4.0s loop),
 * served from /public/vision. The `*.dark.json` files already carry the
 * source's runtime layer-name recolor for the dark theme (strand/core green,
 * dot-a/wave-mid blue, wave-top yellow, needle pink, everything else white).
 */
export const LOTTIE_SRC: Record<FigureVariant, string> = {
  fold: "/vision/design.dark.json",
  chain: "/vision/build.dark.json",
  body: "/vision/treat.dark.json",
};
