import type { ReasoningDecision } from "@/lib/types";
import { CentralIcon } from "../icons";
import { BTN_OUTLINE, BTN_PRIMARY, CODE } from "./ui";

function title(d: ReasoningDecision): string {
  if (d.action === "expand_3d_similar") return "Search structurally similar compounds";
  if (d.action === "expand_class") return d.drugClass ? `Widen to the ${d.drugClass} class` : "Widen to a drug class";
  return "Continue to the report";
}

/**
 * The reasoning step's proposal to widen the search, which the user must approve or skip.
 * Approving starts another docking round on the paid docking service, so the card says which
 * round that would be.
 */
export function ExpansionGate({
  decision,
  round,
  maxRounds,
  onApprove,
  onSkip,
}: {
  decision: ReasoningDecision;
  round: number;
  maxRounds: number;
  onApprove?: () => void;
  onSkip?: () => void;
}) {
  const names = decision.drugNames ?? [];
  return (
    <section aria-label="Expansion needs approval" className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
      <div className="flex items-start gap-2">
        <CentralIcon name="IconSparklesTwo" className="mt-0.5 size-4 shrink-0 text-amber-400" />
        <div className="min-w-0">
          <h3 className="font-semibold text-foreground text-sm">{title(decision)}</h3>
          <p className="mt-1 text-muted-foreground text-xs">{decision.rationale}</p>
        </div>
      </div>

      {decision.hypothesis && (
        <div>
          <p className="text-[10px] text-muted-foreground uppercase leading-none tracking-wider">Hypothesis</p>
          <p className="mt-1 text-foreground text-xs">{decision.hypothesis}</p>
        </div>
      )}

      {decision.action === "expand_3d_similar" && decision.seedCids && decision.seedCids.length > 0 && (
        <p className="text-muted-foreground text-xs">
          Using {decision.seedCids.length} top-scoring compound{decision.seedCids.length === 1 ? "" : "s"} as the starting point.
        </p>
      )}

      {names.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {names.slice(0, 8).map((n) => (
            <code key={n} className={`${CODE} text-foreground`}>
              {n}
            </code>
          ))}
          {names.length > 8 && <span className="text-[10px] text-muted-foreground">+{names.length - 8} more</span>}
        </div>
      )}

      <p className="text-[10px] text-muted-foreground">
        Approving docks the new compounds as round {round + 1} of {maxRounds}, on the docking service.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={BTN_PRIMARY} onClick={onApprove}>
          Approve
        </button>
        <button type="button" className={BTN_OUTLINE} onClick={onSkip}>
          Skip
        </button>
      </div>
    </section>
  );
}
