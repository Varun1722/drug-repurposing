"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ACCENT_TEXT_CLASS, type AccentColor, type SelectionId } from "./content";

export interface ListRow {
  id: SelectionId;
  /** Engine name or filter axis label. */
  primary: string;
  /** Right-aligned short tag (engine type / filter model). */
  secondary: string;
  rowAriaLabel: string;
  /** Engines only — drives the isolated-name accent color. */
  accent?: AccentColor;
}

/**
 * Shared ENGINES/FILTERS list section. The header button + "+" glyph
 * replicate real (but dead) accordion scaffolding — confirmed live to
 * produce no visible effect at any breakpoint (spec: Cross-Agent
 * Correction #8 / Components §Interaction States): at ≥800px the header
 * is `pointer-events-none` and the list is unconditionally full-height;
 * below 800px the whole `<section>` is `hidden`. Kept for DOM parity only.
 */
export function EngineFilterList({
  title,
  variant,
  rows,
  selected,
  onSelect,
}: {
  title: string;
  variant: "engine" | "filter";
  rows: ListRow[];
  selected: SelectionId | null;
  onSelect: (id: SelectionId) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="hidden rounded-[6px] border tablet:block tablet:border-0">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex min-h-12 w-full items-center justify-between px-3 font-mono text-[12px] leading-4 tracking-[1.68px] uppercase text-bios-muted tablet:pointer-events-none tablet:px-0"
      >
        {title}
        <Plus aria-hidden="true" className="size-3.5 tablet:hidden" />
      </button>
      <ul className="mt-4 flex flex-col">
        {rows.map((row, i) => {
          const isSelected = row.id === selected;

          const primaryClass =
            variant === "engine"
              ? `font-heading text-[16px] leading-[22px] font-medium tablet:text-[14px] tablet:leading-[19.25px] ${
                  isSelected && row.accent
                    ? ACCENT_TEXT_CLASS[row.accent]
                    : "text-bios-muted"
                }`
              : `font-sans text-[16px] leading-[22px] ${
                  isSelected ? "text-bios-fg" : "text-bios-muted"
                }`;

          const secondaryClass =
            variant === "engine"
              ? `font-mono text-[12px] leading-4 tracking-[1.2px] uppercase tablet:text-[11px] tablet:leading-[14.6667px] tablet:tracking-[1.1px] ${
                  isSelected ? "text-bios-fg" : "text-bios-muted"
                }`
              : `font-mono text-[12px] leading-[16.5px] tracking-[0.96px] uppercase ${
                  isSelected ? "text-bios-green" : "text-bios-muted"
                }`;

          return (
            <li
              key={row.id}
              className={
                i === 0
                  ? ""
                  : "border-t border-[var(--de-border-subtle)] tablet:border-t-0"
              }
            >
              <button
                type="button"
                aria-label={row.rowAriaLabel}
                data-de-select={row.id}
                onClick={() => onSelect(row.id)}
                className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_minmax(5.5rem,auto)] items-center gap-4 py-3 text-left outline-none hover:bg-[var(--de-panel-hover)] focus-visible:ring-2 focus-visible:ring-[var(--color-bios-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bios-ink)] tablet:min-h-0 tablet:py-1.5 tablet:hover:bg-transparent"
              >
                <span className={primaryClass}>{row.primary}</span>
                <span className={`text-right ${secondaryClass}`}>
                  {row.secondary}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
