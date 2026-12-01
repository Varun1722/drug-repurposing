"use client";

import { Slider, Switch } from "radix-ui";
import { Collapsible } from "./Collapsible";
import { ENGINES } from "./target-store";
import type { BinderDraft, OffTargetMode } from "./target-types";

const MODES: readonly { id: OffTargetMode; label: string }[] = [
  { id: "standard", label: "Standard" },
  { id: "strict", label: "Strict" },
  { id: "off", label: "Off" },
];
const LENGTH_MIN = 8;
const LENGTH_MAX = 80;
const FOCUS = "outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const BOX = "rounded-lg border border-border p-3";

/**
 * "Campaign settings": engines, binder length, off-target screening, plus the
 * two nested boxes (Molecular dynamics, Advanced) — closed, with no body because
 * their contents were not captured (TARGET-ANALYSIS-RECON.md § Campaign settings).
 */
export function CampaignSettings({
  draft,
  onChange,
}: {
  draft: BinderDraft;
  onChange: (patch: Partial<BinderDraft>) => void;
}) {
  const toggleEngine = (id: BinderDraft["engines"][number], on: boolean) =>
    onChange({ engines: ENGINES.map((e) => e.id).filter((e) => (e === id ? on : draft.engines.includes(e))) });

  return (
    <Collapsible
      title="Campaign settings"
      className="@container/campaign-settings"
      summary={<p aria-live="polite" className="text-muted-foreground text-xs">MD off</p>}
    >
      <fieldset id="campaign-settings" className="min-w-0 space-y-4">
        <fieldset className={`min-w-0 ${BOX}`}>
          <legend className="px-1 font-medium text-sm">Design</legend>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="font-medium text-muted-foreground text-xs">Engines</p>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-x-6 gap-y-2">
                {ENGINES.map((e) => (
                  <label key={e.id} className="flex min-h-8 min-w-0 items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-sm">
                      <span aria-hidden="true" className={`size-2 rounded-full ${e.dot}`} />
                      {e.name}
                    </span>
                    <Switch.Root
                      aria-label={e.name}
                      checked={draft.engines.includes(e.id)}
                      onCheckedChange={(on) => toggleEngine(e.id, on)}
                      className="peer inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs outline-none transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80"
                    >
                      <Switch.Thumb className="pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0 dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground" />
                    </Switch.Root>
                  </label>
                ))}
              </div>
            </div>

            <div aria-label="Binder length" role="group" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-muted-foreground">Binder length</span>
                <span className="font-mono tabular-nums">
                  {draft.binderLength[0]}–{draft.binderLength[1]} aa
                </span>
              </div>
              <Slider.Root
                min={LENGTH_MIN}
                max={LENGTH_MAX}
                step={1}
                minStepsBetweenThumbs={1}
                value={[...draft.binderLength]}
                onValueChange={([lo, hi]) => onChange({ binderLength: [lo, hi] })}
                className="relative flex w-full touch-none select-none items-center data-[disabled]:opacity-50"
              >
                <Slider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
                  <Slider.Range className="absolute h-full rounded-full bg-primary" />
                </Slider.Track>
                {["Minimum", "Maximum"].map((label) => (
                  <Slider.Thumb
                    key={label}
                    aria-label={label}
                    className="block size-4 shrink-0 rounded-full border border-primary bg-background shadow-sm outline-none transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
                  />
                ))}
              </Slider.Root>
            </div>

            <div className="space-y-2">
              <p className="font-medium text-muted-foreground text-xs">Off-target screening</p>
              <div aria-label="Off-target screening" role="radiogroup" className="grid grid-cols-3 gap-1.5">
                {MODES.map((m) => {
                  const on = draft.offTarget === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      data-mode={m.id}
                      onClick={() => onChange({ offTarget: m.id })}
                      className={`min-h-10 min-w-0 cursor-pointer rounded-md border px-2 py-2 text-center font-medium text-xs transition-colors ${FOCUS} ${
                        on
                          ? "border-primary bg-primary/15 text-foreground"
                          : "border-border bg-muted/20 text-muted-foreground hover:border-primary/50 hover:bg-muted/40 hover:text-foreground"
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-muted-foreground text-xs">Screen against related proteins.</p>
            </div>
          </div>
        </fieldset>

        <div className={`space-y-2 ${BOX}`}>
          <Collapsible title="Molecular dynamics" meta="Off" level="sub" />
        </div>
        <div className={`space-y-2 ${BOX}`}>
          <Collapsible title="Advanced" level="sub" />
        </div>
      </fieldset>
    </Collapsible>
  );
}
