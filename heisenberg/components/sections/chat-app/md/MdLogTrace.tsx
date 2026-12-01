"use client";

import { useEffect, useRef } from "react";
import { formatDuration } from "./md-format";
import type { MdLog, MdLogKind } from "./useMdRun";

const KIND_CLASS: Record<MdLogKind, string> = {
  info: "text-muted-foreground",
  phase: "text-sky-300",
  tick: "text-foreground",
  ok: "text-emerald-400",
  warn: "text-amber-400",
  error: "text-rose-400",
};

/** Mono run log: `[elapsed] text`, coloured by kind (MD-RECON.md § Progress). */
export function MdLogTrace({ logs }: { logs: readonly MdLog[] }) {
  const end = useRef<HTMLDivElement>(null);
  // Like the source, scrolls once on mount rather than following new lines.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, []);
  if (!logs.length) return null;
  return (
    <div
      className="max-h-40 overflow-y-auto rounded border border-border/60 bg-black/30 p-2 font-mono text-[10px] leading-relaxed"
      data-testid="md-log-trace"
    >
      {logs.map((l, i) => (
        <div key={`${l.t}-${i}`} className="flex gap-2">
          <span className="shrink-0 text-muted-foreground/50 tabular-nums">[{formatDuration(l.t)}]</span>
          <span className={KIND_CLASS[l.kind]}>{l.text}</span>
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}
