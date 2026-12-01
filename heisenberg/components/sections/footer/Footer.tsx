import "./footer.css";
import { ApiCta } from "./ApiCta";
import { ClosingCta } from "./ClosingCta";
import { SiteFooter } from "./SiteFooter";

/**
 * Footer unit = the last three children of `<main>` in the source:
 * `ApiCta` (r0), `ClosingCta` (r1), `SiteFooter` (r2). Renders as a bare
 * fragment — no wrapper element — so the page stacks the three roots directly
 * inside `<main>` (the preview route's `#preview-root > :nth-child(i+1)` maps
 * to r0/r1/r2). Server component; the only client boundary is
 * `ClosingCtaVisuals`.
 */
export function Footer() {
  return (
    <>
      <ApiCta />
      <ClosingCta />
      <SiteFooter />
    </>
  );
}
