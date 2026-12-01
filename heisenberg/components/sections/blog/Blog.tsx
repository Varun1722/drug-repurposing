import "./blog.css";
import { BLOG } from "./content";
import { PostCard } from "./PostCard";

/**
 * `#blog` — "Research notes and logs." Fully static + hover-only (no reveal
 * animation, no timers, no state), so this is a Server Component with no
 * client boundary. Class strings are verbatim from the source
 * (docs/specs/blog.spec.md), including the trailing spaces the source leaves
 * on the two grid class lists (irrelevant to rendering, omitted here).
 *
 * Deviation: `font-light` on the h2 is `font-normal` — TWK Everett only ships
 * 400/700 so the source's 300 paints Regular; Space Grotesk has a true 300.
 */
export function Blog() {
  return (
    <section
      id="blog"
      className="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45"
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16">
          <h2 className="text-balance text-headline-1 font-normal leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">
            {BLOG.heading}
          </h2>
          <div className="flex flex-col gap-6">
            <p className="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">
              {BLOG.intro}
            </p>
          </div>
        </div>
        <div className="mt-10">
          <div className="flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3">
            {BLOG.posts.map((post) => (
              <PostCard key={post.href} post={post} />
            ))}
          </div>
        </div>
        <div className="mt-6 flex justify-end">
          <a
            className="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary"
            href={BLOG.viewAll.href}
          >
            {BLOG.viewAll.label} <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </section>
  );
}
