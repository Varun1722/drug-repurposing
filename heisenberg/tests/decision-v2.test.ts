// 010c2, Amendment 1: decision entry version 2 (lib/dossier-registry.ts). A v2 prediction cites a dossier review of
// its own candidate and at least one edge of that review; v1 is unchanged. Written from the slice contract and the
// 010c2 brief by an independent author who never read the implementation; reviews and edges are made by the real
// refreshReview over stored records (tests/_dossier-010c.ts).

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { exportDossier } from "../lib/dossier-export"
import { getDossierRun, refreshReview, startDossierRun } from "../lib/dossier-records"
import {
  DECISION_POLICY_SHA256,
  DECISION_POLICY_V1,
  DECISION_POLICY_V2,
  getRunRegistry,
  lockPrediction,
} from "../lib/dossier-registry"
import {
  CONTRACT_POLICY,
  DECISION,
  canonical,
  decisionEntry,
  editEntry,
  entryCount,
  exportCount,
  exportOptions,
  isKind,
  pgliteStore,
  seedRun as seed009Run,
  sha256,
  type Store,
} from "./_dossier"
import { OPTIONS, OWNER, RA_DISEASE, TERI, THAL, addEvidence, saveSpecTrace, seedRun, type Obj } from "./_dossier-010c"

/** The contract's DECISION_POLICY_V2, written out here: v1 with its id and first rule replaced. */
const CONTRACT_POLICY_V2 = {
  ...CONTRACT_POLICY,
  id: "heisenberg.decision.v2",
  rules: ["a prediction cites at least one claim or dossier edge of its own candidate", ...CONTRACT_POLICY.rules.slice(1)],
}
const POLICY_V2 = { id: "heisenberg.decision.v2", sha256: sha256(canonical(CONTRACT_POLICY_V2)) }

let store: Store
before(async () => void (store = await pgliteStore()))
after(async () => store.close())

interface World {
  runId: string
  teri: string
  thal: string
  /** Teriflunomide's first review (investigate) and its edge ids. */
  first: { reviewId: string; edgeIds: string[]; proposal: Obj }
  /** Teriflunomide's second review, after a new support trace. */
  second: { reviewId: string; edgeIds: string[]; proposal: Obj }
  /** Thalidomide's review. */
  other: { reviewId: string; edgeIds: string[]; proposal: Obj }
}

async function world(): Promise<World> {
  const db = store.db
  const { runId, ids } = await seedRun(db, [TERI, THAL])
  await addEvidence(db, runId, ids[TERI], { ec: TERI, support: { entails: ["28724365"] }, contrary: { entails: [] } })
  await addEvidence(db, runId, ids[THAL], { ec: THAL, support: { entails: [] }, contrary: { entails: [] } })
  assert.ok(await startDossierRun(db, OWNER, runId, OPTIONS))
  const first = await refreshReview(db, OWNER, runId, ids[TERI])
  const other = await refreshReview(db, OWNER, runId, ids[THAL])
  await saveSpecTrace(db, runId, ids[TERI], TERI, "support", { entails: ["28724365", "31885755"] })
  const second = await refreshReview(db, OWNER, runId, ids[TERI])
  assert.ok(first && second && other)
  assert.notEqual(first.reviewId, second.reviewId, "setup: a new review after the new trace")
  const read = (await getDossierRun(db, OWNER, runId))!
  const proposal = (id: string) => read.reviews.find((r: Obj) => r.reviewId === id)!.review.proposal
  return {
    runId,
    teri: ids[TERI],
    thal: ids[THAL],
    first: { ...first, proposal: proposal(first.reviewId) },
    second: { ...second, proposal: proposal(second.reviewId) },
    other: { ...other, proposal: proposal(other.reviewId) },
  }
}

/** The recorded decision's wording as a v2 entry citing `review` and `edgeIds`, its verdict the review's proposal. */
function v2(w: World, review: { reviewId: string; proposal?: Obj }, edgeIds: string[], over: Obj = {}): Obj {
  return {
    ...structuredClone(DECISION.entry),
    schema_version: 2,
    verdict: review.proposal?.verdict ?? "investigate",
    candidate: { list: "candidates", drug_ec_id: TERI },
    disease: { ...RA_DISEASE },
    cites: { claim_ids: [], evidence_ids: [], review_id: review.reviewId, edge_ids: edgeIds },
    policy: { ...POLICY_V2 },
    ...over,
  }
}
const lock = (w: World, entry: Obj, candidateId = w.teri) => lockPrediction(store.db, OWNER, w.runId, { candidateId, entry: entry as never })

describe("the policies", () => {
  it("v1 is unchanged: the contract's text and its hash", () => {
    assert.deepEqual(DECISION_POLICY_V1, CONTRACT_POLICY)
    assert.equal(DECISION_POLICY_SHA256, sha256(canonical(CONTRACT_POLICY)))
  })
  it("v2 is v1 with its id and first rule replaced", () => {
    assert.deepEqual(DECISION_POLICY_V2, CONTRACT_POLICY_V2)
  })
})

describe("v1 still locks as before", () => {
  it("the 009 decision locks with the v1 policy", async () => {
    const s = await seed009Run(store.db)
    const out = await lockPrediction(store.db, OWNER, s.runId, { candidateId: s.candidateId, entry: decisionEntry(s, DECISION_POLICY_SHA256) as never })
    assert.ok(out)
  })
  it("a v1 entry naming the v2 policy, or carrying a review id, is refused invalid", async () => {
    const s = await seed009Run(store.db)
    const base = decisionEntry(s, DECISION_POLICY_SHA256)
    for (const entry of [
      { ...base, policy: { ...POLICY_V2 } },
      { ...base, cites: { ...base.cites, review_id: "00000000-0000-4000-8000-000000000001", edge_ids: ["00000000-0000-4000-8000-000000000002"] } },
    ]) {
      const before = await entryCount(store.pg)
      await assert.rejects(lockPrediction(store.db, OWNER, s.runId, { candidateId: s.candidateId, entry: entry as never }), isKind("invalid"))
      assert.equal(await entryCount(store.pg), before)
    }
  })
})

describe("v2 cites a review of its candidate and edges of that review", () => {
  it("locks with the review's proposal and one of its edges, and reads back as given", async () => {
    const w = await world()
    const entry = v2(w, w.second, [w.second.edgeIds[0]])
    const out = await lock(w, entry)
    assert.ok(out)
    const reg = (await getRunRegistry(store.db, OWNER, w.runId))!
    assert.equal(reg.length, 1)
    assert.deepEqual(reg[0].entry, entry)
  })

  const refusals: [string, (w: World) => Obj, string][] = [
    ["no edge id", (w) => v2(w, w.second, []), "invalid"],
    ["no review id", (w) => ({ ...v2(w, w.second, [w.second.edgeIds[0]]), cites: { claim_ids: [], evidence_ids: [], edge_ids: [w.second.edgeIds[0]] } }), "invalid"],
    ["an edge of another review of the same candidate", (w) => v2(w, w.second, [w.second.edgeIds[0], w.first.edgeIds[0]]), "dangling"],
    ["a review of another candidate (with its edge)", (w) => v2(w, w.other, [w.other.edgeIds[0]]), "dangling"],
    ["an edge of another candidate's review", (w) => v2(w, w.second, [w.other.edgeIds[0]]), "dangling"],
    ["an unknown edge id", (w) => v2(w, w.second, ["00000000-0000-4000-8000-0000000000ff"]), "dangling"],
    ["the v1 policy on a v2 entry", (w) => v2(w, w.second, [w.second.edgeIds[0]], { policy: { id: "heisenberg.decision.v1", sha256: DECISION_POLICY_SHA256 } }), "invalid"],
  ]
  for (const [what, entry, kind] of refusals) {
    it(`refuses ${what} (${kind}), nothing written`, async () => {
      const w = await world()
      const before = await entryCount(store.pg)
      await assert.rejects(lock(w, entry(w)), isKind(kind))
      assert.equal(await entryCount(store.pg), before)
    })
  }

  it("an older review of the candidate (a newer seq exists) is refused invalid, nothing written", async () => {
    const w = await world()
    const before = await entryCount(store.pg)
    await assert.rejects(lock(w, v2(w, w.first, [w.first.edgeIds[0]])), (e: unknown) => isKind("invalid")(e) && /newest dossier review/.test((e as Error).message))
    assert.equal(await entryCount(store.pg), before)
  })

  it("a duplicate edge id is refused invalid (not dangling), nothing written", async () => {
    const w = await world()
    await assert.rejects(lock(w, v2(w, w.second, [w.second.edgeIds[0], w.second.edgeIds[0]])), isKind("invalid"))
  })

  it("more edge ids than a review can hold (65) is refused over_cap", async () => {
    const w = await world()
    const ids = Array.from({ length: 65 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`)
    await assert.rejects(lock(w, v2(w, w.second, ids)), isKind("over_cap"))
  })

  it("a review of another run is refused, nothing written", async () => {
    const w = await world()
    const x = await world()
    const before = await entryCount(store.pg)
    await assert.rejects(lock(w, v2(w, x.second, [x.second.edgeIds[0]])), isKind("dangling"))
    assert.equal(await entryCount(store.pg), before)
  })
})

describe("a verdict other than the review's proposal needs an Override: rationale", () => {
  const otherVerdict = (p: Obj) => (p.verdict === "defer" ? "abstain" : "defer")

  it("without it: refused invalid, nothing written", async () => {
    const w = await world()
    const before = await entryCount(store.pg)
    await assert.rejects(lock(w, v2(w, w.second, [w.second.edgeIds[0]], { verdict: otherVerdict(w.second.proposal) })), isKind("invalid"))
    assert.equal(await entryCount(store.pg), before)
  })

  it("a rationale that mentions an override without an \"Override:\" sentence is not a reason", async () => {
    const w = await world()
    const rationale = "The reviewer disagrees (no Override statement)."
    await assert.rejects(lock(w, v2(w, w.second, [w.second.edgeIds[0]], { verdict: otherVerdict(w.second.proposal), rationale })), isKind("invalid"))
  })

  it("\"Override:\" with nothing after it is not a reason", async () => {
    const w = await world()
    await assert.rejects(lock(w, v2(w, w.second, [w.second.edgeIds[0]], { verdict: otherVerdict(w.second.proposal), rationale: "Override:   " })), isKind("invalid"))
  })

  it("with a sentence starting \"Override:\" it locks, and both verdicts are kept", async () => {
    const w = await world()
    const verdict = otherVerdict(w.second.proposal)
    const rationale = `Override: the reviewer defers until the second support record is confirmed. ${DECISION.entry.rationale}`
    assert.ok(await lock(w, v2(w, w.second, [w.second.edgeIds[0]], { verdict, rationale })))
    const reg = (await getRunRegistry(store.db, OWNER, w.runId))!
    assert.equal((reg[0].entry as Obj).verdict, verdict)
    const read = (await getDossierRun(store.db, OWNER, w.runId))!
    assert.equal(read.reviews.find((r: Obj) => r.reviewId === w.second.reviewId)!.review.proposal.verdict, w.second.proposal.verdict)
  })
})

describe("revision 1's export refuses a run holding a v2 decision", () => {
  it("unsupported_version, nothing written (a run with reviews but no search or trace)", async () => {
    const db = store.db
    const { runId, ids } = await seedRun(db, [TERI])
    await addEvidence(db, runId, ids[TERI], { ec: TERI, trials: null, support: null, contrary: null })
    assert.ok(await startDossierRun(db, OWNER, runId, OPTIONS))
    const r = await refreshReview(db, OWNER, runId, ids[TERI])
    assert.ok(r)
    const proposal = (await getDossierRun(db, OWNER, runId))!.reviews[0].review.proposal
    const w = { runId, teri: ids[TERI] } as World
    assert.ok(await lock(w, v2(w, { reviewId: r.reviewId, proposal }, [r.edgeIds[0]])))
    const before = await exportCount(store.pg)
    await assert.rejects(exportDossier(db, OWNER, runId, exportOptions({ asOfSeq: 1 })), isKind("unsupported_version"))
    assert.equal(await exportCount(store.pg), before)
  })
})

describe("the read re-checks a stored v2 entry", () => {
  const edits: [string, (w: World, e: Obj) => Obj][] = [
    ["its edge swapped for an edge of the candidate's other review", (w, e) => ({ ...e, cites: { ...e.cites, edge_ids: [w.first.edgeIds[0]] } })],
    ["its review swapped for another candidate's", (w, e) => ({ ...e, verdict: w.other.proposal.verdict, cites: { ...e.cites, review_id: w.other.reviewId, edge_ids: [w.other.edgeIds[0]] } })],
    ["its verdict changed with no Override: rationale", (w, e) => ({ ...e, verdict: e.verdict === "defer" ? "abstain" : "defer" })],
  ]
  for (const [what, edit] of edits) {
    it(`${what} (hash recomputed): getRunRegistry asserts`, async () => {
      const w = await world()
      const out = await lock(w, v2(w, w.second, [w.second.edgeIds[0]]))
      assert.ok(out)
      await editEntry(store.pg, out.entryId, (e) => edit(w, e))
      await assert.rejects(getRunRegistry(store.db, OWNER, w.runId), AssertionError)
    })
  }
})
