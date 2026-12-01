"use client";

import { useRef, type ReactNode } from "react";
import { SyncIcon } from "@/components/icons";
import { LOOP_LABEL } from "./content";
import { LoopCirculationCanvas } from "./LoopCirculationCanvas";
import { useAnimationActivity } from "./useAnimationActivity";

/**
 * Client boundary. The tinted rounded box holding cards 04-09. It has NO CSS
 * border — the dashed outline is painted by the canvas, which reads its
 * stroke colour from this element's inline `color` (keep the inline style).
 * `data-animation-active` mirrors whether the canvas rAF loop is running
 * (loop group ≥20% visible, tab visible, reduced-motion off).
 */
export function IterativeLoopGroup({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { active, reducedMotion } = useAnimationActivity(ref, { amount: 0.2 });

  return (
    <div
      ref={ref}
      data-animation-active={active ? "true" : "false"}
      className="relative flex min-w-0 flex-[2.1] flex-col items-stretch gap-1 overflow-visible rounded-md px-2 py-0 bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))] phone:gap-1 phone:px-2.5 tablet:flex-row tablet:gap-1 tablet:px-1.5 tablet:py-0"
      style={{
        color: "color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))",
      }}
    >
      <LoopCirculationCanvas active={active} reducedMotion={reducedMotion} />
      <p className="absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]">
        <span className="pipeline-loop-icon inline-flex size-[18px] shrink-0 items-center justify-center">
          <SyncIcon />
        </span>
        {LOOP_LABEL}
      </p>
      <div className="relative z-10 flex min-w-0 flex-1 flex-col items-stretch gap-1 tablet:flex-row tablet:gap-1">
        {children}
      </div>
    </div>
  );
}
