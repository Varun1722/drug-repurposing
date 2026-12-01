/**
 * Left column of `#how-it-works` — headline, intro copy, and the "Learn
 * more" CTA. Pins via `tablet:sticky tablet:top-[74px]` at >=800px; below
 * that it's inert (`position: static`) and this block simply stacks above
 * the steps list in normal DOM order. No JS needed here — the pin distance
 * itself falls out of the parent CSS Grid's `items-start` sizing (see
 * `index.tsx`), and the CTA's hover swap is plain CSS.
 */
export function StickyPanel() {
  return (
    <div className="tablet:sticky tablet:top-[74px]">
      <h2 className="max-w-md text-balance font-heading text-[30px] leading-[33px] tracking-[-0.6px] font-light text-bios-fg tablet:text-[40px] tablet:leading-[44px] tablet:tracking-[-0.8px]">
        A literature agent that does the reading
      </h2>
      <p className="mt-3 max-w-md font-sans text-[14px] leading-[23.1px] text-bios-muted tablet:mt-4">
        Ask a research question. HOUSE plans the work, reads the papers, runs
        the analysis, and gives you a cited answer, then suggests what to do
        next. You steer.
      </p>
      <div className="mt-6">
        <a
          href="https://ai.bio.xyz/blog/introducing-bios"
          className="inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-[11px] leading-[14.3px] tracking-[1.54px] text-bios-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4"
        >
          Learn more
        </a>
      </div>
    </div>
  );
}
