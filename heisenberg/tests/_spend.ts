// Shared helpers for the 008c spend-gate tests: a run on the neon-http stand-in (one statement per client call,
// no transactions), raw reads of the ledger, the run row and the console, and the env of the stub provider.
// Everything here reads stored data the way a reviewer would (raw SQL), never through the code under test, so
// a test that compares the two has an independent side. Not a test file.

import { sql } from "drizzle-orm"
import type { PGlite } from "@electric-sql/pglite"
import { setTimeout as sleepFor } from "node:timers/promises"
import { format } from "node:util"

import type { Db } from "../lib/db"
import { setDb } from "../lib/db"
import { llmReservation, type RunMode } from "../lib/estimates"
import { setRunContext, traced } from "../lib/observability"
import { createRun } from "../lib/runs"
import { newNeonHttpTestDb, type NeonHttpHook } from "./_neon-http"
import { rowsOf, type Obj } from "./_stage1-results"
import "./_signed-in"

export const OWNER = "user_test"
export const OTHER_OWNER = "user_other"
/** Sentinels the leak sweep looks for: they must never reach a log line, a ledger row or a partial result. */
export const TEST_GLM_KEY = "glm-test-key-5f3a9c1e7b"
export const PROMPT_SECRET = "PROMPT-SECRET-neuromyelitis-optica-cohort-77"

export interface SpendWorld {
  db: Db
  pglite: PGlite
  counter: { calls: number; statements: { sql: string; params: unknown[] }[] }
  hook: NeonHttpHook
  runId: string
  close: () => Promise<void>
}

export interface SpendDb {
  db: Db
  pglite: PGlite
  counter: SpendWorld["counter"]
  hook: NeonHttpHook
  close: () => Promise<void>
}

/** A fresh database with the real migrations behind the neon-http stand-in, set as the app's database. */
export async function newSpendDb(): Promise<SpendDb> {
  const { db, pglite, counter, hook, close } = await newNeonHttpTestDb()
  setDb(db)
  return {
    db,
    pglite,
    counter,
    hook,
    close: async () => {
      hook.before = null
      setDb(null)
      await close()
    },
  }
}

/** A run of OWNER's (approved on the researcher's behalf by default, as the browser does). */
export const makeRun = (db: Db, opts: { mode?: RunMode; approve?: boolean; owner?: string; disease?: string } = {}) =>
  createRun(db, opts.owner ?? OWNER, opts.disease ?? "rheumatoid arthritis", undefined, {
    mode: opts.mode ?? "deep",
    approve: opts.approve ?? true,
  })

/** A fresh database with one run. */
export async function newSpendWorld(opts: { mode?: RunMode; approve?: boolean; disease?: string } = {}): Promise<SpendWorld> {
  const world = await newSpendDb()
  return { ...world, runId: await makeRun(world.db, opts) }
}

export async function runRow(db: Db, runId: string): Promise<Obj> {
  const [row] = await rowsOf(db, sql`select * from runs where id = ${runId}`)
  return row
}

export const reservationsOf = (db: Db, runId: string) =>
  rowsOf(db, sql`select * from spend_reservations where run_id = ${runId} order by created_at, key`)

export const reservationByKey = async (db: Db, runId: string, key: string): Promise<Obj | undefined> =>
  (await rowsOf(db, sql`select * from spend_reservations where run_id = ${runId} and key = ${key}`))[0]

/** What the ledger says the run row's counters must be (I3), computed from the stored reservations alone. */
export async function ledgerSums(db: Db, runId: string) {
  const [row] = await rowsOf<Obj>(
    db,
    sql`select
      coalesce(sum(estimate_microusd) filter (where state in ('reserved','dispatched')), 0)::int as reserved_microusd,
      coalesce(sum(estimate_tokens) filter (where state in ('reserved','dispatched')), 0)::int as reserved_tokens,
      coalesce(sum(actual_microusd) filter (where state = 'settled'), 0)::int as spent_microusd,
      coalesce(sum(actual_tokens) filter (where state = 'settled'), 0)::int as tokens,
      (count(*) filter (where state in ('reserved','dispatched') and kind in ('llm','exa')))::int as in_flight
    from spend_reservations where run_id = ${runId}`
  )
  return row as { reserved_microusd: number; reserved_tokens: number; spent_microusd: number; tokens: number; in_flight: number }
}

/** The run row's counters as stored (compare with `ledgerSums`, I3). */
export async function counters(db: Db, runId: string) {
  const r = await runRow(db, runId)
  return {
    reserved_microusd: r.reserved_microusd as number,
    reserved_tokens: r.reserved_tokens as number,
    spent_microusd: r.spent_microusd as number,
    tokens: r.tokens as number,
    in_flight: r.in_flight as number,
    overrun_microusd: r.overrun_microusd as number,
  }
}

export const exec = (db: Db, text: string) => db.execute(sql.raw(text))

/** Run `fn` the way a route does after claimRunCall: inside a traced request with the run in context. */
export async function inRun<T>(runId: string, fn: () => Promise<T>, owner = OWNER): Promise<T> {
  let out: T | undefined
  let failure: { error: unknown } | undefined
  await traced("test", async () => {
    setRunContext(owner, runId)
    try {
      out = await fn()
    } catch (error) {
      failure = { error }
    }
    return new Response(null)
  })()
  if (failure) throw failure.error
  return out as T
}

/** What `fn` rejected with (fails when it resolved). */
export async function rejection(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn()
  } catch (error) {
    return error
  }
  throw new Error("expected the call to reject")
}

// ---------- console capture (the log sweep and the "never reported" checks) ----------

export interface Captured {
  /** Every argument list passed to console.log/info/warn/error, as given. */
  calls: { level: "log" | "info" | "warn" | "error"; args: unknown[] }[]
  /** Each call formatted as one line (what a log shipper would see). */
  lines(): string[]
  restore(): void
}

export function captureConsole(): Captured {
  const levels = ["log", "info", "warn", "error"] as const
  const saved = Object.fromEntries(levels.map((l) => [l, console[l]])) as Record<(typeof levels)[number], typeof console.log>
  const calls: Captured["calls"] = []
  for (const level of levels) console[level] = (...args: unknown[]) => void calls.push({ level, args })
  return {
    calls,
    lines: () => calls.map((c) => format(...c.args)),
    restore: () => {
      for (const level of levels) console[level] = saved[level]
    },
  }
}

// ---------- the stub provider's environment ----------

const ENV_KEYS = [
  "LLM_PROVIDER",
  "GLM_API_KEY",
  "GLM_BASE_URL",
  "GLM_MODEL",
  "OPENAI_API_KEY",
  "MAX_TOKENS_PER_RUN",
  "MAX_CALLS_PER_RUN",
  "MAX_SPEND_MICROUSD_PER_RUN",
  "GNINA_JOB_API_URL",
  "MAX_RUNS_PER_DAY",
  "DATABASE_URL",
] as const

/** Point the app at the stub provider (GLM, a real socket) and clear the limits; returns a restore function. */
export function useStubProvider(baseUrl: string, env: Partial<Record<(typeof ENV_KEYS)[number], string>> = {}): () => void {
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  for (const k of ENV_KEYS) delete process.env[k]
  process.env.LLM_PROVIDER = "glm"
  process.env.GLM_API_KEY = TEST_GLM_KEY
  process.env.GLM_BASE_URL = baseUrl
  for (const [k, v] of Object.entries(env)) process.env[k] = v
  return () => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  }
}

/**
 * The reservation one GLM `queryLLM(system, user)` must make: the contract's formula over the bytes of the WHOLE request body
 * (model, messages and the provider's output cap), not the messages alone. tests/spend-llm.test.ts checks this against the body
 * the stub really received.
 */
export function glmReservation(system: string, user: string) {
  const body = {
    model: "glm-5.3",
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: 128_000,
  }
  return llmReservation("glm", "glm-5.3", Buffer.byteLength(JSON.stringify(body)))
}

// node:timers/promises, so a test that fakes globalThis.setTimeout does not make this wait zero.
export const sleep = (ms: number) => sleepFor(ms)

/** Poll `condition` until true (real time), for a state another async path has to reach. */
export async function until(condition: () => boolean | Promise<boolean>, ms = 5_000): Promise<void> {
  const end = Date.now() + ms
  while (!(await condition())) {
    if (Date.now() > end) throw new Error("timed out waiting for a condition")
    await sleep(10)
  }
}
