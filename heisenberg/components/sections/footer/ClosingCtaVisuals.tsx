"use client";

import { useRef } from "react";
import { PixelGrid } from "./PixelGrid";
import { ProtocolPentagon } from "./ProtocolPentagon";
import { useAnimationActivity } from "./use-animation-activity";

/**
 * Client boundary of the footer unit. Owns the shared activity gate
 * (IntersectionObserver threshold 0 + page visibility + reduced motion) and
 * mirrors it as `data-animation-active` for QA hooks. DOM order is z-order:
 * pentagon wrapper first, canvas second (both under the z-[4] content stack).
 */
export function ClosingCtaVisuals() {
  const ref = useRef<HTMLDivElement>(null);
  const { active, reducedMotion } = useAnimationActivity(ref);

  return (
    <div
      ref={ref}
      data-animation-active={active ? "true" : "false"}
      className="pointer-events-none absolute inset-0"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid place-items-center"
      >
        <ProtocolPentagon
          active={active}
          reducedMotion={reducedMotion}
          idPrefix="cta-penta"
          svgClassName="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto"
        />
      </div>
      <PixelGrid active={active} reducedMotion={reducedMotion} />
    </div>
  );
}
