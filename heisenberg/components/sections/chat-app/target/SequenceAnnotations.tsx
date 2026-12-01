"use client";

import { Popover } from "radix-ui";
import { useChatShell } from "../ChatShellProvider";
import type { TargetFeature, TargetMetadata } from "./target-types";

const BLUE = "rgb(59, 130, 246)";
const EMERALD = "rgb(16, 185, 129)";
const CYAN = "rgb(6, 182, 212)";
const ORANGE = "rgb(249, 115, 22)";
const WARNING = "var(--warning)";

type Mark = { start: number; end: number; title: string };
type Track = { label: string; color: string; shape: "bar" | "dot"; marks: readonly Mark[] };

const fromFeatures = (fs: readonly TargetFeature[]): Mark[] =>
  fs.map((f) => ({ start: f.start, end: f.end, title: `${f.description || f.type} (${f.start}–${f.end})` }));
const fromPositions = (ps: readonly number[], title: (p: number) => string): Mark[] =>
  ps.map((p) => ({ start: p, end: p, title: title(p) }));

const LEGEND: readonly [string, string][] = [
  ["Domains", BLUE],
  ["Binding sites", EMERALD],
  ["Mutagenesis", CYAN],
  ["Hotspots", WARNING],
  ["Contacts", ORANGE],
  ["Selected", WARNING],
];

/**
 * Residue-numbered ruler with one row per annotation source (MDM2: Domains,
 * Binding sites, GPCR, GPCR Pocket, Mutagenesis, Hotspots, Contacts, P2Rank,
 * Sequence) — see TARGET-ANALYSIS-RECON.md § Sequence annotations. `selected`
 * are the residues currently chosen as hotspots.
 */
export function SequenceAnnotations({ meta, selected }: { meta: TargetMetadata; selected: readonly number[] }) {
  const len = meta.target.sequenceLength;
  const left = (pos: number) => `${((pos - 1) / len) * 100}%`;
  const width = (m: Mark) => `${((m.end - m.start + 1) / len) * 100}%`;
  const aa = (p: number) => `${meta.sequence[p - 1] ?? ""}${p}`;

  const tracks: Track[] = [
    { label: "Domains", color: BLUE, shape: "bar", marks: fromFeatures(meta.domains) },
    { label: "Binding sites", color: EMERALD, shape: "bar", marks: fromFeatures(meta.bindingSites) },
    { label: "GPCR", color: BLUE, shape: "bar", marks: fromFeatures(meta.gpcrSegments) },
    { label: "GPCR Pocket", color: BLUE, shape: "bar", marks: fromPositions(meta.gpcrPocketResidues, aa) },
    {
      label: "Mutagenesis",
      color: CYAN,
      shape: "dot",
      marks: meta.mutagenesisHotspots.map((h) => ({ start: h.position, end: h.position, title: `${h.residue}: ${h.description}` })),
    },
    { label: "Hotspots", color: WARNING, shape: "bar", marks: fromPositions(meta.rankedResidues.map((r) => r.position), aa) },
    {
      label: "Contacts",
      color: ORANGE,
      shape: "bar",
      marks: meta.cocrystalContacts.map((c) => ({ start: c.position, end: c.position, title: `${c.oneLetterCode}${c.position}: ${c.contactCount} contacts, ${c.minDistance} Å` })),
    },
    { label: "P2Rank", color: WARNING, shape: "bar", marks: [] },
    { label: "Sequence", color: WARNING, shape: "bar", marks: fromPositions(selected, aa) },
  ];

  const majors = [1, ...Array.from({ length: Math.floor(len / 50) }, (_, i) => (i + 1) * 50)].filter((p) => p <= len - 20);
  const minors = Array.from({ length: Math.floor(len / 10) }, (_, i) => (i + 1) * 10);

  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <span className="w-20 shrink-0" />
        <div className="relative h-5 flex-1 text-[10px] text-muted-foreground">
          {majors.map((p) => (
            <span key={p} className="absolute top-0" style={{ left: left(p) }}>
              {p}
            </span>
          ))}
          {minors.map((p) => (
            <span key={`m${p}`} className="absolute bottom-0 h-1 w-px bg-border" style={{ left: left(p) }} />
          ))}
          {majors.map((p) => (
            <span key={`M${p}`} className="absolute bottom-0 h-1.5 w-px bg-muted-foreground/50" style={{ left: left(p) }} />
          ))}
        </div>
      </div>
      {tracks.map((t) => (
        <div key={t.label} className="mb-0.5 flex items-center gap-1">
          <span className="w-20 shrink-0 text-right text-[10px] text-muted-foreground">{t.label}</span>
          <div className="relative h-3 flex-1 cursor-crosshair" data-len={len}>
            {t.marks.map((m, i) =>
              t.shape === "dot" ? (
                <div
                  key={i}
                  title={m.title}
                  className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ backgroundColor: t.color, left: left(m.start) }}
                />
              ) : (
                <div
                  key={i}
                  title={m.title}
                  className="absolute top-0 bottom-0 rounded-[1px]"
                  style={{ backgroundColor: t.color, left: left(m.start), minWidth: 2, width: width(m) }}
                />
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/** `Legend` button + popover that sits in the "Sequence annotations" header. */
export function SequenceLegend() {
  const { portalContainer } = useChatShell();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
        >
          Legend
        </button>
      </Popover.Trigger>
      <Popover.Portal container={portalContainer}>
        <Popover.Content
          align="end"
          sideOffset={4}
          className="z-50 w-auto rounded-xl border border-border bg-card p-2 shadow-xl outline-none"
        >
          <div className="flex flex-col gap-1.5">
            {LEGEND.map(([label, color]) => (
              <span key={label} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
                {label}
              </span>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
