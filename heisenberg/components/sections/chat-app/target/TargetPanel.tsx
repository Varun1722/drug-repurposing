"use client";

import { useEffect, useRef } from "react";
import { CentralIcon } from "../icons";
import { BinderRunView } from "./BinderRunView";
import { CampaignSettings } from "./CampaignSettings";
import { Collapsible, Facts } from "./Collapsible";
import { ExplorationDepth } from "./ExplorationDepth";
import { ResidueChips } from "./ResidueChips";
import { SequenceAnnotations, SequenceLegend } from "./SequenceAnnotations";
import { TargetViewer } from "./TargetViewer";
import { cancelBinderRun, useRunView, useRuns, type RunStatus } from "./binder-run";
import {
  closeTargetPanel,
  ensureDraft,
  panelWidth,
  patchDraft,
  PANEL_MAX,
  PANEL_MIN,
  setTargetPanelWidth,
  toggleHotspot,
  toggleTargetPanelExpanded,
  useDrafts,
  useTargetPanel,
} from "./target-store";
import type { TargetResult } from "./target-types";

const ICON_BTN =
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md font-medium text-sm transition-all outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:pointer-events-none";

/** Right-hand status pill: Queued / Designing binders (spinner) / Failed. */
function StatusBadge({ status }: { status: RunStatus }) {
  const tone =
    status === "failed" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-primary/40 bg-primary/10 text-foreground";
  return (
    <span className={`flex min-w-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${tone}`}>
      {status === "designing" && <CentralIcon name="IconLoader" className="size-3 shrink-0 animate-spin" />}
      <span className="truncate font-medium">{status === "failed" ? "Failed" : status === "designing" ? "Designing binders" : "Queued"}</span>
    </span>
  );
}

/**
 * The right-hand result panel of a Target Analysis chat
 * (docs/chat/authed/TARGET-ANALYSIS-RECON.md § Result panel): protein header,
 * receptor facts + 3D viewer, sequence annotations, PAE, residue chips, the binder
 * campaign (depth, settings) and — once started — the run view. Renders only
 * `result`; hotspot selection and campaign settings live in the draft store.
 */
export function TargetPanel({ convId, result }: { convId: string; result: TargetResult }) {
  const panel = useTargetPanel();
  const draft = useDrafts()[convId];
  const startedAt = useRuns()[convId];
  const view = useRunView(startedAt);
  const ref = useRef<HTMLDivElement>(null);
  const meta = result.metadata;
  const { target } = meta;

  useEffect(() => ensureDraft(convId, result), [convId, result]);

  if (!panel.open || !draft) return null;
  const running = view != null && view.status !== "failed";
  const showSettings = !panel.settingsHidden;

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function resize(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = ref.current?.parentElement?.getBoundingClientRect();
    if (box) setTargetPanelWidth(((box.right - e.clientX) / box.width) * 100);
  }

  return (
    <div
      ref={ref}
      data-testid="target-panel"
      style={{ width: `${panelWidth(panel)}%` }}
      className="relative hidden flex-col overflow-hidden border-border border-l bg-card opacity-100 transition-all duration-300 ease-in-out sm:flex"
    >
      <div
        role="separator"
        aria-label="Resize target analysis panel"
        aria-orientation="vertical"
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        aria-valuenow={Math.round(panelWidth(panel))}
        tabIndex={0}
        title="Drag to resize"
        onPointerDown={startResize}
        onPointerMove={resize}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setTargetPanelWidth(panelWidth(panel) + 2);
          if (e.key === "ArrowRight") setTargetPanelWidth(panelWidth(panel) - 2);
        }}
        className="group absolute inset-y-0 left-0 z-20 flex w-2.5 cursor-col-resize items-center justify-center transition-colors hover:bg-primary/20 focus-visible:bg-primary/30 focus-visible:outline-none"
      />

      <div className="flex items-center justify-between gap-2 border-border border-b px-3 py-2">
        <h2 className="min-w-0 truncate font-semibold text-base leading-tight">{target.proteinName}</h2>
        <div className="flex shrink-0 items-center gap-2">
          {view && (
            <div className="flex shrink-0 items-center gap-1.5">
              <StatusBadge status={view.status} />
              {running && (
                <button type="button" onClick={() => cancelBinderRun(convId)} className={`${ICON_BTN} h-7 gap-1 px-2 text-xs`}>
                  <CentralIcon name="IconCrossMedium" className="size-3" />
                  Cancel
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            aria-label={panel.expanded ? "Restore panel width" : "Expand run view"}
            aria-pressed={panel.expanded}
            title={panel.expanded ? "Restore panel width" : "Expand run view"}
            onClick={toggleTargetPanelExpanded}
            className={`${ICON_BTN} h-8 w-8`}
          >
            <CentralIcon name="IconSidebarHiddenRightWide" className="size-4" />
          </button>
          <button type="button" title="Close" onClick={closeTargetPanel} className={`${ICON_BTN} h-7 w-7`}>
            <CentralIcon name="IconCrossMedium" className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div className="h-full w-full overflow-auto" style={{ scrollbarGutter: "stable both-edges" }}>
          <div className="px-3 pt-4 pb-24">
            <div className="flex flex-col gap-3">
              <div data-slot="card" className="flex w-full flex-col gap-4 text-card-foreground">
                <div data-slot="card-content" className="space-y-4 px-6">
                  <Collapsible
                    key={String(running)}
                    title="Receptor information"
                    meta={`${draft.hotspots.length} hotspots selected`}
                    defaultOpen={!running}
                  >
                    <div className="space-y-3">
                      <div>
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <div className="flex shrink-0 items-center gap-2">
                            <a
                              href={`https://www.uniprot.org/uniprotkb/${target.uniprotId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
                            >
                              UniProt
                              <CentralIcon name="IconArrowUpRight" className="size-3" />
                            </a>
                            <a
                              href={`https://alphafold.ebi.ac.uk/entry/${target.uniprotId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
                            >
                              AlphaFold
                              <CentralIcon name="IconArrowUpRight" className="size-3" />
                            </a>
                          </div>
                        </div>
                        <Facts
                          items={[
                            { label: "UniProt", value: target.uniprotId, mono: true },
                            { label: "Gene", value: target.geneName },
                            { label: "Organism", value: target.organism },
                            { label: "Length", value: `${target.sequenceLength} aa`, mono: true },
                            { label: "Structure in view", value: `${meta.contactPdbId} · chain ${meta.contactChain}`, mono: true },
                            {
                              label: "PDB entries",
                              value: `${meta.pdbIds.slice(0, 3).join(", ")}${meta.pdbIds.length > 3 ? ` +${meta.pdbIds.length - 3}` : ""}`,
                              mono: true,
                            },
                          ]}
                        />
                      </div>
                      <TargetViewer
                        pdbUrl={`/target/${meta.contactPdbId.toLowerCase()}.pdb`}
                        chain={meta.contactChain}
                        hotspots={draft.hotspots}
                      />
                    </div>
                  </Collapsible>

                  {!running && (
                    <>
                      <Collapsible title="Sequence annotations" actions={<SequenceLegend />}>
                        <SequenceAnnotations meta={meta} selected={draft.hotspots} />
                      </Collapsible>
                      <Collapsible title="Predicted aligned error">
                        {/* eslint-disable-next-line @next/next/no-img-element -- remote AlphaFold PNG, no optimisation wanted */}
                        <img alt="AlphaFold PAE" src={meta.alphafold.paeImageUrl} className="h-32 w-full rounded-lg object-contain" />
                      </Collapsible>
                      <Collapsible title="Binding site residues" meta={`${draft.hotspots.length} selected, ranked by evidence`} defaultOpen>
                        <ResidueChips meta={meta} selected={draft.hotspots} onToggle={(p) => toggleHotspot(convId, p)} />
                      </Collapsible>
                      {showSettings && (
                        <>
                          <ExplorationDepth draft={draft} onChange={(budget) => patchDraft(convId, { budget })} />
                          <CampaignSettings draft={draft} onChange={(patch) => patchDraft(convId, patch)} />
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {view && <BinderRunView view={view} result={result} draft={draft} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
