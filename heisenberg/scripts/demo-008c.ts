// The 008c sign-off demo: a stop that holds, within a budget. Local only: PGlite with the real migrations (behind the
// neon-http stand-in, one statement per call), a loopback stub provider (LLM_PROVIDER=glm, GLM_BASE_URL on
// 127.0.0.1, port 0), the stage 1 contract double with the recorded fixture, no network, no keys, no Inngest server
// (the workflow's steps are called as the tests call them). Every claim it prints is asserted first: any violated
// claim exits non-zero.
//
//   cd heisenberg && node --import tsx scripts/demo-008c.ts
//
// (a) a run cancelled DURING A RETRY; (b) a run that EXHAUSTS ITS BUDGET with four parallel calls; (c) the stated
// token overshoot, and a provider that breaks its output cap (the overrun is recorded, never hidden).

import assert from "node:assert/strict"
import { sql } from "drizzle-orm"
import { setTimeout as sleep } from "node:timers/promises"
import { GET as budgetRoute } from "../app/api/runs/[id]/budget/route"
import { POST as cancelRoute } from "../app/api/runs/[id]/cancel/route"
import { getRunCandidates } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { CEILINGS, llmCostMicrousd } from "../lib/estimates"
import { queryLLM } from "../lib/llm"
import { RunStoppedError } from "../lib/retry"
import { reserveSpend } from "../lib/spend"
import { STAGE1_SOURCE_PINS } from "../lib/stage-results"
import { runStage1Job, type Stage1JobEventData, type WorkflowDeps, type WorkflowSteps } from "../lib/stage1-job-workflow"
import { startProviderStub, type ProviderStub } from "../tests/_provider-stub"
import { startStage1Double, type Stage1Double } from "../tests/_stage1-double"
import { CAND_FIXTURE, WEB_PIN, candidatesRequest, overlapRequest, rowsOf, type Obj } from "../tests/_stage1-results"
import { OWNER, glmReservation, inRun, makeRun, newSpendDb, useStubProvider as stubProviderEnv } from "../tests/_spend"

const SYS = "You are a demo assistant."
const USR = "Name one repurposing candidate for rheumatoid arthritis."
/** µUSD one stage 1 job is charged in this demo: today's pinned price is 0, so a non-zero price shows the money path. */
const STAGE1_PRICE = 250_000
const t0 = Date.now()
const say = (line = "") => console.log(line)
const head = (title: string) => say(`\n=== ${title} ${"=".repeat(Math.max(0, 76 - title.length))}`)
const json = (value: unknown) => JSON.stringify(value, null, 2)

// Anything that reaches console.error would be a report to Sentry's log line: a stop must never get there.
const reported: string[] = []
const realError = console.error
console.error = (...args: unknown[]) => void reported.push(args.map(String).join(" "))

let db0: Awaited<ReturnType<typeof newSpendDb>>
let db: Db
let stub: ProviderStub
let double: Stage1Double
let restoreEnv: () => void

/** Inngest's step API as a plain stand-in: a step runs once and returns its output; sleeps do not wait. */
function steps(afterRun?: (id: string) => void): WorkflowSteps {
  return {
    run: async <T>(id: string, body: () => Promise<T>) => {
      const out = JSON.parse(JSON.stringify(await body())) as T
      afterRun?.(id)
      return out
    },
    sleep: async () => undefined,
  }
}

async function stage1(runId: string, kind: "candidates" | "treatment_overlap", finish = true, price = STAGE1_PRICE) {
  const request = kind === "candidates" ? candidatesRequest() : overlapRequest()
  const data = { ownerId: OWNER, runId, round: 1, kind, request } as unknown as Stage1JobEventData
  const deps: WorkflowDeps = {
    db,
    client: { baseUrl: double.url, signer: double.signer },
    limits: { pollsMax: 3, pollDeadlineMs: 120_000 },
    inFlightMax: 4,
    code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
    policy: CAND_FIXTURE.pins.policy,
    budget: CAND_FIXTURE.pins.budget,
    pins: STAGE1_SOURCE_PINS,
    now: () => new Date(),
    stage1PriceMicrousd: price,
  }
  // The double's worker finishes the job as soon as it accepted it (the recorded result), as a real worker would.
  const out = await runStage1Job(steps((id) => id === "submit" && finish && double.finish(double.ledger().at(-1)!.jobId, { state: "done" })), deps, data)
  return out as Obj
}

const state = async (runId: string) => (await rowsOf(db, sql`select * from runs where id = ${runId}`))[0]
const reservations = async (runId: string) => rowsOf(db, sql`select key, kind, state, basis, estimate_microusd, actual_microusd, estimate_tokens, actual_tokens, overrun from spend_reservations where run_id = ${runId} order by created_at, key`)
const call = (runId: string) => inRun(runId, () => queryLLM(SYS, USR, { maxTotalMs: 60_000 }))
const stopOf = (e: unknown) => (e instanceof RunStoppedError ? `RunStoppedError(${e.reason}, HTTP ${e.status})` : `NOT A STOP: ${String(e)}`)
const params = (runId: string) => ({ params: Promise.resolve({ id: runId }) })
const ctx = (runId: string) => params(runId)

async function budget(runId: string): Promise<Obj> {
  const res = await budgetRoute(new Request(`http://x/api/runs/${runId}/budget`), ctx(runId))
  assert.equal(res.status, 200)
  return (await res.json()) as Obj
}

function showPartial(b: Obj) {
  say("partial result, GET /api/runs/{id}/budget:")
  say(json({ status: b.status, stop: b.stop, stages: b.stages, spend: b.spend, reservations: b.reservations }))
}

async function kept(runId: string, out: Obj) {
  const candidates = (await getRunCandidates(db, OWNER, runId)) ?? []
  assert.equal(out.state, "done")
  assert.equal(out.saveState, "saved")
  assert.ok(candidates.length > 0)
  const [result] = await rowsOf(db, sql`select id from stage_results where run_id = ${runId}`)
  say(`kept artifact: stage result ${result.id}, manifest ${candidates[0].manifestId}, ${candidates.length} candidates saved`)
  return candidates
}

let a: string
let b: string
let before: number
let CEILING: number
let R: { tokens: number; microusd: number }

async function cancelDuringRetry(): Promise<void> {
// ---------------------------------------------------------------- (a)
head("(a) a run cancelled DURING A RETRY")
a = await makeRun(db)
const outA = await stage1(a, "candidates")
const candidatesA = await kept(a, outA)

// Attempt 1 gets a 503 with Retry-After 4 s, so the backoff is long; the cancel lands inside it.
stub.plan({ kind: "status", status: 503, headers: { "retry-after-ms": "4000" } }, { kind: "reply", content: "MUST NEVER BE SENT" })
const pending = call(a).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }))
await stub.waitForRequests(1)
for (let i = 0; i < 200 && !(await reservations(a)).some((r) => r.kind === "llm" && r.state === "settled"); i++) await sleep(10)
before = stub.requests.length
const cancelStart = Date.now()
const cancelRes = await cancelRoute(new Request(`http://x/api/runs/${a}/cancel`, { method: "POST" }), ctx(a))
const cancelBody = (await cancelRes.json()) as Obj
const outcome = await pending
const woke = Date.now() - cancelStart
assert.equal(cancelRes.status, 200)
assert.equal(outcome.ok, false)
assert.ok(!outcome.ok && outcome.e instanceof RunStoppedError && outcome.e.reason === "cancelled", "the call ends with the stop, not a failure")
assert.ok(woke < 2_500, `the backoff must wake on the cancel (took ${woke} ms)`)
await sleep(300)
say(`POST /api/runs/{id}/cancel -> ${cancelRes.status} ${JSON.stringify({ status: cancelBody.status, stop_reason: cancelBody.stop_reason })}`)
say(`the call's outcome: ${stopOf(!outcome.ok ? outcome.e : null)} after ${woke} ms (its 4 s backoff was cut short): a stop, not a failure`)
say(`stub provider requests: ${before} before the cancel, ${stub.requests.length} after (attempt 2 was never sent)`)
assert.equal(stub.requests.length, before)
assert.equal(before, 1)
const rowsA = await reservations(a)
say("reservations (state/basis):")
for (const r of rowsA) say(`  ${r.kind.padEnd(6)} ${r.state}/${r.basis}  estimate ${r.estimate_microusd} µUSD, actual ${r.actual_microusd} µUSD`)
const llmA = rowsA.filter((r) => r.kind === "llm")
assert.equal(llmA.length, 1)
assert.deepEqual([llmA[0].state, llmA[0].basis, Number(llmA[0].actual_microusd)], ["settled", "refused", 0], "attempt 1 settled refused at 0")
assert.ok(rowsA.every((r) => r.state === "settled" || r.state === "released"), "no reservation left open")
const runA = await state(a)
say(`runs.status = ${runA.status}, stop_reason = ${runA.stop_reason}, in_flight = ${runA.in_flight}, reserved_microusd = ${runA.reserved_microusd}`)
assert.deepEqual([runA.status, runA.stop_reason, Number(runA.in_flight), Number(runA.reserved_microusd)], ["cancelled", "cancelled", 0, 0])
const budgetA = await budget(a)
showPartial(budgetA)
const s1 = budgetA.stages.find((s: Obj) => s.step === "stage1_candidates")
assert.equal(s1.state, "completed")
assert.ok(s1.artifacts.length > 0 && s1.artifacts[0].manifestId)
assert.ok(budgetA.stages.filter((s: Obj) => s.state === "not_started").every((s: Obj) => s.reason === "cancelled"))
assert.equal(Number(budgetA.spend.actual_microusd), STAGE1_PRICE, "only the finished stage 1 job was charged")
say(`actual vs estimated: ${budgetA.spend.actual_microusd} µUSD / ${budgetA.spend.actual_tokens} tokens charged; the estimate expected ${budgetA.spend.estimated_microusd} µUSD / ${budgetA.spend.estimated_tokens} tokens`)
assert.equal(((await getRunCandidates(db, OWNER, a)) ?? []).length, candidatesA.length, "the finished stage's candidates are still readable")
}

async function afterTheCancel(): Promise<void> {
say("\nafter the cancel, nothing paid starts:")
const llmAfter = await call(a).then(() => "SENT", (e: unknown) => stopOf(e))
const ledgerBefore = double.ledger().length
const s1After = await stage1(a, "treatment_overlap", false)
const dock = await reserveSpend(db, { runId: a, key: "dock:1:demo", kind: "dock", microusd: 1_070_000, tokens: 0 })
say(`  new LLM call            -> ${llmAfter}`)
say(`  new stage 1 submit      -> state ${s1After.state} (returned, nothing thrown); stage 1 worker's ledger ${ledgerBefore} -> ${double.ledger().length} jobs`)
say(`  new docking reservation -> ${dock.ok ? "RESERVED" : `refused: ${dock.reason}`}`)
say(`  stub provider requests  -> ${stub.requests.length} (unmoved)`)
assert.match(llmAfter, /cancelled/)
assert.equal(s1After.state, "cancelled")
assert.equal(double.ledger().length, ledgerBefore)
assert.deepEqual(dock, { ok: false, reason: "cancelled" })
assert.equal(stub.requests.length, before)
assert.deepEqual(reported, [], "a cancel is never reported as an error")
say("checks: the call ended with the stop; the stub count did not move; no reservation open; the artifact kept; nothing reported as an error")
}

async function exhaustBudget(): Promise<void> {
// ---------------------------------------------------------------- (b1)
head("(b) a run that EXHAUSTS ITS BUDGET: (b1) four parallel calls, room for two")
// The ceiling: the stage 1 charge plus 2.5 reservations, so two attempts fit beside each other and a third cannot.
CEILING = STAGE1_PRICE + Math.floor(R.microusd * 2.5)
process.env.MAX_SPEND_MICROUSD_PER_RUN = String(CEILING)
b = await makeRun(db)
const outB = await stage1(b, "candidates")
await kept(b, outB)
say(`one attempt reserves ${R.microusd} µUSD / ${R.tokens} tokens (request bytes + 64 + the 128,000-token output cap); ceiling ${CEILING} µUSD`)
const reqs0 = stub.requests.length
stub.plan({ kind: "hold" })
let peak = 0
const sampler = setInterval(() => {
  void state(b).then((r) => void (peak = Math.max(peak, Number(r.spent_microusd) + Number(r.reserved_microusd))))
}, 25)
const four = [1, 2, 3, 4].map(() => call(b).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e })))
await stub.waitForRequests(reqs0 + 2)
await sleep(1_000) // calls 3 and 4 have polled for a slot a few times by now: they fit alone, not beside the two open reservations
const held = stub.requests.length - reqs0
const midRun = await state(b)
const mid = Number(midRun.spent_microusd) + Number(midRun.reserved_microusd)
say(`while the stub holds the replies: requests received ${held}, spent + reserved = ${mid} µUSD (ceiling ${CEILING}), in_flight ${midRun.in_flight}, stop_reason ${midRun.stop_reason}`)
assert.equal(held, 2, "exactly the two that fit are sent")
assert.ok(mid <= CEILING)
assert.equal(Number(midRun.in_flight), 2)
assert.equal(midRun.stop_reason, null, "waiting for a slot records no stop")
stub.plan({ kind: "reply", content: "ok" })
stub.release()
const results = await Promise.all(four)
clearInterval(sampler)
await sleep(50)
const runB1 = await state(b)
say(`after the release: ${results.filter((r) => r.ok).length} of 4 calls answered (the last two waited for a slot); stub requests this run: ${stub.requests.length - reqs0} (4 total)`)
say(`highest spent + reserved at any sample: ${peak} µUSD against the ceiling ${CEILING}; final spent ${runB1.spent_microusd}, reserved ${runB1.reserved_microusd}, in_flight ${runB1.in_flight}, stop_reason ${runB1.stop_reason}`)
assert.ok(results.every((r) => r.ok), "all four are answered")
assert.equal(stub.requests.length - reqs0, 4)
assert.ok(peak <= CEILING, "spent + reserved never passed the ceiling")
assert.deepEqual([Number(runB1.reserved_microusd), Number(runB1.in_flight), runB1.stop_reason], [0, 0, null])
}

async function exhaustedResult(): Promise<void> {
// ---------------------------------------------------------------- (b2)
say("\n(b2) a run whose measured usage uses up the ceiling (sequential calls, each about 40% of it)")
const C2 = 1_200_000
process.env.MAX_SPEND_MICROUSD_PER_RUN = String(C2)
const b2 = await makeRun(db)
const outB2 = await stage1(b2, "candidates", true, 0)
await kept(b2, outB2)
const perCall = Math.round(C2 * 0.4)
const completion = Math.round((perCall * 1_000 - 1_000 * 1_400) / 4_400)
const usage2 = { prompt_tokens: 1_000, completion_tokens: completion, total_tokens: 1_000 + completion }
const cost2 = llmCostMicrousd("glm", "glm-5.3", usage2.prompt_tokens, usage2.completion_tokens)
assert.ok(cost2 <= R.microusd && usage2.total_tokens <= R.tokens, "the stub stays within the reservation: no overrun here")
stub.plan({ kind: "reply", content: "ok", usage: usage2 })
say(`ceiling ${C2} µUSD; each reply's usage costs ${cost2} µUSD (${usage2.total_tokens} tokens); one attempt reserves ${R.microusd}`)
const base2 = stub.requests.length
const outcomes: string[] = []
for (let i = 1; i <= 2; i++) {
  outcomes.push(await call(b2).then(() => "answered", (e: unknown) => stopOf(e)))
  const r = await state(b2)
  say(`call ${i}: ${outcomes[i - 1]}; spent ${r.spent_microusd} µUSD, reserved ${r.reserved_microusd}, stub requests ${stub.requests.length - base2}`)
  assert.equal(outcomes[i - 1], "answered")
}
const sent2 = stub.requests.length
const third = await call(b2).then(() => "SENT", (e: unknown) => stopOf(e))
const runB = await state(b2)
say(`call 3: ${third} (spent ${runB.spent_microusd} + one attempt's ${R.microusd} would pass ${C2}; the stop is final); stub requests ${sent2} -> ${stub.requests.length}`)
assert.match(third, /budget_exhausted/)
assert.equal(stub.requests.length, sent2)
assert.equal(runB.stop_reason, "budget_exhausted")
assert.ok(Number(runB.spent_microusd) <= C2)
assert.deepEqual([Number(runB.reserved_microusd), Number(runB.in_flight), runB.status], [0, 0, "running"])
const later = await call(b2).then(() => "SENT", (e: unknown) => stopOf(e))
say(`a later call -> ${later}; stub requests still ${stub.requests.length}`)
assert.match(later, /budget_exhausted/)
assert.equal(stub.requests.length, sent2)
const budgetB = await budget(b2)
showPartial(budgetB)
const kb = budgetB.stages.find((s: Obj) => s.step === "stage1_candidates")
assert.equal(kb.state, "completed")
assert.ok(budgetB.stages.filter((s: Obj) => s.state === "not_started").every((s: Obj) => s.reason === "budget_exhausted"))
assert.equal(Number(budgetB.spend.actual_microusd), 2 * cost2)
say(`kept: stage1_candidates ${kb.state} with artifacts ${JSON.stringify(kb.artifacts)}; the two answered calls were measured and stay in the ledger`)
say(`actual vs estimated: ${budgetB.spend.actual_microusd} µUSD / ${budgetB.spend.actual_tokens} tokens charged against ${2 * R.microusd} µUSD / ${2 * R.tokens} tokens reserved for the two (the estimate record expected ${budgetB.spend.estimated_microusd} µUSD for the whole run)`)
assert.deepEqual(reported, [], "a limit is never reported as an error")
delete process.env.MAX_SPEND_MICROUSD_PER_RUN
}

async function overshoot(): Promise<void> {
// ---------------------------------------------------------------- (c)
head("(c) the stated overshoot, and a provider that breaks its output cap")
const c = await makeRun(db)
const tokenCeiling = CEILINGS.deep.tokensMax
say(`worst-case token overshoot under the two stated assumptions (the provider honours max_tokens 128000; a prompt's tokens never exceed its bytes + 64): 0 tokens, 0 µUSD`)
say(`checked in (b1): spent + reserved never passed ${CEILING} µUSD; token ceiling ${tokenCeiling}, reserved per attempt ${R.tokens}`)
const usage = { prompt_tokens: 1_000, completion_tokens: R.tokens + 72_000, total_tokens: 1_000 + R.tokens + 72_000 }
stub.plan({ kind: "reply", content: "a reply longer than the cap allows", usage })
const base = stub.requests.length
assert.equal(await call(c), "a reply longer than the cap allows")
const charged = llmCostMicrousd("glm", "glm-5.3", usage.prompt_tokens, usage.completion_tokens)
const runC = await state(c)
const rowC = (await reservations(c))[0]
say(`the stub reported ${usage.total_tokens} tokens against a reservation of ${R.tokens}: charged ${charged} µUSD against ${R.microusd} reserved`)
say(`recorded: overrun_microusd = ${runC.overrun_microusd}, reservation overrun = ${rowC.overrun}, stop_reason = ${runC.stop_reason}`)
assert.equal(Number(runC.overrun_microusd), charged - R.microusd)
assert.equal(runC.stop_reason, "overrun")
assert.equal(rowC.overrun, true)
const laterC = await call(c).then(() => "SENT", (e: unknown) => stopOf(e))
say(`after the overrun nothing more is reserved: a later call -> ${laterC}; stub requests ${base + 1} -> ${stub.requests.length}`)
assert.match(laterC, /overrun/)
assert.equal(stub.requests.length, base + 1)
const budgetC = await budget(c)
assert.equal(Number(budgetC.spend.overrun_microusd), charged - R.microusd)
say(`the partial result's overrun: ${budgetC.spend.overrun_microusd} µUSD (stop: ${JSON.stringify(budgetC.stop?.reason)})`)
}

async function main(): Promise<void> {
  db0 = await newSpendDb()
  db = db0.db
  stub = await startProviderStub()
  double = await startStage1Double()
  restoreEnv = stubProviderEnv(stub.url)
  R = glmReservation(SYS, USR)
  await cancelDuringRetry()
  await afterTheCancel()
  await exhaustBudget()
  await exhaustedResult()
  await overshoot()
  say(`\nOK: every claim above was asserted (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  restoreEnv()
  console.error = realError
  await stub.close()
  await double.close()
  await db0.close()
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`DEMO FAILED: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  }
)
