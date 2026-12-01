"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MdBackend, MdDepth, MdEvent, MdMetrics, MdSubmit } from "./md-types";

/**
 * Run state machine of the MD card — a port of the source's `useMdRun`
 * (docs/chat/authed/MD-RECON.md § State machine). Phases move forward only:
 * input → submitting → preparing → equilibrating → producing → finalizing →
 * complete | error. Everything it knows about the run comes from `backend`.
 */

export type MdPhase =
  | "input"
  | "submitting"
  | "preparing"
  | "equilibrating"
  | "producing"
  | "finalizing"
  | "complete"
  | "error";

export type MdLogKind = "info" | "phase" | "tick" | "ok" | "warn" | "error";
export type MdLog = { t: number; kind: MdLogKind; text: string };

export type MdRunState = {
  phase: MdPhase;
  depth: MdDepth;
  jobId?: string;
  designId?: string;
  replicas?: number;
  productionNs?: number;
  nsCompleted?: number;
  rmsdSeries: readonly (readonly [number, number])[];
  elapsedSec: number;
  etaSec?: number;
  logs: readonly MdLog[];
  design?: { id: string; metrics: MdMetrics };
  error?: string;
};

/** Status + events are polled this often (the live app: 4 s, first poll after 0.8 s). */
export const MD_POLL_MS = 4000;
const FIRST_POLL_MS = 800;
const GIVE_UP_AFTER = 15;
const MAX_LOGS = 200;
/** An interface RMSD under this (Å) counts as "holding". */
export const MD_STABLE_RMSD = 3;

const INITIAL: MdRunState = { phase: "input", depth: "quick", elapsedSec: 0, rmsdSeries: [], logs: [] };

export const isMdActive = (p: MdPhase) =>
  p === "submitting" || p === "preparing" || p === "equilibrating" || p === "producing" || p === "finalizing";

export function useMdRun(backend: MdBackend) {
  const [state, setState] = useState<MdRunState>(INITIAL);
  // Mutable run bookkeeping; `token` invalidates polls from a previous/stopped run.
  const r = useRef({
    token: 0,
    active: false,
    startedAt: 0,
    after: 0,
    failures: 0,
    lastTickNs: -1,
    firstSample: null as { ms: number; ns: number } | null,
    poll: undefined as ReturnType<typeof setTimeout> | undefined,
    clock: undefined as ReturnType<typeof setInterval> | undefined,
  });

  const elapsed = useCallback(() => (r.current.startedAt ? Math.floor((Date.now() - r.current.startedAt) / 1000) : 0), []);
  const withLogs = useCallback(
    (s: MdRunState, add: Omit<MdLog, "t">[]) =>
      add.length ? [...s.logs, ...add.map((l) => ({ ...l, t: elapsed() }))].slice(-MAX_LOGS) : s.logs,
    [elapsed],
  );

  const clearTimers = useCallback(() => {
    clearTimeout(r.current.poll);
    clearInterval(r.current.clock);
    r.current.poll = r.current.clock = undefined;
  }, []);

  const applyEvents = useCallback((events: readonly MdEvent[]) => {
    if (!events.length) return;
    const run = r.current;
    run.after = Math.max(run.after, ...events.map((e) => e.sequence));
    const add: Omit<MdLog, "t">[] = [];
    for (const { payload: p } of events) {
      const prog = p.md_progress;
      if (prog) {
        const ns = typeof prog.ns_completed === "number" ? prog.ns_completed : undefined;
        if (ns == null || ns <= 0) continue;
        run.firstSample ??= { ms: Date.now(), ns };
        const last = prog.interface_rmsd_series?.at(-1);
        if (last && last[0] > run.lastTickNs) {
          run.lastTickNs = last[0];
          const holding = last[1] < MD_STABLE_RMSD ? " · holding ✓" : " · drifting";
          add.push({ kind: "tick", text: `Production ${last[0].toFixed(1)} ns · interface RMSD ${last[1].toFixed(2)} Å${holding}` });
        }
      } else if (p.stage === "resolving_complex") {
        add.push({ kind: "phase", text: p.message ?? "Preparing docked complex…" });
        if (typeof p.replicas === "number" && typeof p.production_ns === "number") {
          const equil = typeof p.equil_ps === "number" ? ` · ${p.equil_ps} ps equilibration` : "";
          add.push({ kind: "info", text: `Preset: ${p.replicas} × ${p.production_ns} ns${equil}` });
        }
      } else if (p.stage === "md_running") {
        add.push({ kind: "phase", text: p.message ?? "Dispatched to Modal — equilibrating…" });
      }
    }
    setState((prev) => {
      const s = { ...prev };
      for (const { payload: p } of events) {
        const prog = p.md_progress;
        if (prog) {
          if (typeof prog.production_ns === "number") s.productionNs = prog.production_ns;
          if (prog.interface_rmsd_series) s.rmsdSeries = prog.interface_rmsd_series;
          if (typeof prog.ns_completed === "number") {
            s.nsCompleted = prog.ns_completed;
            if (prog.ns_completed > 0) {
              s.phase = s.productionNs != null && prog.ns_completed >= s.productionNs ? "finalizing" : "producing";
            }
          }
        } else if (p.stage) {
          if (typeof p.production_ns === "number") s.productionNs = p.production_ns;
          if (typeof p.replicas === "number") s.replicas = p.replicas;
          if (p.stage === "resolving_complex") s.phase = "preparing";
          else if (p.stage === "md_running" && s.phase !== "producing" && s.phase !== "finalizing") s.phase = "equilibrating";
        }
      }
      s.elapsedSec = elapsed();
      s.logs = withLogs(prev, add);
      return s;
    });
  }, [elapsed, withLogs]);

  const poll = useCallback(
    async (jobId: string, designId: string, token: number) => {
      const run = r.current;
      if (!run.active || token !== run.token) return;
      try {
        const [events, status] = await Promise.all([backend.events(jobId, run.after), backend.status(jobId)]);
        if (!run.active || token !== run.token) return;
        run.failures = 0;
        applyEvents(events);
        if (status.status === "completed") {
          run.active = false;
          clearTimers();
          const result = status.result?.results[0];
          const metrics = result?.metrics ?? {};
          const stable = metrics.md_stable_pass === true;
          const dg = metrics.md_mmgbsa_dg;
          setState((s) => ({
            ...s,
            phase: "complete",
            design: { id: result?.id ?? designId, metrics },
            elapsedSec: elapsed(),
            logs: withLogs(s, [
              {
                kind: stable ? "ok" : "warn",
                text: `Complete · ${stable ? "MD-stable ✓" : "not MD-stable"}${typeof dg === "number" ? ` · ΔG ${dg.toFixed(1)} kcal/mol` : ""}`,
              },
            ]),
          }));
          return;
        }
        if (status.status === "failed" || status.status === "cancelled") {
          run.active = false;
          clearTimers();
          const error = status.error || `MD job ${status.status}`;
          setState((s) => ({ ...s, phase: "error", error, logs: withLogs(s, [{ kind: "error", text: error }]) }));
          return;
        }
      } catch {
        if (!run.active || token !== run.token) return;
        if (++run.failures >= GIVE_UP_AFTER) {
          run.active = false;
          clearTimers();
          const error = "Lost contact with the MD job. It may still be running — reload to reattach.";
          setState((s) => ({
            ...s,
            phase: "error",
            error,
            logs: withLogs(s, [{ kind: "error", text: `Gave up after ${GIVE_UP_AFTER} failed status checks` }]),
          }));
          return;
        }
      }
      run.poll = setTimeout(() => void poll(jobId, designId, token), MD_POLL_MS);
    },
    [backend, applyEvents, clearTimers, elapsed, withLogs],
  );

  const submit = useCallback(
    async (req: MdSubmit) => {
      const run = r.current;
      clearTimers();
      run.after = 0;
      run.active = true;
      run.failures = 0;
      run.lastTickNs = -1;
      run.firstSample = null;
      run.startedAt = Date.now();
      const token = ++run.token;
      setState({ ...INITIAL, phase: "submitting", depth: req.depth, logs: [{ t: 0, kind: "info", text: `Submitting MD run · ${req.depth}` }] });
      try {
        const { jobId, designId } = await backend.submit(req);
        if (!run.active || token !== run.token) return;
        setState((s) => ({ ...s, phase: "preparing", jobId, designId }));
        // 1 s clock: elapsed, and an ETA once two production samples exist.
        run.clock = setInterval(() => {
          if (!run.active || token !== run.token) return clearInterval(run.clock);
          setState((s) => {
            if (!isMdActive(s.phase)) return s;
            const first = run.firstSample;
            const etaSec =
              first && s.nsCompleted != null && s.productionNs != null && s.nsCompleted > first.ns
                ? Math.max(
                    0,
                    Math.round(((Date.now() - first.ms) / 1000 / (s.nsCompleted - first.ns)) * (s.productionNs - s.nsCompleted)),
                  )
                : undefined;
            return { ...s, elapsedSec: elapsed(), etaSec };
          });
        }, 1000);
        run.poll = setTimeout(() => void poll(jobId, designId, token), FIRST_POLL_MS);
      } catch (e) {
        if (!run.active || token !== run.token) return;
        run.active = false;
        clearTimers();
        setState((s) => ({ ...s, phase: "error", error: e instanceof Error ? e.message : "Failed to start MD job" }));
      }
    },
    [backend, clearTimers, poll, elapsed],
  );

  const stop = useCallback(async () => {
    const run = r.current;
    const jobId = state.jobId;
    run.active = false;
    run.token += 1;
    clearTimers();
    if (!jobId) return setState(INITIAL);
    try {
      await backend.stop(jobId);
    } catch {
      /* the card shows Cancelled either way */
    }
    setState((s) => ({ ...s, phase: "error", error: "Cancelled" }));
  }, [backend, clearTimers, state.jobId]);

  const reset = useCallback(() => {
    const run = r.current;
    run.active = false;
    run.token += 1;
    run.startedAt = 0;
    clearTimers();
    setState(INITIAL);
  }, [clearTimers]);

  useEffect(
    () => () => {
      r.current.active = false;
      r.current.token += 1;
      clearTimers();
    },
    [clearTimers],
  );

  return { state, submit, stop, reset };
}
