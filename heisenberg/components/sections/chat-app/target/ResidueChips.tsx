"use client";

import { useState } from "react";
import type { ResidueSource, TargetMetadata } from "./target-types";

const CHIP_BASE = "rounded-full border px-2 py-0.5 font-mono text-xs transition-colors cursor-pointer outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const TONE: Record<ResidueSource, string> = {
  mutagenesis: "border-cyan-500/30 bg-cyan-500/15 text-cyan-700 hover:bg-cyan-500/25 dark:text-cyan-300",
  "co-crystal": "border-orange-500/30 bg-orange-500/15 text-orange-700 hover:bg-orange-500/25 dark:text-orange-300",
  "uniprot-binding": "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300",
};
const OFF = "border-transparent text-muted-foreground line-through hover:text-foreground";
const GROUP_LABEL = "mb-1.5 flex items-center gap-1.5 font-medium text-muted-foreground text-xs";
const CONTACTS_COLLAPSED = 5;

/**
 * "Binding site residues": every ranked residue as a toggle chip (selected =
 * coloured by its strongest evidence, cyan mutagenesis / orange co-crystal
 * contact; deselected = struck through), then the UniProt binding sites and the
 * co-crystal contacts as groups (TARGET-ANALYSIS-RECON.md § Binding site residues).
 */
export function ResidueChips({
  meta,
  selected,
  onToggle,
}: {
  meta: TargetMetadata;
  selected: readonly number[];
  onToggle: (position: number) => void;
}) {
  const [allContacts, setAllContacts] = useState(false);
  const ranked = meta.rankedResidues;
  const source = new Map(ranked.map((r) => [r.position, r.sources[0]]));
  const label = (p: number) => `${meta.sequence[p - 1] ?? "?"}${p}`;
  const on = new Set(selected);
  const ordered = [...ranked.filter((r) => on.has(r.position)), ...ranked.filter((r) => !on.has(r.position))];

  const chip = (p: number, key = String(p)) => (
    <button
      key={key}
      type="button"
      data-position={p}
      onClick={() => onToggle(p)}
      className={`${CHIP_BASE} ${on.has(p) ? TONE[source.get(p) ?? "mutagenesis"] : OFF}`}
    >
      {label(p)}
    </button>
  );

  const contacts = meta.cocrystalContacts;
  const shownContacts = allContacts ? contacts : contacts.slice(0, CONTACTS_COLLAPSED);

  return (
    <div>
      <div className="flex flex-wrap gap-1">{ordered.map((r) => chip(r.position))}</div>

      {meta.bindingSites.length > 0 && (
        <div className="mt-3">
          <p className={GROUP_LABEL}>
            <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full bg-emerald-500" />
            UniProt binding sites
          </p>
          <div className="flex flex-wrap gap-1">
            {meta.bindingSites.map((b) => (
              <span
                key={`${b.start}-${b.end}`}
                data-slot="badge"
                className="inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-normal text-emerald-700 text-xs dark:text-emerald-300"
              >
                Binding site {b.start}-{b.end}
              </span>
            ))}
          </div>
        </div>
      )}

      {contacts.length > 0 && (
        <div className="mt-3">
          <p className={GROUP_LABEL}>
            <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full bg-orange-500" />
            Contacts
          </p>
          <div className="flex flex-wrap gap-1">
            {shownContacts.map((c) => chip(c.position, `c${c.position}`))}
            {contacts.length > CONTACTS_COLLAPSED && (
              <button
                type="button"
                data-group-key="contacts"
                onClick={() => setAllContacts((v) => !v)}
                className="rounded-full px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
              >
                {allContacts ? "Show less" : `+${contacts.length - CONTACTS_COLLAPSED} more`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
