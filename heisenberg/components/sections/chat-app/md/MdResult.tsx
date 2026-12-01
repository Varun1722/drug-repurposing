"use client";

import { useId, useState, type ReactNode } from "react";
import { CentralIcon } from "../icons";
import { formatDuration, stability } from "./md-format";
import { MdLogTrace } from "./MdLogTrace";
import { MdMovieCard } from "./MdMovieCard";
import { MdTrajectoryViewer } from "./MdTrajectoryViewer";
import type { MdBackend, MdMetrics } from "./md-types";
import type { MdLog } from "./useMdRun";

const VERDICT_CLASS = {
  pass: "text-status-pass-text border-status-pass-border",
  fail: "text-status-fail-text border-status-fail-border",
  unknown: "text-muted-foreground border-border",
} as const;

const pct = (v?: number) => (v == null ? "Not reported" : `${Math.round(100 * v)}%`);
const dash = (v: number | undefined, fmt: (n: number) => string) => (v == null ? "—" : fmt(v));

/** Collapsible with a title row, a marker, a right-hand badge and a rotating chevron (source module 34683). */
function Section({ title, marker, badge, children }: { title: string; marker: ReactNode; badge: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            aria-controls={id}
            aria-expanded={open}
            aria-label={title}
            onClick={() => setOpen((o) => !o)}
            className="flex w-full cursor-pointer items-center gap-1.5 rounded-sm py-0.5 text-left font-semibold text-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {marker}
            <span className="shrink-0 font-semibold text-foreground text-sm">{title}</span>
          </button>
        </h3>
        <div className="flex shrink-0 items-center gap-1">
          {badge}
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <CentralIcon name="IconChevronBottom" className={`size-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />
          </button>
        </div>
      </div>
      {open && <div id={id}>{children}</div>}
    </div>
  );
}

/** Completed run: "ran in", the MD validation panel (verdict, metrics, trajectory, movie) and the run log (MD-RECON.md § Complete). */
export function MdResult({
  design,
  jobId,
  backend,
  elapsedSec,
  logs,
}: {
  design: { id: string; metrics: MdMetrics };
  jobId: string;
  backend: MdBackend;
  elapsedSec: number;
  logs: readonly MdLog[];
}) {
  const m = design.metrics;
  const s = stability(m);
  const tone = s.verdict === true ? "pass" : s.verdict === false ? "fail" : "unknown";
  const tiles = [
    {
      label: "Interface RMSD",
      value: dash(m.md_interface_rmsd_last_window, (v) => `${v.toFixed(2)} Å`).replace("—", "Not reported"),
      tip: "Interface backbone RMSD over the last simulation window.",
    },
    {
      label: "H-bond occupancy",
      value: pct(m.md_hbond_occupancy),
      tip: "Current endpoint: mean Baker–Hubbard hydrogen-bond occupancy. Historical calculation version is not recorded.",
    },
    {
      label: "Native contacts retained (Q)",
      value: pct(m.md_contact_persistence),
      tip: "Current endpoint: fraction of initial native interface contacts retained. Historical calculation version is not recorded.",
    },
    {
      label: "MM-GBSA ΔG estimate",
      value: dash(m.md_mmgbsa_dg, (v) => `${v.toFixed(1)} kcal/mol`).replace("—", "Not reported"),
      tip: "Advisory energy estimate for ranking; not measured binding affinity or a universal pass/fail gate.",
    },
  ];
  const extras = [
    { label: "ΔG SEM:", value: dash(m.md_mmgbsa_sem, (v) => `±${v.toFixed(1)} kcal/mol`) },
    { label: "Rg:", value: dash(m.md_radius_of_gyration, (v) => `${v.toFixed(1)} Å`) },
    { label: "Simulated:", value: dash(m.md_ns_completed, (v) => `${v.toFixed(0)} ns`) },
  ];

  return (
    <>
      <div className="mb-2 flex flex-wrap gap-x-4 text-[10px] text-muted-foreground">
        <span>
          ran in <span className="tabular-nums text-foreground">{formatDuration(elapsedSec)}</span>
        </span>
      </div>

      {m.md_depth != null || m.md_stable_pass != null ? (
        <div className="mb-3 rounded-lg border border-sky-500/20 bg-sky-500/[0.03] p-3" data-testid="md-validation-panel">
          <Section
            title={`MD validation${m.md_depth ? ` · ${m.md_depth}` : ""}`}
            marker={<CentralIcon name="IconAtom" className="h-3.5 w-3.5 text-info" />}
            badge={
              <span
                data-testid={s.verdict === true ? "md-validated-badge" : "md-stability-badge"}
                className={`rounded-sm border px-2 py-0.5 font-medium text-[10px] ${VERDICT_CLASS[tone]}`}
              >
                {s.label}
              </span>
            }
          >
            <p className="mb-1 text-muted-foreground text-xs">{s.counts}</p>
            {m.md_replicas_launched == null && (
              <p className="mb-2 text-muted-foreground text-xs">Launched replica count is not reported; completion coverage is unknown.</p>
            )}
            {s.partial && (
              <p className="mb-2 text-status-warn-text text-xs">
                Partial replica evidence: some launched replicas did not return a usable result.
              </p>
            )}
            <p className="mb-2 text-[10px] text-muted-foreground">
              Replica consensus policy not reported. Historical policy and metric calculation versions are not recorded; values are
              shown as reported.
            </p>

            <div className="grid grid-cols-2 gap-2">
              {tiles.map((t) => (
                <div key={t.label} title={t.tip} className="rounded-sm bg-muted/40 px-2 py-1.5">
                  <div className="mb-0.5 flex items-center justify-between gap-1">
                    <span className="text-[10px] text-muted-foreground">{t.label}</span>
                    <CentralIcon name="IconCircleInfo" className="h-3 w-3 shrink-0 text-muted-foreground/60" />
                  </div>
                  <p className="font-semibold text-sm tabular-nums">{t.value}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground">MM-GBSA is an advisory energy estimate, not measured binding affinity.</p>
            {m.md_filter_reason && <p className="mt-2 text-muted-foreground text-xs">Reported MD note: {m.md_filter_reason}</p>}

            <div className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
              {extras.map((e) => (
                <span key={e.label}>
                  {e.label} <span className="tabular-nums text-foreground">{e.value}</span>
                </span>
              ))}
            </div>

            {m.md_trajectory_key != null && (
              <div className="mt-3">
                <p className="mb-1 text-[10px] text-muted-foreground/70">Trajectory (play / scrub)</p>
                <MdTrajectoryViewer key={`${jobId}:${design.id}:${m.md_trajectory_key}`} backend={backend} jobId={jobId} designId={design.id} />
              </div>
            )}
            {m.md_movie_key ? (
              <div className="mt-3">
                <MdMovieCard backend={backend} jobId={jobId} designId={design.id} />
              </div>
            ) : (
              <p className="mt-3 text-muted-foreground text-xs">Binding movie not reported.</p>
            )}
          </Section>
        </div>
      ) : null}

      <details className="mt-2">
        <summary className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground">Run log</summary>
        <div className="mt-1">
          <MdLogTrace logs={logs} />
        </div>
      </details>
    </>
  );
}
