"use client";

import { Popover } from "radix-ui";
import { CentralIcon } from "../icons";
import { useChatShell } from "../ChatShellProvider";
import { Collapsible, Facts } from "./Collapsible";
import { DEPTHS, estimate } from "./target-store";
import type { BinderDraft } from "./target-types";

/** `~$8` / `~$8.40`. */
export const money = (n: number) => `~$${Number.isInteger(n) ? n : n.toFixed(2)}`;

const rawLabel = (name: string, raw: number, variable: boolean) =>
  variable ? `${name} · variable raw output` : `${name} ${name === "RFd3" ? "~" : ""}${raw} expected raw`;

function EnginePopover({ draft }: { draft: BinderDraft }) {
  const { portalContainer } = useChatShell();
  const { perEngine } = estimate(draft);
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground text-xs outline-none transition-colors hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span>{perEngine.length} engines</span>
          <CentralIcon name="IconChevronBottom" className="size-3.5" />
        </button>
      </Popover.Trigger>
      <Popover.Portal container={portalContainer}>
        <Popover.Content
          align="end"
          side="top"
          sideOffset={6}
          className="z-50 w-52 rounded-xl border border-border bg-card p-4 shadow-xl outline-none"
        >
          <p className="font-semibold text-foreground text-sm">{perEngine.length} engines</p>
          <div className="mt-3 space-y-2">
            {perEngine.map((e) => (
              <div key={e.id} className="flex items-center gap-2 text-muted-foreground text-sm">
                <span aria-hidden="true" className={`size-2.5 rounded-full ${e.dot}`} />
                <span>{rawLabel(e.name, e.expectedRaw, e.id === "bindcraft2")}</span>
              </div>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * "Exploration depth": Smoke / Test / Small / Medium / Full presets (units of
 * work per engine, not dollars), the explanatory copy, the estimate and a
 * per-engine breakdown (TARGET-ANALYSIS-RECON.md § Exploration depth).
 */
export function ExplorationDepth({ draft, onChange }: { draft: BinderDraft; onChange: (budget: number) => void }) {
  const est = estimate(draft);
  return (
    <Collapsible title="Exploration depth" defaultOpen actions={<EnginePopover draft={draft} />} className="pt-1">
      <div role="radiogroup" aria-label="Exploration depth" className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-5">
        {DEPTHS.map((d) => {
          const on = d.units === draft.budget;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${d.label} ${d.units}`}
              title={`${d.label} exploration depth`}
              data-budget-value={d.units}
              onClick={() => onChange(d.units)}
              className={`flex min-h-12 min-w-0 cursor-pointer flex-col items-center justify-center rounded-lg border px-2 py-2 text-center transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                on
                  ? "border-primary bg-primary/15 text-foreground shadow-sm"
                  : "border-border bg-muted/20 text-muted-foreground hover:border-primary/50 hover:bg-muted/40 hover:text-foreground"
              }`}
            >
              <span className="truncate font-medium text-sm leading-tight">{d.label}</span>
              <span className="font-mono text-xs leading-tight">{d.units} units</span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 space-y-1 text-muted-foreground text-xs">
        <p>
          Exploration units set the work requested per selected model. They are not a dollar limit or a guaranteed number of
          outputs. Generated and passed counts are reported separately.
        </p>
        <p>RFd3 expects eight raw outputs per exploration unit.</p>
        <p>
          BindCraft2 aims for native accepted candidates and also returns completed candidates for pipeline evaluation. The
          planning estimate uses its exploration units as an allowance; actual output can be higher or lower.
        </p>
        <p>Estimates exclude BindCraft2 generation cost and time.</p>
      </div>

      <div className="space-y-3 pt-4">
        <Facts
          items={[
            { label: "Est. time", value: "Completion time unknown" },
            { label: "Est. cost", value: money(est.cost) },
            { label: "Raw-design planning estimate", value: `≈${est.raw} raw designs` },
          ]}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-muted-foreground text-xs">
          {est.perEngine.map((e) => {
            const text = rawLabel(e.name, e.expectedRaw, e.id === "bindcraft2");
            return (
              <span key={e.id} className="inline-flex min-w-0 items-center gap-1.5">
                <span aria-hidden="true" className={`size-2 rounded-full ${e.dot}`} />
                <span className="truncate" title={text}>
                  {text}
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </Collapsible>
  );
}
