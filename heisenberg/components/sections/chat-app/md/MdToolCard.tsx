"use client";

import { CentralIcon } from "../icons";
import type { MdBackend } from "./md-types";
import { MdInputForm } from "./MdInputForm";
import { MdProgress } from "./MdProgress";
import { MdResult } from "./MdResult";
import { isMdActive, useMdRun } from "./useMdRun";

/**
 * The MD simulation card of `/chat/[id]` (docs/chat/authed/MD-RECON.md): input
 * form → progress → validation result, or an error with "Start over". Pure UI —
 * every run goes through `backend`, so another receptor + binder (or a real
 * service) changes only what `backend` returns.
 */
export function MdToolCard({ query, backend }: { query: string; backend: MdBackend }) {
  const { state, submit, stop, reset } = useMdRun(backend);

  return (
    <div className="my-3 rounded-lg border border-sky-500/25 bg-sky-500/[0.03] p-3" data-testid="md-tool-card">
      <div className="mb-2 flex items-center gap-2">
        <CentralIcon name="IconAtom" className="h-4 w-4 text-sky-400" />
        <span className="font-medium text-foreground text-sm">MD simulation</span>
        {query ? <span className="truncate text-[11px] text-muted-foreground">· {query}</span> : null}
      </div>

      {state.phase === "input" && <MdInputForm onSubmit={submit} />}
      {isMdActive(state.phase) && <MdProgress state={state} onStop={() => void stop()} />}
      {state.phase === "complete" && state.design && state.jobId && (
        <MdResult backend={backend} design={state.design} elapsedSec={state.elapsedSec} jobId={state.jobId} logs={state.logs} />
      )}
      {state.phase === "error" && (
        <div className="space-y-2" data-testid="md-error">
          <p className="text-[11px] text-rose-400">{state.error || "MD run failed"}</p>
          <button type="button" onClick={reset} className="text-[10px] text-sky-400 hover:underline">
            Start over
          </button>
        </div>
      )}
    </div>
  );
}
