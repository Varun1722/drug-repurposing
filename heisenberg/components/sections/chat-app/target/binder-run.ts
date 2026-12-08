import { useEffect, useState } from "react";
import { createStore } from "./target-store";

/**
 * Mock binder run, replaying the one run captured live (TARGET-ANALYSIS-RECON.md
 * addendum): queued → designing → every shard fails, ~38 s in. The account that
 * was recorded could not produce candidates, so no success state is known and the
 * mock always ends `failed`. A real service replaces `runAt` with job polling.
 */

export type RunStatus = "queued" | "designing" | "failed";
export type RunLog = { t: number; text: string; fatal?: boolean };

export type RunView = {
  status: RunStatus;
  elapsed: number;
  /** Design attempt (1–3); the live UI says "retrying is routine". */
  attempt: 1 | 2 | 3;
  /** Seconds since design started (0 before). */
  designSec: number;
  logs: readonly RunLog[];
};

/** Seconds after the run was accepted (live: 0 / 3 / 5 / 17 / 32 / 37 / 38). */
const PLANNED = 3;
const DESIGN_START = 5;
const ATTEMPT_2 = 17;
const ATTEMPT_3 = 32;
const SHARDS_FAILED = 37;
export const FAIL_AT = 38;
const ENGINES = ["pxdesign", "bindcraft2", "rfd3", "boltzgen"] as const;
const FAIL_MESSAGE = "No designs were produced: every design engine shard either failed or returned nothing.";
export const WORKER = "1@binder-worker";

export function runAt(elapsed: number): RunView {
  const e = Math.floor(Math.min(elapsed, FAIL_AT));
  const logs: RunLog[] = [{ t: 0, text: "Run accepted by the engine" }, { t: 0, text: `planning picked up by ${WORKER}` }];
  if (e >= PLANNED) logs.push({ t: PLANNED, text: "planning finished" });
  if (e >= DESIGN_START) logs.push({ t: DESIGN_START, text: "design started" });
  if (e >= ATTEMPT_3) ENGINES.forEach((g) => logs.push({ t: ATTEMPT_3, text: `design · attempt 3 — previous attempt: ${g} shard 0 failed transiently` }));
  else if (e >= ATTEMPT_2) ENGINES.forEach((g) => logs.push({ t: ATTEMPT_2, text: `design · attempt 2 — previous attempt: ${g} shard 0 failed transiently` }));
  if (e >= SHARDS_FAILED) ENGINES.forEach((g) => logs.push({ t: SHARDS_FAILED, text: `design failed — ${g} shard 0 failed transiently` }));
  if (e >= FAIL_AT) {
    logs.push(
      { t: FAIL_AT, text: "design · 0 of 4 shards · 4 failed" },
      { t: FAIL_AT, text: "design finished" },
      { t: FAIL_AT, text: `Run failed — ${FAIL_MESSAGE}`, fatal: true },
    );
  }
  return {
    status: e >= FAIL_AT ? "failed" : e >= DESIGN_START ? "designing" : "queued",
    elapsed: e,
    attempt: e >= ATTEMPT_3 ? 3 : e >= ATTEMPT_2 ? 2 : 1,
    designSec: Math.max(0, e - DESIGN_START),
    logs,
  };
}

export const FAILURE = { title: "Failed", message: FAIL_MESSAGE };

/* ------------------------------------------------------------------ store */

/** conversation id → ms timestamp the run was started (absent = no run). */
const runs = createStore<Readonly<Record<string, number>>>({});
export const useRuns = runs.use;
export const startBinderRun = (convId: string) => runs.set((r) => ({ ...r, [convId]: Date.now() }));
export const cancelBinderRun = (convId: string) =>
  runs.set((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== convId)));

/** `RunView` for a started run, re-evaluated every second until it has failed. */
export function useRunView(startedAt: number | undefined): RunView | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt == null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return startedAt == null ? null : runAt((now - startedAt) / 1000);
}
