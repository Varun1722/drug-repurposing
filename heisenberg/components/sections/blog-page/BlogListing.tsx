"use client";

import { useState } from "react";
import "../blog/blog.css";
import { BLOG } from "../blog/content";
import { PostCard } from "../blog/PostCard";
import { BLOG_FILTERS, BLOG_PAGE, type BlogFilterId } from "./content";

const PILL_BASE =
  "rounded-full px-4 py-1.5 font-mono text-label-mono uppercase transition-colors";
// The active pill has NO border, so it is 2px shorter than the inactive ones
// (26.3px vs 28.3px) and sits 1px lower under `items-center`. That is the
// source's behaviour — do not normalise it.
const PILL_ACTIVE = "bg-[var(--blog-pill-bg)] text-[var(--blog-pill-fg)]";
const PILL_INACTIVE =
  "border border-border-default bg-[var(--blog-cover-muted)] text-fg-secondary hover:text-fg";

/**
 * `/blog` filter bar + card grid + empty state. The one client island on the
 * page: the filter is plain local state — no URL sync, no network, no
 * transition; the swap is instant (spec § 5.2, measured frame-by-frame).
 *
 * The "N entries" chip is the TOTAL post count and deliberately does not
 * follow the filter (the live page keeps reading "2 entries" while Papers /
 * Models show nothing). No custom focus styles: the source relies on the
 * browser default ring.
 *
 * Class strings are verbatim from docs/blog/qa/dom-listing*.html.
 */
export function BlogListing() {
  const [active, setActive] = useState<BlogFilterId>("all");

  const posts =
    active === "all"
      ? BLOG.posts
      : BLOG.posts.filter((post) => post.tag.toLowerCase() === active);

  return (
    <section className="blog-theme px-3 pt-12 pb-24 tablet:px-8 lg:px-4">
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="mt-10">
          <div className="flex flex-wrap items-center gap-2">
            {BLOG_FILTERS.map((filter) => {
              const pressed = filter.id === active;
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => setActive(filter.id)}
                  className={`${PILL_BASE} ${pressed ? PILL_ACTIVE : PILL_INACTIVE}`}
                >
                  {filter.label}
                </button>
              );
            })}
            <span
              className={`${PILL_BASE} border border-dashed border-border-strong text-fg-muted`}
            >
              {BLOG.posts.length} entries
            </span>
          </div>
          {posts.length > 0 ? (
            <div className="mt-8 flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3">
              {posts.map((post) => (
                <PostCard key={post.href} post={post} />
              ))}
            </div>
          ) : (
            <p className="mt-10 font-mono text-body text-fg-muted">
              {BLOG_PAGE.empty}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
