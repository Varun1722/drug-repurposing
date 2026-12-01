import type { ReactNode } from "react";
import { CentralIcon } from "../icons";

/** Centered spinner + label that covers a viewer while it loads (source module 55223). */
export function MdViewerOverlay({
  label,
  detail,
  className = "",
  children,
}: {
  label: string;
  detail?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-lg bg-viewer-canvas px-6 text-center text-muted-foreground ${className}`}
    >
      <div aria-hidden="true" className="relative flex h-14 w-14 items-center justify-center">
        <CentralIcon name="IconLoader" className="absolute inset-0 h-14 w-14 text-primary/40 motion-safe:animate-spin" />
        <CentralIcon name="IconAtom" className="h-6 w-6 text-primary motion-safe:animate-pulse" />
      </div>
      <div className="space-y-1">
        <p aria-live="polite" className="font-medium text-sm" role="status">
          {label}
        </p>
        {detail && <p className="text-xs">{detail}</p>}
      </div>
      {children}
    </div>
  );
}
