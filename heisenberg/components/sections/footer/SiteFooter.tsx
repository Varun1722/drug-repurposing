import { BioWordmark, BiosWordmark } from "@/components/icons";
import { FooterLinkColumn } from "./FooterLinkColumn";
import {
  ECOSYSTEM_LINKS,
  FOOTER_BRAND,
  FOOTER_LEGAL,
  PLATFORM_LINKS,
} from "./content";

const FOCUS_RING =
  "focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

/**
 * Site `<footer>` — 13th child of `<main>` (r2; a `<footer>` nested in
 * `<main>`, as on the source). Static server component. Below `lg:` it is a
 * stacked column; from 1024px the brand column and link grid sit on one row
 * (`justify-between`). The HOUSE / Bio wordmarks reuse `icons.tsx`.
 *
 * `showAttribution` (default `true`, so the homepage is unchanged) controls the
 * third bottom-row item, the CC BY 3.0 favicon credit. The live `/blog` footer
 * renders only "© 2026 BIO" and the locations, so `/blog` passes `false` to match
 * it. That item is a licence credit for `/icon.svg`: keep it on at least one
 * page of the site.
 */
export function SiteFooter({
  showAttribution = true,
}: {
  showAttribution?: boolean;
} = {}) {
  return (
    <footer className="mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4">
      <div className="mx-auto max-w-[1440px] py-14 lg:py-20">
        <div className="flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
          <div className="flex flex-col">
            <div className="flex items-center gap-3">
              <a
                aria-label={FOOTER_BRAND.homeLabel}
                className={`inline-flex items-center text-white ${FOCUS_RING}`}
                href={FOOTER_BRAND.homeHref}
              >
                <BiosWordmark className="h-5 w-auto" />
              </a>
              <a
                href={FOOTER_BRAND.byHref}
                target="_blank"
                rel="noreferrer"
                aria-label={FOOTER_BRAND.byLabel}
                className={`group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green ${FOCUS_RING}`}
              >
                <span className="font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg">
                  by
                </span>
                <BioWordmark className="h-3.5 w-auto text-green transition-colors group-hover:text-bg" />
              </a>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16">
            <FooterLinkColumn label="Platform" links={PLATFORM_LINKS} />
            <FooterLinkColumn label="Ecosystem" links={ECOSYSTEM_LINKS} />
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between">
          <span className="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">
            {FOOTER_LEGAL.copyright}
          </span>
          <span className="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">
            {FOOTER_LEGAL.locations}
          </span>
          {showAttribution ? (
            <a
              href="https://bioicons.com"
              target="_blank"
              rel="noreferrer"
              className="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted"
            >
              Favicon: collagen by Servier, CC BY 3.0
            </a>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
