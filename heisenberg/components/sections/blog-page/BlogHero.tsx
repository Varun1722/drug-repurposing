import Image from "next/image";
import { BLOG } from "../blog/content";
import { BLOG_PAGE } from "./content";

/**
 * `/blog` hero banner — a `<header>` (not a `<section>`), static and
 * CSS-only: full-bleed image, two gradient scrims, bottom-anchored H1 + sub.
 * No parallax, no entrance animation, no canvas (spec § 1.2). Class strings are
 * verbatim from docs/blog/qa/dom-hero.html.
 *
 * `mt-[50px]` exists only because the fixed 50px nav is out of flow.
 *
 * Deviations from the source:
 *  - H1 `font-light` → `font-normal`: TWK Everett has no 300 face (the source
 *    paints Regular 400); Space Grotesk does, so 400 is what matches (same
 *    call as `PostCard` / `Blog.tsx`).
 *  - `loading="eager"` instead of `priority`: Next 16 deprecated `priority`
 *    (→ `preload`); the source image is simply non-lazy.
 */
export function BlogHero() {
  return (
    <header className="relative isolate mt-[50px] h-[240px] w-full overflow-hidden tablet:h-[300px] lg:h-[340px]">
      <Image
        alt=""
        src={BLOG_PAGE.hero.image}
        fill
        loading="eager"
        sizes="100vw"
        className="object-cover object-center"
      />
      <div
        className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/15"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent"
        aria-hidden="true"
      />
      <div className="relative z-10 mx-auto flex h-full max-w-[1440px] flex-col justify-end px-3 pb-8 tablet:px-8 tablet:pb-10 lg:px-4">
        <h1 className="text-balance text-headline-1 font-normal leading-[1.16] tracking-normal text-white tablet:text-headline-1-lg">
          {BLOG.heading}
        </h1>
        <p className="mt-3 max-w-[52ch] text-pretty text-body-lg leading-[1.6] text-white/80">
          {BLOG.intro}
        </p>
      </div>
    </header>
  );
}
