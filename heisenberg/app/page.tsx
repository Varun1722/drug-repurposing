import { Nav } from "@/components/sections/nav";
import { Hero } from "@/components/sections/hero";
import { LegibilityCurve } from "@/components/sections/legibility-curve";
import { Vision } from "@/components/sections/vision";
import { Software } from "@/components/sections/software";
import { MoreTools } from "@/components/sections/more-tools";
import { Pipeline } from "@/components/sections/pipeline";
import { HowItWorks } from "@/components/sections/how-it-works";
import { Blog } from "@/components/sections/blog";
import { Faq } from "@/components/sections/faq";
import { Footer } from "@/components/sections/footer";

/**
 * Assembled page — Phase 5. Sections appear in the source's DOM order
 * (docs/qa/sections/README.md), and `<main>` / the `#hero` wrapper carry the
 * source's own classes so its structure — the fixed `<nav>` nested inside
 * `#hero`, `<footer>` as the last child of `<main>` — is reproduced as-is.
 *
 * Hardware (`#hardware`, between More-tools and Pipeline) is intentionally
 * not built yet, so the nav's "Hardware" link (`#hardware`) has no target.
 * Page-level behaviors need nothing extra here: the nav is `position: fixed`
 * inside `Nav`, and smooth scrolling is native CSS (`globals.css`, gated on
 * `prefers-reduced-motion`) — the source uses no Lenis/GSAP.
 */
export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col overflow-x-clip">
      <div id="hero" className="relative">
        <Nav />
        <Hero />
      </div>
      <LegibilityCurve />
      <Vision />
      <Software />
      <MoreTools />
      {/* <Hardware /> — not built yet */}
      <Pipeline />
      <HowItWorks />
      <Blog />
      <Faq />
      <Footer />
    </main>
  );
}
