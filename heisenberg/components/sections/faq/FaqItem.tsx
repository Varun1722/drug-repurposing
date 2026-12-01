"use client";

import { useState } from "react";

interface FaqItemProps {
  index: number;
  question: string;
  answer: string;
}

/**
 * One accordion row. Hand-rolled (NOT Radix), exactly as the source: each row
 * owns an independent `open` boolean, so several rows can be open at once.
 * The panel is always mounted and never `hidden`/`inert` (closed answers stay
 * in the accessibility tree, as in the source) — it is clipped by a 0fr grid
 * track + an `overflow-hidden` child, and animates `grid-template-rows`
 * 0fr <-> 1fr over 300ms ease-out. The "+" is the same glyph rotated 45deg
 * through the CSS `rotate` property (`rotate-45`), it is never swapped.
 * ids are deterministic (`faq-button-N` / `faq-panel-N`), not `useId()`.
 */
export function FaqItem({ index, question, answer }: FaqItemProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border-b border-border-default">
      <button
        type="button"
        id={`faq-button-${index}`}
        aria-expanded={open}
        aria-controls={`faq-panel-${index}`}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7"
      >
        <span>{question}</span>
        <span
          className={`mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out ${open ? "rotate-45" : ""}`}
          aria-hidden="true"
        >
          +
        </span>
      </button>
      <div
        id={`faq-panel-${index}`}
        role="region"
        aria-labelledby={`faq-button-${index}`}
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <p className="max-w-[68ch] pb-6 text-body-lg text-fg-secondary">
            {answer}
          </p>
        </div>
      </div>
    </div>
  );
}
