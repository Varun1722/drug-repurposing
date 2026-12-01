"use client";

import { useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import {
  AnalyzeDiagram,
  DiscoverDiagram,
  PlanDiagram,
  SearchDiagram,
  SynthesizeDiagram,
} from "./diagrams";

export type StepDiagramVariant =
  | "plan"
  | "search"
  | "analyze"
  | "synthesize"
  | "discover";

const DIAGRAM_BY_VARIANT: Record<StepDiagramVariant, ComponentType<{ active: boolean }>> = {
  plan: PlanDiagram,
  search: SearchDiagram,
  analyze: AnalyzeDiagram,
  synthesize: SynthesizeDiagram,
  discover: DiscoverDiagram,
};

/**
 * Wraps a step's decorative SVG in the source's own `data-animation-active`
 * state — a SEPARATE, re-triggerable observer from the text reveal in
 * `step-item.tsx`. Unlike the text reveal, this one never disconnects: it
 * flips back to `false` (un-drawing) when the diagram scrolls out of a
 * stricter "substantially visible" window, and back to `true` again if it
 * re-enters — multiple steps' diagrams can be active at once, this is not a
 * single current-step spotlight.
 */
export function StepDiagram({ variant }: { variant: StepDiagramVariant }) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => setActive(entry.isIntersecting),
      { threshold: 0.6 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const Diagram = DIAGRAM_BY_VARIANT[variant];

  return (
    <div data-animation-active={active} ref={ref}>
      <Diagram active={active} />
    </div>
  );
}
