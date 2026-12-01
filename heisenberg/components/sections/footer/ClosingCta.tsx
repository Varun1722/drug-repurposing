import { ClosingCtaVisuals } from "./ClosingCtaVisuals";
import { CLOSING_CTA } from "./content";

/**
 * "Bring medicines to patients faster" — 12th child of `<main>` (r1). The
 * `.cc-stage` frame (isolated, `overflow-hidden rounded-[32px]`) clips the
 * 720px pentagon (16px overflow top/bottom at >=1024) and scopes the canvas'
 * `screen` blend. Server component; the client boundary is
 * `ClosingCtaVisuals` (an `absolute inset-0` layer under the z-[4] content).
 */
export function ClosingCta() {
  const [line1, line2] = CLOSING_CTA.heading;
  return (
    <section
      aria-label={CLOSING_CTA.ariaLabel}
      className="pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 "
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]">
          <ClosingCtaVisuals />
          <div className="relative z-[4] flex flex-col items-center gap-8">
            {/* font-light → font-normal (Everett 400/700 only; see ApiCta). */}
            <h2 className="max-w-2xl text-headline-1 font-normal text-[var(--cc-stage-fg)] tablet:text-headline-1-lg">
              {line1}
              <br />
              {line2}
            </h2>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {/* The source opens chat.bio.xyz in a new tab (`target="_blank"`); the
                  clone's CTA is the local /login page, so it opens in the same tab. */}
              <a
                href={CLOSING_CTA.cta.href}
                className="inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]"
              >
                {CLOSING_CTA.cta.label}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
