import { API_CTA } from "./content";

/**
 * "Build with the HOUSE API" — 11th child of `<main>` in the source (r0).
 * Static server component. Note the wrapper div owns `uppercase` (and the
 * mono/label type): both the eyebrow span and the pill link inherit it, so the
 * `<a>` itself deliberately carries no `uppercase` class.
 */
export function ApiCta() {
  return (
    <section
      aria-label={API_CTA.ariaLabel}
      className="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
          {/* font-light → font-normal: TWK Everett only ships 400/700, so the
              source's 300 paints Regular; Space Grotesk needs 400 to match. */}
          <h2 className="text-balance text-headline-1 font-normal leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">
            {API_CTA.heading}
          </h2>
          <div className="flex flex-col gap-6">
            <p className="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">
              {API_CTA.body}
            </p>
            <div className="flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2">
              <span>{API_CTA.eyebrow}</span>
              <a
                href={API_CTA.cta.href}
                className="inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4"
              >
                {API_CTA.cta.label}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
