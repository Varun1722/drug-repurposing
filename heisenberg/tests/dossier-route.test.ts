// 010c2, POST and GET /api/runs/{id}/dossiers (app/api/runs/[id]/dossiers/route.ts): who may start a dossier run,
// on which run, and that a refused request sends no event. Written from the slice contract and the 010c2 brief
// ("Route") by an independent author who never read the implementation. The event sender is a recorder
// (setDossierEventSender); the network throws.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { GET, POST } from "../app/api/runs/[id]/dossiers/route"
import { AssertionError } from "../lib/assert"
import { setAuthResolver } from "../lib/auth"
import { saveRecordedCandidate } from "../lib/candidate-records"
import { setDb } from "../lib/db"
import { getDossierRun, refreshReview, startDossierRun } from "../lib/dossier-records"
import { DOSSIER_RUN_EVENT, setDossierEventSender } from "../lib/dossier-workflow"
import { createRun } from "../lib/runs"
import { cancelRun } from "../lib/spend"
import { CANDIDATE_FIXTURE, OTHER, blockNetwork, pgliteStore, withUserTriggersOff, type NetworkBlock, type Store } from "./_dossier"
import { OPTIONS, OWNER, RA_RAW, TERI, recordedInput, seedRun, type Obj } from "./_dossier-010c"

const BLOCKED = (JSON.parse(readFileSync(new URL("../lib/recorded/gate-b-v3-blocked.json", import.meta.url), "utf8")) as Obj).cases as Obj[]
const HELD_OUT = BLOCKED.find((c) => c.partition === "held_out")!
const CALIBRATION = BLOCKED.find((c) => c.partition === "calibration")!

let store: Store
let network: NetworkBlock
let sent: Obj[]
before(async () => {
  network = blockNetwork()
  store = await pgliteStore()
  setDb(store.db)
})
after(async () => {
  setDb(null)
  network.restore()
  await store.close()
})
beforeEach(() => {
  sent = []
  setDossierEventSender(async (event: Obj) => void sent.push(structuredClone(event)))
  setAuthResolver(async () => ({ isAuthenticated: true, userId: OWNER }))
})
afterEach(() => setDossierEventSender(null))

const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
async function post(runId: string): Promise<{ status: number; body: Obj }> {
  const res = await POST(new Request(`http://localhost/api/runs/${runId}/dossiers`, { method: "POST" }), ctx(runId))
  return { status: res.status, body: (await res.json()) as Obj }
}
async function get(runId: string): Promise<{ status: number; body: Obj }> {
  const res = await GET(new Request(`http://localhost/api/runs/${runId}/dossiers`), ctx(runId))
  return { status: res.status, body: (await res.json()) as Obj }
}
const dossierRows = async () => Number((await store.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM dossier_runs`)).rows[0].n)

/** A refusal: status, the word in its body, no event, no dossier run written, no fetch. */
async function refused(runId: string, status: number, word: string) {
  const before = await dossierRows()
  const out = await post(runId)
  assert.equal(out.status, status, JSON.stringify(out.body))
  assert.ok(JSON.stringify(out.body).includes(word), `the body names ${word}: ${JSON.stringify(out.body)}`)
  assert.deepEqual(sent, [], "no event")
  assert.equal(await dossierRows(), before, "nothing written")
  assert.equal(network.calls(), 0)
}

/** A disease_dossier run whose saved raw manifest has `edit` applied to its result first. */
async function runWithResult(edit: (result: Obj) => void): Promise<string> {
  const runId = await createRun(store.db, OWNER, "crafted disease", undefined, { mode: "deep", plan: "disease_dossier", approve: true })
  const result = structuredClone(RA_RAW.result)
  edit(result)
  const saved = await saveRecordedCandidate(store.db, OWNER, runId, { ...recordedInput(RA_RAW, result), pick: { list: "candidates", drugEcId: TERI } } as never)
  assert.ok(saved, "setup: the crafted manifest saves")
  return runId
}

describe("POST: a valid start", () => {
  it("202 {runId, state: requested} and one event naming the run and its owner; the route writes no dossier run", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    const out = await post(runId)
    assert.equal(out.status, 202)
    assert.deepEqual(out.body, { runId, state: "requested" })
    assert.deepEqual(sent, [{ name: DOSSIER_RUN_EVENT, data: { runId, ownerId: OWNER } }])
    assert.equal(DOSSIER_RUN_EVENT, "dossier/run.requested")
    assert.equal(await dossierRows(), 0)
  })

  it("every selected candidate already reviewed: 200 {runId, dossierRunId, state: complete}, no event", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI])
    const started = await startDossierRun(store.db, OWNER, runId, OPTIONS)
    assert.ok(started)
    assert.ok(await refreshReview(store.db, OWNER, runId, ids[TERI]))
    for (const out of [await post(runId), await post(runId)]) {
      assert.equal(out.status, 200)
      assert.deepEqual(out.body, { runId, dossierRunId: started.dossierRunId, state: "complete" })
    }
    assert.deepEqual(sent, [])
  })

  it("a dossier run with a selected candidate not yet reviewed: the event is sent again, 202 {runId, state: resumed}", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const before = await dossierRows()
    const out = await post(runId)
    assert.equal(out.status, 202)
    assert.deepEqual(out.body, { runId, state: "resumed" })
    assert.deepEqual(sent, [{ name: DOSSIER_RUN_EVENT, data: { runId, ownerId: OWNER } }])
    assert.equal(await dossierRows(), before, "the route writes no second dossier run")
  })

  it("a resume passes the same checks as a start: a cancelled run with an unreviewed candidate is refused, no event", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    await cancelRun(store.db, OWNER, runId)
    await refused(runId, 409, "run_cancelled")
  })
})

describe("POST: refusals send no event and write nothing", () => {
  it("another user's run: 404", async () => {
    const { runId } = await seedRun(store.db, [TERI], { owner: OTHER })
    const out = await post(runId)
    assert.equal(out.status, 404)
    assert.deepEqual(sent, [])
  })

  it("a run id that is not a uuid: not 2xx", async () => {
    const out = await post("not-a-run")
    assert.ok(out.status >= 400 && out.status < 500)
    assert.deepEqual(sent, [])
  })

  it("a docking_first run: 409 step_not_in_plan", async () => {
    const { runId } = await seedRun(store.db, [TERI], { plan: "docking_first" })
    await refused(runId, 409, "step_not_in_plan")
  })

  it("an unapproved run: 409 approval_required", async () => {
    const runId = await createRun(store.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", plan: "disease_dossier", approve: false })
    assert.ok(await saveRecordedCandidate(store.db, OWNER, runId, { ...recordedInput(), pick: { list: "candidates", drugEcId: TERI } } as never))
    await refused(runId, 409, "approval_required")
  })

  it("a cancelled run: 409 run_cancelled", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.equal((await cancelRun(store.db, OWNER, runId)).result, "cancelled")
    await refused(runId, 409, "run_cancelled")
  })

  it("a run past its deadline: 429, naming the time limit", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    await store.pg.query(`UPDATE runs SET deadline_at = now() - interval '1 second' WHERE id = $1`, [runId])
    await refused(runId, 429, "time limit")
  })

  it("a run stopped at its budget: 429, naming the budget", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    await store.pg.query(`UPDATE runs SET stop_reason = 'budget_exhausted', stopped_at = now() WHERE id = $1`, [runId])
    await refused(runId, 429, "budget")
  })

  it("two saved candidates manifests: 409 selector_input_mismatch", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    const second = { ...recordedInput(), jobId: "crafted: a second stage 1 job", pick: { list: "candidates", drugEcId: TERI } }
    assert.ok(await saveRecordedCandidate(store.db, OWNER, runId, second as never))
    assert.equal(Number((await store.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM run_manifests WHERE run_id = $1`, [runId])).rows[0].n), 2, "setup")
    await refused(runId, 409, "selector_input_mismatch")
  })

  it("no saved candidates manifest: 409 candidates_not_saved", async () => {
    const { runId } = await seedRun(store.db, [])
    await refused(runId, 409, "candidates_not_saved")
  })

  it("a saved manifest of the transformed variant: 409 selector_input_mismatch", async () => {
    const runId = await createRun(store.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", plan: "disease_dossier", approve: true })
    const f = structuredClone(CANDIDATE_FIXTURE)
    const pick = { list: "candidates", drugEcId: f.result.candidates[0].drug_ec_id }
    assert.equal(f.request.variant, "transformed")
    assert.ok(await saveRecordedCandidate(store.db, OWNER, runId, { ...recordedInput(f), pick } as never))
    await refused(runId, 409, "selector_input_mismatch")
  })

  const held: [string, (r: Obj) => void][] = [
    ["a held-out MONDO id", (r) => void (r.disease.mondo_id = r.txgnn.node.member_mondo_ids[0] = HELD_OUT.case_id)],
    ["a calibration MONDO id", (r) => void (r.disease.mondo_id = r.txgnn.node.member_mondo_ids[0] = CALIBRATION.case_id)],
    ["a development disease whose PrimeKG node is in a held-out family", (r) => void (r.txgnn.node.node_id = (HELD_OUT.family_ids as string[])[0].slice("primekg:".length))],
  ]
  for (const [what, edit] of held) {
    it(`${what}: 403 held_out_disease, no fetch`, async () => {
      const runId = await runWithResult(edit)
      await refused(runId, 403, "held_out_disease")
    })
  }
})

describe("GET", () => {
  it("a stored row that fails its read check throws the assert (never a 503 \"storage unavailable\")", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    await withUserTriggersOff(store.pg, "dossier_runs", `UPDATE dossier_runs SET dossier_run_sha256 = $1 WHERE run_id = $2`, ["0".repeat(64), runId])
    await assert.rejects(get(runId), AssertionError)
  })

  it("the caller's run: getDossierRun's answer; another user's: 404", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const out = await get(runId)
    assert.equal(out.status, 200)
    assert.deepEqual(out.body, JSON.parse(JSON.stringify(await getDossierRun(store.db, OWNER, runId))))
    setAuthResolver(async () => ({ isAuthenticated: true, userId: OTHER }))
    assert.equal((await get(runId)).status, 404)
  })
})
