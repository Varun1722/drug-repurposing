"use client";

import { Chart } from "./Chart";
import { Explorer } from "./Explorer";
import { useDesignEngineSelection } from "./useDesignEngineSelection";

/**
 * `#software` — "Generate → Filter → Shortlist" design-engine chart
 * section. Full architecture, exact classes, and copy per
 * docs/specs/software.spec.md. Entry point / client boundary for the
 * whole section — everything under sections/software/ is imported from
 * here, so only this file needs "use client".
 */
export function Software() {
  const { selected, select } = useDesignEngineSelection(true);

  return (
    <section
      id="software"
      className="px-3 py-14 phone:py-16 tablet:px-8 tablet:py-45 lg:px-4"
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16">
          <h2 className="text-balance font-heading text-[30px] font-light leading-[1.16] tracking-normal text-bios-fg tablet:text-[40px]">
            Software: Design binders with state-of-the-art AI
          </h2>
          <div className="flex flex-col gap-6">
            <p className="max-w-[48ch] text-pretty font-sans text-[18px] leading-[1.72] text-bios-muted">
              Three AI models generate candidates, then six filters cut a
              hundred designs down to the ten most likely to work — about 35
              minutes and $8 of compute per run.
            </p>
          </div>
        </div>

        <div className="mt-8 tablet:mt-20">
          <div className="flex flex-col gap-6 tablet:gap-10">
            <Chart selected={selected} onSelect={select} />
            <Explorer selected={selected} onSelect={select} />
          </div>
        </div>
      </div>
    </section>
  );
}

export default Software;
