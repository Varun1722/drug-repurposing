"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { StepDiagram, type StepDiagramVariant } from "./step-diagram";

export interface StepItemData {
  /** Pre-formatted two-digit ordinal, e.g. "01" — not a computed counter. */
  index: string;
  title: string;
  description: string;
  variant: StepDiagramVariant;
}

/**
 * One `<li>` in the steps `<ol>`. Layout is a plain stacked block (see
 * `index.tsx` for the grid/sticky mechanics that make this column scroll
 * past the pinned copy panel) — the only thing owned here is the one-time,
 * permanent reveal-on-scroll: starts at `opacity:0; translateY(18px)`,
 * animates to visible the first time it nears the viewport, then never
 * reverses (confirmed on the source even scrolling all the way back to the
 * top of the page). This is deliberately a *different*, non-reversible
 * observer from the diagram's own `data-animation-active` state below it.
 */
export function StepItem({ index, title, description, variant }: StepItemData) {
  const ref = useRef<HTMLLIElement>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || revealed) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -10% 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [revealed]);

  return (
    <li
      ref={ref}
      className={cn(
        "border-t border-bios-border py-4 first:border-t-0 first:pt-0 tablet:py-8"
      )}
      style={{
        opacity: revealed ? 1 : 0,
        transform: revealed ? "none" : "translateY(18px)",
        transition: "opacity 700ms ease-out, transform 700ms ease-out",
      }}
    >
      <div className="flex items-start gap-4 phone:gap-5 tablet:items-center tablet:gap-8">
        <span className="font-mono text-[11px] leading-[14.3px] tracking-[1.54px] text-bios-muted">
          {index}
        </span>
        <h3 className="text-pretty font-heading text-[18px] leading-[24.3px] font-light text-bios-fg tablet:text-[30px] tablet:leading-[33px] tablet:tracking-[-0.6px]">
          {title}
        </h3>
      </div>
      <div className="mt-3 max-w-2xl pl-0 phone:pl-[calc(1.25rem+2ch)] tablet:mt-4 tablet:pl-[calc(2rem+2ch)]">
        <p className="font-sans text-[14px] leading-[23.1px] text-bios-muted">
          {description}
        </p>
        <div className="mt-4 w-full max-w-[260px] tablet:mt-6 tablet:max-w-[360px]">
          <StepDiagram variant={variant} />
        </div>
      </div>
    </li>
  );
}
