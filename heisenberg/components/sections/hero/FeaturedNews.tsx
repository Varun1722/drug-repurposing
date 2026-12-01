"use client";

import { useState } from "react";
import Image from "next/image";
import { FEATURED_LABEL, type FeaturedItem } from "./content";

type Direction = "next" | "prev";

const STEPPER_BUTTON =
  "grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]";

/**
 * Featured-news label + card link + 2-button stepper. Click-driven only: no
 * autoplay, no pause-on-hover, no keyboard handling beyond native buttons.
 * The card's inner content is remounted via `key={index}`, which replays the
 * `hero-featured-in-right|left` entrance (no exit animation, no cross-fade).
 */
export function FeaturedNews({ items }: { items: readonly FeaturedItem[] }) {
  const count = items.length;
  const [{ index, dir }, setState] = useState<{
    index: number;
    dir: Direction;
  }>({ index: 0, dir: "next" });

  const item = items[index];
  if (!item) return null;

  const goNext = () =>
    setState((s) => ({ index: (s.index + 1) % count, dir: "next" }));
  const goPrev = () =>
    setState((s) => ({ index: (s.index - 1 + count) % count, dir: "prev" }));

  return (
    <div className="pointer-events-auto">
      <div className="w-full lg:ml-auto lg:max-w-sm">
        <div className="mb-3">
          <span className="font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]">
            {FEATURED_LABEL}
          </span>
        </div>
        <div className="flex items-stretch gap-2">
          <a
            className="group flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] p-2 backdrop-blur-md transition-colors hover:border-[color-mix(in_srgb,var(--glass-stage-fg)_32%,transparent)]"
            href={item.url}
            {...(item.external
              ? { target: "_blank", rel: "noreferrer" }
              : undefined)}
          >
            <div
              key={index}
              className={`flex min-w-0 flex-1 items-start gap-3 ${
                dir === "prev"
                  ? "hero-featured-in-left"
                  : "hero-featured-in-right"
              }`}
            >
              <div className="relative aspect-square w-16 shrink-0 overflow-hidden rounded-md">
                <Image
                  src={item.cover}
                  alt=""
                  fill
                  sizes="128px"
                  loading="eager"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>
              <div className="flex min-h-[4.75rem] min-w-0 flex-1 flex-col gap-1">
                <span className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]">
                  {item.title}
                </span>
                {item.excerpt ? (
                  <span className="line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]">
                    {item.excerpt}
                  </span>
                ) : null}
              </div>
            </div>
          </a>
          {count > 1 ? (
            <div className="flex shrink-0 flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] backdrop-blur-md">
              <button
                type="button"
                aria-label="Next featured item"
                className={STEPPER_BUTTON}
                onClick={goNext}
              >
                <span aria-hidden="true">›</span>
              </button>
              <span
                aria-hidden="true"
                className="h-px bg-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)]"
              />
              <button
                type="button"
                aria-label="Previous featured item"
                className={STEPPER_BUTTON}
                onClick={goPrev}
              >
                <span aria-hidden="true">‹</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
