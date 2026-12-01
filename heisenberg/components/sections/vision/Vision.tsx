import { HEADING, STEPS } from "./content";
import { VisionRow } from "./VisionRow";

/**
 * "The vision: from a design on screen to a vial in your hand." — 3-row
 * Design / Build / Treat list with in-view-gated Lottie figures. Plain
 * `<section>` with no id / aria-label (not an anchor target), rendered as a
 * direct child of `<main>`. Server component; only ScrambleNumber and
 * VisionFigure are client leaves. Spec: docs/specs/vision.spec.md.
 *
 * Deviation from the source class strings: `font-light` -> `font-normal` on
 * the h2 / h3 (TWK Everett has no 300 face, so the source paints Regular 400).
 * The trailing space in the section's class attribute is in the source too.
 */
export function Vision() {
  return (
    <section className="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">
      <div className="mx-auto w-full max-w-[1440px]">
        <h2 className="max-w-none text-balance text-headline-1 font-normal text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg">
          {HEADING}
        </h2>
        <ol className="mt-8 border-t border-[var(--dl-border)] tablet:mt-12">
          {STEPS.map((step, i) => (
            <VisionRow key={step.index} step={step} rowIndex={i} />
          ))}
        </ol>
      </div>
    </section>
  );
}
