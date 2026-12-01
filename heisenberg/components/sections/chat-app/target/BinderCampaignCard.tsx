"use client";

import { money } from "./ExplorationDepth";
import { startBinderRun, useRunView, useRuns } from "./binder-run";
import { estimate, toggleCampaignSettings, useDrafts, useTargetPanel } from "./target-store";
import type { TargetResult } from "./target-types";
import { CentralIcon } from "../icons";

/**
 * Shown under the Target Analysis answer, and again if the run fails: the
 * "Run binders against {gene}?" hand-off (docs/chat/authed/TARGET-ANALYSIS-RECON.md
 * § Thread). It is the Binder Design tool's campaign card, driven by the same
 * draft the result panel edits.
 */

const BTN =
  "inline-flex items-center justify-center whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] h-8 rounded-md gap-1.5 px-3";

/** shortcut: the signed-in user's balance is not modelled; a fixed placeholder is shown. */
const BALANCE = 20;

const usd = (n: number) => `$${n.toFixed(2)} USD`;

export function BinderCampaignCard({ convId, result }: { convId: string; result: TargetResult }) {
  const draft = useDrafts()[convId];
  const { settingsHidden } = useTargetPanel();
  const view = useRunView(useRuns()[convId]);
  // The card gives way to the run view while a run is active and returns if it fails.
  if (!draft || (view && view.status !== "failed")) return null;
  const { target, contactPdbId, contactChain } = result.metadata;
  const est = estimate(draft);
  const engineNames = est.perEngine.map((e) => e.name).join(", ");
  const rawLine = (name: string, raw: number, variable: boolean) =>
    variable ? `${name} · variable raw output; actual output can be higher or lower` : `${name} · ${raw} expected raw`;

  return (
    <div className="mt-4 space-y-2">
      <div className="font-serif text-base text-foreground/90 leading-relaxed" data-testid="binder-campaign-card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium text-base">Run binders against {target.geneName}?</p>
          </div>
        </div>
        <div className="mt-2">
          <div className="space-y-2 leading-relaxed">
            <p className="text-muted-foreground text-sm">
              {target.uniprotId} · {contactPdbId} · chain {contactChain} · {draft.binderLength[0]}–{draft.binderLength[1]} aa ·{" "}
              {engineNames}
            </p>
            <p className="text-muted-foreground text-sm">MD: Disabled for this run</p>
            <section aria-label="Campaign coverage" className="space-y-2 text-base leading-relaxed">
              <p>Requested objectives were not recorded. Coverage of your full request is unknown.</p>
              <details>
                <summary className="w-fit cursor-pointer text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  Request and estimate details
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="space-y-2 text-muted-foreground text-sm">
                    <p>
                      Exploration units: {draft.budget} · Raw-design planning estimate: {est.raw}
                    </p>
                    <p>Exploration units are not a dollar limit or a guaranteed number of outputs.</p>
                    <ul className="space-y-1">
                      {est.perEngine.map((e) => (
                        <li key={e.id}>{rawLine(e.name, e.expectedRaw, e.id === "bindcraft2")}</li>
                      ))}
                    </ul>
                    <p>RFd3 expects eight raw outputs per exploration unit.</p>
                  </div>
                </div>
              </details>
            </section>
            <p>BindCraft2 generation cost and time are excluded from this estimate.</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 font-sans text-sm">
          <div className="min-w-0 space-y-1">
            <p className="font-medium text-foreground tabular-nums">
              Estimated subtotal: {money(est.cost).replace("~", "")} · Completion time unknown
            </p>
            <div aria-live="polite" className="space-y-2">
              <dl className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Required to start</dt>
                  <dd className="text-right font-medium tabular-nums">{usd(est.cost)}</dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Available balance</dt>
                  <dd className="text-right font-medium tabular-nums">{usd(BALANCE)}</dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-slot="button"
              data-variant="ghost"
              onClick={toggleCampaignSettings}
              className={`${BTN} hover:bg-accent hover:text-accent-foreground`}
            >
              <CentralIcon name="IconChevronBottom" className={`size-3.5 transition-transform ${settingsHidden ? "-rotate-90" : ""}`} />
              {settingsHidden ? "Show settings" : "Hide settings"}
            </button>
            <button
              type="button"
              data-slot="button"
              data-variant="default"
              disabled={est.cost > BALANCE || draft.engines.length === 0}
              onClick={() => startBinderRun(convId)}
              className={`${BTN} bg-primary text-primary-foreground hover:bg-primary/90`}
            >
              Start binder run
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
