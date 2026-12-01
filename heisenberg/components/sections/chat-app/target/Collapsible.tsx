"use client";

import { useId, useState, type ReactNode } from "react";
import { CentralIcon } from "../icons";

const FOCUS = "outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * Section with a title button, optional grey meta text, optional right-hand
 * actions and a chevron that rotates to −90° when closed. Closed content is
 * unmounted. `section` = panel headings (h3), `sub` = nested boxes (h4).
 */
export function Collapsible({
  title,
  meta,
  actions,
  summary,
  defaultOpen = false,
  level = "section",
  className = "",
  children,
}: {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
  /** Always visible under the title row, open or closed. */
  summary?: ReactNode;
  defaultOpen?: boolean;
  level?: "section" | "sub";
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const section = level === "section";
  const Heading = section ? "h3" : "h4";
  const text = section ? "font-semibold text-foreground text-sm" : "font-medium text-muted-foreground text-xs";

  return (
    <div className={`space-y-2 ${className}`}>
      <div className={`flex items-center justify-between gap-2 ${section ? "min-h-7" : "min-h-5"}`}>
        <Heading className="min-w-0 flex-1">
          <button
            type="button"
            aria-controls={id}
            aria-expanded={open}
            aria-label={title}
            onClick={() => setOpen((o) => !o)}
            className={`flex w-full cursor-pointer items-center gap-1.5 rounded-sm py-0.5 text-left transition-colors hover:text-foreground ${text} ${FOCUS}`}
          >
            <span className={`shrink-0 ${text}`}>{title}</span>
            {meta != null && <span className="min-w-0 truncate font-normal text-muted-foreground text-xs">{meta}</span>}
          </button>
        </Heading>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <CentralIcon name="IconChevronBottom" className={`size-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />
          </button>
        </div>
      </div>
      {summary}
      {open && <div id={id}>{children}</div>}
    </div>
  );
}

/** `UNIPROT Q00987 · GENE MDM2 …` — small-caps label over a value, auto-filling columns. */
export function Facts({ items }: { items: readonly { label: string; value: string; mono?: boolean }[] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-x-5 gap-y-3">
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="truncate whitespace-nowrap text-[10px] text-muted-foreground uppercase leading-none tracking-wider">{f.label}</dt>
          <dd
            title={f.value}
            className={`mt-1 truncate text-foreground text-xs leading-none ${f.mono ? "font-mono tabular-nums" : "font-medium"}`}
          >
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
