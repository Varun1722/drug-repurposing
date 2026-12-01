import type { VisionStep } from "./content";
import { ScrambleNumber } from "./ScrambleNumber";
import { VisionFigure } from "./VisionFigure";

interface VisionRowProps {
  step: VisionStep;
  /** Row position; drives the scramble start delay (90ms * index). */
  rowIndex: number;
}

/**
 * One `<li>`: number | title + description | animated figure. Class strings
 * are verbatim from the source (docs/specs/vision.spec.md). `font-light` on
 * the h3 is `font-normal` here: TWK Everett only ships 400/700 so the source
 * paints Regular; the Space Grotesk stand-in needs 400 to match.
 */
export function VisionRow({ step, rowIndex }: VisionRowProps) {
  return (
    <li className="grid grid-cols-[2.5rem_1fr] gap-x-4 gap-y-4 border-b border-[var(--dl-border)] py-4 tablet:grid-cols-[2.5rem_1fr_auto] tablet:items-start tablet:gap-x-6 tablet:gap-y-0">
      <ScrambleNumber text={step.index} startDelay={90 * rowIndex} />
      <div className="row-start-1 flex min-w-0 flex-col gap-2">
        <h3 className="text-headline-3 font-normal text-[var(--dl-fg)]">
          {step.title}
        </h3>
        <p className="max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl">
          {step.body}
        </p>
      </div>
      <div className="col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end">
        <div className="aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:max-w-[84px]">
          <VisionFigure variant={step.animation} label={step.title} />
        </div>
      </div>
    </li>
  );
}
