import { Fragment } from "react";
import { IterativeLoopGroup } from "./IterativeLoopGroup";
import { LOOP_STAGES, PRE_LOOP_STAGES } from "./content";
import { StageArrow } from "./StageArrow";
import { StageCard } from "./StageCard";

/**
 * `>=800px` rendering: [cards 01-03] → [ITERATIVE LOOP: cards 04-09]. Widths
 * come purely from nested flex (`flex-1` vs `flex-[2.1]`, 12px arrows) — do
 * not hard-code card widths. The 03→04 arrow is a direct child of the row
 * (outside both groups); there is no arrow after 09.
 *
 * Server component: the cards/arrows enter the client `IterativeLoopGroup`
 * as `children`.
 */
export function DesktopStageFlow() {
  return (
    <div className="hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex">
      <div className="flex min-w-0 flex-1 items-stretch gap-1">
        {PRE_LOOP_STAGES.map((stage, i) => (
          <Fragment key={stage.n}>
            {i > 0 ? <StageArrow /> : null}
            <StageCard {...stage} />
          </Fragment>
        ))}
      </div>
      <StageArrow />
      <IterativeLoopGroup>
        {LOOP_STAGES.map((stage, i) => (
          <Fragment key={stage.n}>
            {i > 0 ? <StageArrow /> : null}
            <StageCard {...stage} />
          </Fragment>
        ))}
      </IterativeLoopGroup>
    </div>
  );
}
