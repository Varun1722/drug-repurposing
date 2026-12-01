"use client";

import { useState, type ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { useChatShell } from "../ChatShellProvider";
import { CentralIcon } from "../icons";
import { Collapsible, Facts } from "./Collapsible";
import { FAILURE, type RunView } from "./binder-run";
import { ENGINES } from "./target-store";
import type { BinderDraft, TargetResult } from "./target-types";

/**
 * The run view that replaces the exploration-depth / campaign-settings half of
 * the panel once "Start binder run" is pressed (TARGET-ANALYSIS-RECON.md
 * addendum). It renders a `RunView`; the states known from the live account are
 * queued, designing and failed.
 */

const PHASES = [
  { name: "Design", kind: "gpu", desc: "Three AI designers draw candidates against the target." },
  { name: "Co-fold", kind: "gpu", desc: "Each design is folded onto the target and checked against its own prediction." },
  { name: "Measure", kind: "cpu", desc: "Binding energy, and whether the binder reached the spot we aimed at." },
  { name: "Baseline gate", kind: "free", desc: "Size, chemistry, confidence, clashes and shape — five cheap checks sharing one count. Where most of a campaign is lost." },
  { name: "Membrane gate", kind: "cpu", desc: "Is it a normal soluble shape, or does it look like a membrane protein?" },
  { name: "Selectivity gate", kind: "gpu", desc: "Does it prefer our target over its look-alikes? The panel measures; the quality gate rules on the whole verdict." },
  { name: "Shortlist checks", kind: "cpu", desc: "Is the shortlist developable, non-redundant, orderable, novel, and does it fold on its own?" },
  { name: "Rank", kind: "free", desc: "A weighted score puts the best on top. Gates decide if; ranking decides which." },
  { name: "Simulate", kind: "gpu", desc: "Molecular dynamics on the selected candidates, when requested." },
  { name: "Finish", kind: "cpu", desc: "Mark duplicate sequences and save the final results." },
] as const;

const GATES: readonly { label: string; rule: string; title?: string }[] = [
  { label: "Size", rule: "30–40 aa (accepts to 45)", title: "Is it the length we asked for?" },
  { label: "Chemistry", rule: "no residue over 35% · AVLI under 55% · top-2 under 50%", title: "Is it a real protein, not a sticky blob?" },
  { label: "Confidence", rule: "pLDDT and ipTM both ≥ 0.7" },
  { label: "Published ipSAE", rule: "ipSAE (min) ≥ 0.3" },
  { label: "Clashes", rule: "5 inter-chain overlaps or fewer" },
  { label: "Shape holds", rule: "refold drift under 2 Å" },
  { label: "Selectivity", rule: "Δ-ipSAE at least 0 against the paralog panel" },
];

const RESULT_PACKAGES = ["All candidates, settings and models", "Passing candidates, settings and models"];
const TYPICAL_DESIGN = "~5m54s typical";
const NOTICE = "flex items-start gap-2.5 rounded-[1.25rem] py-2 pr-4 pl-2 text-xs";

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Notice({ tone, role, testId, children }: { tone: "danger" | "warning"; role: "alert" | "status"; testId?: string; children: ReactNode }) {
  return (
    <div role={role} data-testid={testId} className={`${NOTICE} bg-notice-${tone}-surface`}>
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full bg-notice-${tone}-badge text-notice-${tone}-badge-foreground`}>
        <CentralIcon name="IconExclamationTriangle" className="size-4" />
      </span>
      <span className={`flex min-h-8 min-w-0 flex-1 items-center leading-5 text-notice-${tone}-text`}>
        <span className="min-w-0">{children}</span>
      </span>
    </div>
  );
}

function Bar({ tone, className = "h-1.5" }: { tone: string; className?: string }) {
  return (
    <div aria-hidden="true" role="progressbar" className={`relative w-full min-w-0 flex-1 overflow-hidden rounded-full bg-muted ${className}`}>
      <div className={`h-full w-full flex-1 transition-all ${tone}`} style={{ transform: "translateX(-100%)" }} />
    </div>
  );
}

function Pipeline({ view, draft }: { view: RunView; draft: BinderDraft }) {
  const [open, setOpen] = useState(true);
  const failed = view.status === "failed";
  const engines = ENGINES.filter((e) => draft.engines.includes(e.id));
  const col = "@min-[400px]/binder-run:w-20 w-10 shrink-0 text-right";

  return (
    <div className="space-y-2 @container/binder-run" data-testid="binder-run-pipeline">
      <p className="min-w-0 font-medium text-sm" data-testid="binder-pipeline-summary">
        {failed ? "Waiting for the first count" : "Design · Waiting for progress update"}
      </p>
      <div className="flex items-baseline gap-1 text-muted-foreground text-xs @min-[400px]/binder-run:gap-2" data-testid="binder-phase-header">
        <span className="w-24 shrink-0 @min-[400px]/binder-run:w-40">Step</span>
        <span className="min-w-0 flex-1" />
        <span className={col}>Count</span>
        <span className="w-16 shrink-0 text-right @min-[400px]/binder-run:w-32">Est. cost · Time</span>
      </div>
      <ol className="space-y-3 text-sm tabular-nums" data-testid="binder-phase-funnel">
        {PHASES.map((p, i) => {
          const isDesign = i === 0;
          const skipped = p.name === "Simulate";
          const title = `Phase ${i + 1} of 10 · ${p.kind} · ${p.desc}${isDesign && failed ? ` · design failed: ${FAILURE.message}` : ""}`;
          return (
            <li key={p.name}>
              <div className="flex items-baseline gap-1 @min-[400px]/binder-run:gap-2" title={title}>
                {isDesign ? (
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen((o) => !o)}
                    className={`flex w-24 shrink-0 cursor-pointer items-center gap-1 rounded-sm break-words font-medium outline-none @min-[400px]/binder-run:w-40 @min-[400px]/binder-run:truncate ${failed ? "text-muted-foreground" : "text-foreground"}`}
                  >
                    <span className="text-left @min-[400px]/binder-run:truncate">{p.name}</span>
                    <CentralIcon name="IconChevronBottom" className={`size-2.5 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} />
                  </button>
                ) : (
                  <span className="w-24 shrink-0 break-words font-medium text-muted-foreground @min-[400px]/binder-run:w-40 @min-[400px]/binder-run:truncate">{p.name}</span>
                )}
                <Bar tone={isDesign ? (failed ? "bg-destructive" : "bg-amber-500 animate-pulse") : "bg-muted-foreground/20"} />
                <span className={`${col} ${isDesign && !failed ? "text-foreground" : "text-muted-foreground"}`}>
                  {isDesign ? (failed ? "0" : "—") : skipped ? "skipped" : failed ? "not reached" : "not started"}
                </span>
                <span className="w-16 shrink-0 text-right text-muted-foreground @min-[400px]/binder-run:w-32">
                  {isDesign ? `${view.designSec}s${failed ? "" : "…"}` : ""}
                </span>
              </div>
              {skipped && <p className="@min-[400px]/binder-run:pl-42 pl-0 text-muted-foreground text-xs">MD was not requested.</p>}
              {isDesign && open && (
                <>
                  <div className="mt-1 space-y-1" data-testid="binder-design-engines">
                    {engines.map((e) => (
                      <div key={e.id} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="flex w-40 shrink-0 items-center gap-1.5 pl-3">
                          <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${e.dot}`} />
                          <span className="truncate">{e.name}</span>
                        </span>
                        <Bar tone="bg-primary" className="h-1" />
                        <span className="w-20 shrink-0 text-right">0/{e.rawPerUnit * draft.budget}</span>
                        <span className="w-32 shrink-0 truncate text-right">Designing</span>
                      </div>
                    ))}
                  </div>
                  {failed && (
                    <div>
                      <p className="@min-[400px]/binder-run:pl-42 pl-0 text-status-fail-text text-xs">{engines.length} of {engines.length} shards failed</p>
                      <p className="@min-[400px]/binder-run:pl-42 pl-0 text-status-fail-text text-xs">{FAILURE.message}</p>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-muted-foreground text-xs" data-testid="binder-stages-ran" title="Tracked pipeline steps. Extra predictor evaluation is reported separately.">
        {failed ? "1 tracked step ran · 1 skipped · 14 never reached · 1 failed" : "1 tracked step ran · 1 skipped · 0 never reached"}
      </p>
    </div>
  );
}

function ResultsPackage() {
  const { portalContainer } = useChatShell();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          data-slot="button"
          data-variant="outline"
          className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border bg-background px-3 font-medium text-sm shadow-xs transition-all outline-none hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50"
        >
          <CentralIcon name="IconArrowWallDown" className="size-3.5" />
          Results package
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={portalContainer}>
        <DropdownMenu.Content align="start" sideOffset={4} className="z-50 w-72 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
          {RESULT_PACKAGES.map((label) => (
            <DropdownMenu.Item key={label} className="cursor-default rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent">
              {label}
            </DropdownMenu.Item>
          ))}
          <p className="px-2 py-1.5 text-muted-foreground text-xs">Large packages may take several minutes, including pauses for rate limits.</p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function BinderRunView({ view, result, draft }: { view: RunView; result: TargetResult; draft: BinderDraft }) {
  const { target, contactPdbId, contactChain } = result.metadata;
  const failed = view.status === "failed";
  const running = view.status === "designing";
  const objectives = "Requested objectives were not recorded. Coverage of your full request is unknown.";

  return (
    <div data-slot="card" className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 text-card-foreground">
      <div className="min-w-0 px-6 pb-3">
        <div className="min-w-0 space-y-2 break-words" data-testid="binder-outcome-summary">
          <h3 className="font-semibold text-xl leading-snug">{failed ? FAILURE.title : running ? "Designing binders" : "Queued"}</h3>
          <p className="text-muted-foreground text-sm">
            {failed ? `0 generated · ${clock(view.elapsed)} elapsed · $0.00 estimated subtotal` : "Campaign starting"}
          </p>
        </div>
      </div>
      <div className="space-y-4 px-6">
        <p className="text-muted-foreground text-xs">{objectives}</p>

        {running && (
          <section aria-label="Run status" data-testid="binder-live-readout" className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/[0.04] p-3">
            <div data-testid="binder-live-active" className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="min-w-0 truncate font-medium text-foreground text-sm capitalize">design</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">step 1 of 16</span>
                </span>
                <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
                  {view.designSec}s · {TYPICAL_DESIGN}
                </span>
              </div>
            </div>
            {view.attempt > 1 && (
              <p data-testid="binder-live-retry" className="text-muted-foreground text-xs">
                design · attempt {view.attempt} of 3 — retrying is routine
              </p>
            )}
          </section>
        )}

        {failed && (
          <>
            <Notice tone="danger" role="alert" testId="binder-generation-error">{FAILURE.message}</Notice>
            <Notice tone="warning" role="status">design: {FAILURE.message}</Notice>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex flex-wrap items-center gap-2">
                <ResultsPackage />
              </span>
            </div>
            <p className="text-muted-foreground text-xs" data-testid="binder-candidates-empty">The run failed before producing a candidate.</p>
          </>
        )}

        <Collapsible key={`scope-${failed}`} title="Run inputs and scope" defaultOpen={failed}>
          <div className="mt-1 border-border/60 border-t pt-2">
            <div className="mb-2 font-medium text-foreground text-sm">Ran against {target.geneName}</div>
            <Facts
              items={[
                { label: "UniProt", value: target.uniprotId, mono: true },
                { label: "Structure", value: `${contactPdbId} · chain ${contactChain}`, mono: true },
                { label: "Length", value: `${target.sequenceLength} aa`, mono: true },
                { label: "Class", value: "target protein" },
                { label: "Hotspots", value: `${draft.hotspots.length} residues`, mono: true },
                { label: "Pharos TDL", value: "Tchem" },
              ]}
            />
          </div>
          <section aria-label="Saved run scope" className="mt-2 space-y-2 text-sm leading-relaxed">
            <p className="font-medium text-foreground">Saved run scope</p>
            <p>{objectives}</p>
            <p className="text-muted-foreground">
              Target: {target.uniprotId} · {contactPdbId} · chain {contactChain} · binder {draft.binderLength[0]} to {draft.binderLength[1]} aa
            </p>
            <p className="text-muted-foreground">
              Passing recorded computational gates does not establish experimental binding, affinity, or completion of every requested objective.
            </p>
          </section>
        </Collapsible>

        <Collapsible
          title="Run details"
          actions={running ? <span role="img" aria-label="Run in progress" title="Run in progress" className="size-2 shrink-0 animate-pulse rounded-full bg-info" /> : null}
        >
          <div className="space-y-4">
            <Pipeline view={view} draft={draft} />
            <Collapsible title="The rules this run enforced" meta={`${GATES.length} gates`}>
              <dl className="space-y-1 text-sm tabular-nums" data-testid="binder-run-gate-rules">
                {GATES.map((g) => (
                  <div key={g.label} className="flex items-baseline gap-2" title={g.title}>
                    <dt className="w-24 shrink-0 truncate text-muted-foreground">{g.label}</dt>
                    <dd className="min-w-0 flex-1">{g.rule}</dd>
                  </div>
                ))}
              </dl>
            </Collapsible>
            <div className="space-y-1.5 text-muted-foreground text-xs">
              <p>Available candidates by model</p>
              <ul aria-label="Run engines" className="flex flex-wrap gap-x-4 gap-y-1.5">
                {[["PXDesign-d", ENGINES[0]], ["BoltzGen", ENGINES[1]], ["RFd3+MPNN", ENGINES[2]], ["BindCraft2", ENGINES[3]]].map(([label, e]) => (
                  <li key={label as string} className="inline-flex flex-wrap items-center gap-1.5">
                    <span aria-hidden="true" className={`size-2 rounded-full ${(e as (typeof ENGINES)[number]).dot}`} />
                    <span>{label as string}</span>
                    <span className="tabular-nums">0 available</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-muted-foreground text-xs">Estimated subtotal excludes some compute and retries; it is not a final bill.</p>
          </div>
        </Collapsible>

        <Collapsible title="Run log" meta={`${view.logs.length} events · ${clock(view.elapsed)}`}>
          <ol aria-label="Run log" tabIndex={0} data-testid="binder-run-log" className="max-h-48 space-y-0.5 overflow-y-auto font-mono text-xs tabular-nums">
            {view.logs.map((l, i) => (
              <li key={i} className={`flex items-baseline gap-2 ${l.fatal ? "bg-notice-danger-surface" : ""}`}>
                <span className="w-12 shrink-0 text-right text-muted-foreground/70">{clock(l.t)}</span>
                <span className={`min-w-0 flex-1 ${l.fatal ? "text-notice-danger-text" : "text-muted-foreground"}`}>{l.text}</span>
              </li>
            ))}
          </ol>
        </Collapsible>
      </div>
    </div>
  );
}
