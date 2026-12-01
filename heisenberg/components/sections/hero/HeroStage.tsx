"use client";

import { useRef, type ReactNode } from "react";
import { HeroMesh } from "./HeroMesh";
import { HeroMolecule } from "./HeroMolecule";
import { MoleculeLegend } from "./MoleculeLegend";
// Amoeba-like outline layer, currently disabled (see the commented block below).
// import { HeroSymbol } from "./HeroSymbol";
import {
  HeroActivityContext,
  useAnimationActivity,
} from "./useAnimationActivity";

interface HeroStageProps {
  /** Server-rendered `<h1>` (per-letter reveal markup). */
  title: ReactNode;
  /** Server-rendered subtitle `<p>`. */
  subtitle: ReactNode;
  /** Featured-news card (client leaf). */
  aside: ReactNode;
  /** Slot inside the z-[2] layer: the matrix rain (client leaf, may render nothing). */
  underlay: ReactNode;
}

/**
 * `section.glass-stage`: owns the animation-activity gate
 * (`data-animation-active`), the full-bleed background stack and the padded
 * foreground grid. Every wrapper div in the background stack is load-bearing:
 * the rain's `screen` and the symbol's `overlay` blend modes only stay visual
 * no-ops because each sits inside its own stacking context.
 */
export function HeroStage({ title, subtitle, aside, underlay }: HeroStageProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const { active, reducedMotion } = useAnimationActivity(sectionRef);

  return (
    <section
      ref={sectionRef}
      aria-label="Hero"
      data-animation-active={active ? "true" : "false"}
      className="glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4"
    >
      <HeroActivityContext.Provider value={{ active, reducedMotion }}>
        <div className="hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden">
          <div className="absolute inset-0 z-[1]">
            <HeroMesh active={active} reducedMotion={reducedMotion} />
          </div>
          <div className="absolute inset-0 z-[2]">{underlay}</div>
          <div
            className="absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_70%_at_50%_50%,color-mix(in_srgb,var(--glass-stage-bg)_28%,transparent),var(--glass-stage-bg))]"
            aria-hidden="true"
          />
          {/* Amoeba-like outline (HeroSymbol) — disabled, not deleted.
              To restore: uncomment this block and the HeroSymbol import above.
          <div className="absolute inset-0 z-[4]">
            <HeroSymbol active={active} reducedMotion={reducedMotion} />
          </div>
          */}
          {/*
            Molecule layer (NGL: HIV-1 protease + indinavir, PDB 1HSG),
            screen-blended over the aurora mesh above. Additive: to go back to
            the plain gradient, delete this block (and the HeroMolecule import).
          */}
          {/* `mix-blend-screen` must sit on THIS z-indexed wrapper (it forms
              the stacking context); on an inner element it would only blend
              with its own children and the black canvas would hide the mesh. */}
          <div className="pointer-events-none absolute inset-0 z-[4] mix-blend-screen">
            <HeroMolecule active={active} reducedMotion={reducedMotion} />
          </div>
        </div>
        <div className="relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]">
          {/* Key for the molecule layer (shown only once it has loaded). */}
          <MoleculeLegend />
          <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10">
            <div className="flex flex-col justify-end lg:col-span-7 lg:pb-[72px]">
              {title}
              {subtitle}
            </div>
            <div className="flex flex-col justify-end lg:col-span-5 lg:pb-[40px]">
              {aside}
            </div>
          </div>
        </div>
      </HeroActivityContext.Provider>
    </section>
  );
}
