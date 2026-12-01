"use client";

import { useRef } from "react";
import { DESKTOP_CONFIG, PHONE_CONFIG } from "./cells";
import { HEADING, MILESTONES, RANGE_LABEL } from "./content";
import { Curve } from "./Curve";
import { DotMatrix } from "./DotMatrix";
import { revealInsetPct, SCALE_COLS } from "./geometry";
import { Marker } from "./Marker";
import { MomentList } from "./MomentList";
import { MomentPanel } from "./MomentPanel";
import { TickRow } from "./TickRow";
import { useAnimationActivity } from "./useAnimationActivity";
import { useIsPhone } from "./useIsPhone";
import { useLegibilityState } from "./useLegibilityState";
import { useShootingStars } from "./useShootingStars";
import "./legibility-curve.css";

/**
 * "Biology's legibility curve" — `main > *:nth-child(2)`. One client state
 * machine (hover ?? selected ?? autoplay) driving the dot matrix, curve,
 * markers, tick labels and the caption / selected panel. Spec:
 * docs/specs/legibility-curve.spec.md. This is the only "use client" file;
 * everything else is imported into this client tree.
 */
export function LegibilityCurve() {
  const sectionRef = useRef<HTMLElement>(null);
  const { active, reducedMotion } = useAnimationActivity(sectionRef);
  const isPhone = useIsPhone();
  const config = isPhone ? PHONE_CONFIG : DESKTOP_CONFIG;

  const { current, selected, onHover, onSelect, close } =
    useLegibilityState(active);

  // Selecting 2026 reveals the whole curve, same as nothing selected.
  const selectedMilestone =
    selected === null ? undefined : MILESTONES.find((m) => m.year === selected);
  const revealCol =
    selectedMilestone && selectedMilestone.year !== "2026"
      ? selectedMilestone.col
      : SCALE_COLS;
  const insetPct = revealInsetPct(revealCol);
  const animateClip = !reducedMotion;

  const stars = useShootingStars(active, config, revealCol);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="science-activity-title"
      data-animation-active={active ? "true" : "false"}
      className="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="mb-3 flex items-baseline justify-between gap-4 phone:mb-4 tablet:mb-5">
          <h2
            id="science-activity-title"
            className="max-w-[12rem] text-balance text-headline-3 font-normal text-fg phone:max-w-none tablet:text-headline-3"
          >
            {HEADING}
          </h2>
          <span className="font-mono text-body uppercase tracking-[0.14em] text-fg-muted">
            {RANGE_LABEL}
          </span>
        </div>

        <div className="sci-monitor w-full ">
          <div
            className={`sci-chart relative min-h-[128px] phone:min-h-[152px] tablet:min-h-0${reducedMotion ? "" : " sci-animate"}`}
          >
            <DotMatrix
              config={config}
              insetPct={insetPct}
              stars={stars}
              animateClip={animateClip}
            />
            <Curve insetPct={insetPct} animateClip={animateClip} />
            {MILESTONES.map((m, i) => (
              <Marker
                key={m.year}
                milestone={m}
                index={i}
                isActive={m.year === current}
                isSelected={m.year === selected}
                isFuture={m.col > revealCol}
                onHover={onHover}
                onSelect={onSelect}
              />
            ))}
          </div>
          <TickRow current={current} revealCol={revealCol} />
        </div>

        <div className="mt-8 min-h-12">
          {selectedMilestone ? (
            <MomentPanel
              key={selectedMilestone.year}
              milestone={selectedMilestone}
              onClose={close}
            />
          ) : (
            <MomentList current={current} onHover={onHover} />
          )}
        </div>
      </div>
    </section>
  );
}
