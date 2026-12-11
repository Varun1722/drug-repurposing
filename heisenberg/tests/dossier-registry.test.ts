// 009: the append-only registry of locked predictions, public outcomes and corrections (lib/dossier-registry.ts),
// and the claim cap it closes (lib/evidence-records.ts). Written from the slice contract (docs/rolling-wave/
// heisenberg/slices/009-canonical-dossier-export.md) and the shared interface by an independent author, through a
// real Postgres (PGlite) with the real migrations and through drizzle's production driver (neon-http) over it.
// Failure cases (2) overwrite, (3) dangling, (5) caps, (7) outcome rules and timing, (8) authorization, (9)
// versions; invariants I1 (write side), I4, I5, I6, I7. The network is unreachable for the whole file.

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, beforeEach, describe, it } from "node:test"

import { canonicalJson } from "../lib/candidate-records"
import {
  CLAIMS_PER_CANDIDATE_MAX,
  DECISION_POLICY_SHA256,
  DECISION_POLICY_V1,
  DOSSIER_ENTRIES_PER_RUN_MAX,
  DOSSIER_ENTRY_BYTES_MAX,
  ENTRY_TEXT_CHARS_MAX,
  RATIONALE_CHARS_MAX,
  getRunRegistry,
  outcomeTiming,
} from "../lib/dossier-registry"
import { CEILINGS } from "../lib/estimates"
import {
  CLAIMS_PER_CANDIDATE_MAX as EVIDENCE_CLAIMS_MAX,
  EvidenceRecordError,
  getRunClaims,
  saveClaim,
} from "../lib/evidence-records"
import { createRun, deleteRun } from "../lib/runs"
import {
  CANDIDATE_FIXTURE,
  OUTCOME,
  CONTRACT_POLICY,
  OTHER,
  OWNER,
  type Obj,
  RECORDED_AT_SQL,
  STORES,
  type Seeded,
  type Store,
  aravaClaim,
  aubagioClaim,
  assertsWith,
  type NetworkBlock,
  blockNetwork,
  canonical,
  claimCount,
  correction,
  correctionEntry,
  decisionEntry,
  dossierRows,
  editEntry,
  entryCount,
  isKind,
  lock,
  outcome,
  outcomeEntry,
  pgliteStore,
  reset,
  saveCandidate,
  saveOk,
  seedRun,
  sha256,
  unverifiedClaim,
  utf8Bytes,
  violates,
  withUserTriggersOff,
} from "./_dossier"
import { resultWithRows } from "./_stage1-results"

const MICROS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/
const decision = (s: Seeded) => decisionEntry(s, DECISION_POLICY_SHA256)

let network: NetworkBlock
before(() => void (network = blockNetwork()))
after(() => {
  network.restore()
  assert.equal(network.calls(), 0, "report mode: no fetch in the whole file")
})

async function storedEntry(s: Store, id: string): Promise<Obj> {
  return (await s.pg.query<Obj>(`SELECT id, run_id, seq, kind, candidate_id, refers_to, entry, entry_sha256, ${RECORDED_AT_SQL} AS recorded_at FROM dossier_entries WHERE id = $1`, [id])).rows[0]
}

/** Lock the fixture's prediction, append its outcome and its correction; [decision, outcome, correction]. */
async function appendDemo(s: Store, seeded: Seeded) {
  const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
  assert.ok(d, "the prediction locks")
  const o = await outcome(s.db, OWNER, seeded.runId, d.entryId, outcomeEntry(seeded))
  assert.ok(o, "the outcome appends")
  const c = await correction(s.db, OWNER, seeded.runId, d.entryId, correctionEntry())
  assert.ok(c, "the correction appends")
  return [d, o, c] as const
}

describe("pinned constants", () => {
  it("has the contract's caps and the same claim cap in both modules", () => {
    assert.deepEqual(
      [CLAIMS_PER_CANDIDATE_MAX, EVIDENCE_CLAIMS_MAX, DOSSIER_ENTRIES_PER_RUN_MAX, DOSSIER_ENTRY_BYTES_MAX, RATIONALE_CHARS_MAX, ENTRY_TEXT_CHARS_MAX],
      [20, 20, 100, 16 * 1024, 2000, 1000]
    )
  })

  it("pins DECISION_POLICY_V1 as the contract writes it, and its sha256 is of its canonical JSON", () => {
    assert.deepEqual(DECISION_POLICY_V1, CONTRACT_POLICY)
    assert.equal(DECISION_POLICY_SHA256, sha256(canonical(CONTRACT_POLICY)))
    assert.equal(canonicalJson(CONTRACT_POLICY), canonical(CONTRACT_POLICY))
  })

  it("(5) the dossier caps per mode are CEILINGS' dossiersMax: fast 0, deep 10", () => {
    assert.deepEqual([CEILINGS.fast.dossiersMax, CEILINGS.deep.dossiersMax], [0, 10])
  })
})

describe("(7) outcomeTiming, pure (D6: the lock's own UTC day is before_lock)", () => {
  const pinned = (value: string) => ({ state: "pinned" as const, value })
  const cases: [string, string, Obj, string][] = [
    ["a day after the lock day", "2026-12-10T23:59:59.999999Z", pinned("2026-12-11"), "after_lock"],
    ["the lock day, lock at the first microsecond", "2026-12-10T00:00:00.000000Z", pinned("2026-12-10"), "before_lock"],
    ["the lock day, lock at the last microsecond", "2026-12-10T23:59:59.999999Z", pinned("2026-12-10"), "before_lock"],
    ["a day before the lock day", "2026-12-10T00:00:00.000000Z", pinned("2026-12-09"), "before_lock"],
    ["the recorded outcome's date against today's lock", "2026-12-10T11:00:00.000000Z", pinned("2026-02-25"), "before_lock"],
    ["a year later, earlier month", "2026-12-10T12:00:00.000000Z", pinned("2027-01-01"), "after_lock"],
    ["not reported", "2026-12-10T12:00:00.000000Z", { state: "not_reported", reason: "no date" }, "unknown"],
    ["not applicable", "2026-12-10T12:00:00.000000Z", { state: "not_applicable", reason: "no date" }, "unknown"],
  ]
  for (const [what, lockAt, firstAvailable, expected] of cases) {
    it(`${what}: ${expected}`, () => assert.equal(outcomeTiming(lockAt, firstAvailable as never), expected))
  }
})

for (const [driver, open] of STORES) {
  describe(`the registry through ${driver}`, () => {
    let s: Store
    let seeded: Seeded
    before(async () => void (s = await open()))
    after(() => s.close())
    beforeEach(async () => {
      await reset(s.pg)
      seeded = await seedRun(s.db)
      if (s.counter) s.counter.calls = 0
    })
    const calls = () => s.counter?.calls ?? 1
    const zero = () => void (s.counter && (s.counter.calls = 0))

    it("appends the prediction, its outcome and its correction, one statement each, stored exactly as given", async () => {
      zero()
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      assert.equal(calls(), 1, "one Neon HTTP request per append")
      zero()
      const o = await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
      assert.equal(calls(), 1, "one Neon HTTP request per append")
      zero()
      const c = await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
      assert.equal(calls(), 1, "one Neon HTTP request per append")
      assert.ok(d && o && c)
      assert.deepEqual([d.seq, o.seq, c.seq], [1, 2, 3])

      const want: [typeof d, Obj, string, string | null][] = [
        [d, decision(seeded), "decision", null],
        [o, outcomeEntry(seeded), "outcome", d.entryId],
        [c, correctionEntry(), "correction", d.entryId],
      ]
      for (const [appended, entry, kind, refersTo] of want) {
        const row = await storedEntry(s, appended.entryId)
        assert.deepEqual([row.run_id, row.seq, row.kind, row.candidate_id, row.refers_to], [seeded.runId, appended.seq, kind, seeded.candidateId, refersTo])
        assert.equal(canonical(row.entry), canonical(entry), `${kind}: stored entry is the input`)
        assert.equal(row.entry_sha256, sha256(canonical(entry)), `${kind}: entry_sha256 = sha256(canonical(entry))`)
        assert.match(appended.recordedAt, MICROS)
        assert.equal(appended.recordedAt, row.recorded_at, `${kind}: recordedAt is the SQL text, microseconds kept`)
      }

      zero()
      const registry = await getRunRegistry(s.db, OWNER, seeded.runId)
      assert.ok(registry)
      assert.deepEqual(
        registry.map((r) => [r.entryId, r.runId, r.seq, r.kind, r.candidateId, r.refersTo, r.recordedAt, r.entrySha256, canonical(r.entry)]),
        want.map(([a, entry, kind, refersTo]) => [a.entryId, seeded.runId, a.seq, kind, seeded.candidateId, refersTo, a.recordedAt, sha256(canonical(entry)), canonical(entry)])
      )
    })

    it("gives [] for a run with no entries", async () => {
      assert.deepEqual(await getRunRegistry(s.db, OWNER, seeded.runId), [])
    })

    it("(2) an identical replay returns the same id, seq and recordedAt and writes nothing", async () => {
      const [d, o, c] = await appendDemo(s, seeded)
      zero()
      assert.deepEqual(await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded)), d)
      assert.deepEqual(await outcome(s.db, OWNER, seeded.runId, d.entryId, outcomeEntry(seeded)), o)
      assert.deepEqual(await correction(s.db, OWNER, seeded.runId, d.entryId, correctionEntry()), c)
      if (s.counter) assert.equal(s.counter.calls, 3, "one request per replay")
      assert.equal(await entryCount(s.pg), 3)
    })

    it("(T1, C1) the same correction JSON on the decision and on the outcome is two entries; each replay returns its own", async () => {
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const o = await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
      const onDecision = await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
      const onOutcome = await correction(s.db, OWNER, seeded.runId, o!.entryId, correctionEntry())
      assert.ok(onDecision && onOutcome)
      assert.notEqual(onDecision.entryId, onOutcome.entryId)
      assert.deepEqual([onDecision.seq, onOutcome.seq], [3, 4])
      assert.deepEqual(await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry()), onDecision)
      assert.deepEqual(await correction(s.db, OWNER, seeded.runId, o!.entryId, correctionEntry()), onOutcome)
      assert.equal(await entryCount(s.pg), 4)
      const stored = await Promise.all([onDecision, onOutcome].map((c) => storedEntry(s, c.entryId)))
      assert.deepEqual(stored.map((r) => r.refers_to), [d!.entryId, o!.entryId])
      assert.equal(stored[0].entry_sha256, stored[1].entry_sha256, "the same entry bytes, two targets")
    })

    it("(2) a second, different prediction for the candidate is already_locked; the original is unchanged", async () => {
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const before = await storedEntry(s, d!.entryId)
      const other = { ...decision(seeded), verdict: "defer" }
      await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, other), isKind("already_locked"))
      assert.equal(await entryCount(s.pg), 1)
      assert.deepEqual(await storedEntry(s, d!.entryId), before)
    })

    it("(2) two different predictions for one candidate at once: one locks, the other is already_locked", async () => {
      const a = decision(seeded)
      const b = { ...decision(seeded), verdict: "abstain" }
      const results = await Promise.allSettled([lock(s.db, OWNER, seeded.runId, seeded.candidateId, a), lock(s.db, OWNER, seeded.runId, seeded.candidateId, b)])
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1)
      const refused = results.find((r) => r.status === "rejected") as PromiseRejectedResult
      isKind("already_locked")(refused.reason)
      assert.equal(await entryCount(s.pg), 1)
    })

    describe("(3) dangling references (dangling, nothing written)", () => {
      async function refused(append: () => Promise<unknown>, kind = "dangling") {
        const before = await dossierRows(s.pg)
        await assert.rejects(append(), isKind(kind))
        assert.deepEqual(await dossierRows(s.pg), before)
      }

      it("a prediction citing a claim of another candidate of the run", async () => {
        const theirs = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim on the known control"))
        const e = decision(seeded)
        e.cites.claim_ids = [seeded.linked.claimId, theirs.claimId]
        await refused(() => lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
      })

      it("a prediction citing a claim of the caller's other run", async () => {
        const other = await seedRun(s.db, OWNER, { disease: "rheumatoid arthritis" })
        const e = decision(seeded)
        e.cites.claim_ids = [seeded.linked.claimId, other.unverified.claimId]
        await refused(() => lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
      })

      it("a prediction citing an unknown claim id", async () => {
        const e = decision(seeded)
        e.cites.claim_ids = [seeded.linked.claimId, randomUUID()]
        await refused(() => lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
      })

      it("a prediction citing an evidence id outside its cited claims", async () => {
        const e = decision(seeded)
        e.cites.claim_ids = [seeded.unverified.claimId]
        await refused(() => lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
      })

      it("a prediction citing an evidence id of a claim of its candidate that it does not cite", async () => {
        const e = decision(seeded)
        e.cites.evidence_ids = [...e.cites.evidence_ids, seeded.outcomeClaim.evidenceIds[0]]
        await refused(() => lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
      })

      it("a prediction citing an unknown evidence id", async () => {
        const e = decision(seeded)
        e.cites.evidence_ids = [seeded.linked.evidenceIds[0], randomUUID()]
        await refused(() => lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
      })

      it("an outcome whose decisionId is another run's decision", async () => {
        const other = await seedRun(s.db, OWNER)
        const theirs = await lock(s.db, OWNER, other.runId, other.candidateId, decision(other))
        await refused(() => outcome(s.db, OWNER, seeded.runId, theirs!.entryId, outcomeEntry(seeded)))
      })

      it("an outcome whose decisionId is another candidate's decision", async () => {
        const claim = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim on the known control"))
        const control = CANDIDATE_FIXTURE.result.known_controls[0]
        const e = { ...decision(seeded), candidate: { drug_ec_id: control.drug_ec_id, list: "known_controls" }, cites: { claim_ids: [claim.claimId], evidence_ids: [] } }
        const theirs = await lock(s.db, OWNER, seeded.runId, seeded.controlId, e)
        assert.ok(theirs, "the control's prediction locks")
        await refused(() => outcome(s.db, OWNER, seeded.runId, theirs.entryId, outcomeEntry(seeded)))
      })

      it("an outcome whose decisionId is not a decision (an outcome, a correction) or unknown", async () => {
        const [d, o, c] = await appendDemo(s, seeded)
        const e = { ...outcomeEntry(seeded), result: "positive" }
        await refused(() => outcome(s.db, OWNER, seeded.runId, o.entryId, e))
        await refused(() => outcome(s.db, OWNER, seeded.runId, c.entryId, e))
        await refused(() => outcome(s.db, OWNER, seeded.runId, randomUUID(), e))
        assert.ok(d)
      })

      it("an outcome citing an unknown claim, or a claim of another candidate", async () => {
        const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
        await refused(() => outcome(s.db, OWNER, seeded.runId, d!.entryId, { ...outcomeEntry(seeded), cites: { claim_ids: [randomUUID()] } }))
        const theirs = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim on the known control"))
        await refused(() => outcome(s.db, OWNER, seeded.runId, d!.entryId, { ...outcomeEntry(seeded), cites: { claim_ids: [theirs.claimId] } }))
      })

      it("a correction to a missing entry or to another run's entry", async () => {
        await refused(() => correction(s.db, OWNER, seeded.runId, randomUUID(), correctionEntry()))
        const other = await seedRun(s.db, OWNER)
        const theirs = await lock(s.db, OWNER, other.runId, other.candidateId, decision(other))
        await refused(() => correction(s.db, OWNER, seeded.runId, theirs!.entryId, correctionEntry()))
      })
    })

    describe("(7) the outcome rules", () => {
      let decisionId: string
      beforeEach(async () => void (decisionId = (await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded)))!.entryId))

      async function refused(entry: Obj, kind: string) {
        await assert.rejects(outcome(s.db, OWNER, seeded.runId, decisionId, entry), isKind(kind))
        assert.equal(await entryCount(s.pg), 1)
      }

      it("a registration with a result other than registration_only is invalid", () =>
        refused({ ...outcomeEntry(seeded), observation_kind: "trial_registration", addresses: "registration", result: "positive" }, "invalid"))
      it("registration_only on anything but a registration is invalid", () =>
        refused({ ...outcomeEntry(seeded), observation_kind: "trial_result", addresses: "registration", result: "registration_only" }, "invalid"))
      it("a registration addressing efficacy is invalid (a registration is not efficacy)", () =>
        refused({ ...outcomeEntry(seeded), observation_kind: "trial_registration", addresses: "efficacy", result: "registration_only" }, "invalid"))
      it("registration_only addressing exposure is invalid", () =>
        refused({ ...outcomeEntry(seeded), observation_kind: "trial_registration", addresses: "exposure", result: "registration_only" }, "invalid"))
      it("a non-registration addressing registration is invalid", () =>
        refused({ ...outcomeEntry(seeded), addresses: "registration" }, "invalid"))

      it("a registration recorded as registration_only, addressing registration, appends", async () => {
        const e = { ...outcomeEntry(seeded), observation_kind: "trial_registration", addresses: "registration", result: "registration_only" }
        assert.ok(await outcome(s.db, OWNER, seeded.runId, decisionId, e))
      })

      it("keeps every result word: positive, null_result, negative, inconclusive", async () => {
        for (const result of ["positive", "null_result", "negative", "inconclusive"]) {
          assert.ok(await outcome(s.db, OWNER, seeded.runId, decisionId, { ...outcomeEntry(seeded), result }), result)
        }
        assert.equal(await entryCount(s.pg), 5)
      })

      it("\"null\" is not a result word", () => refused({ ...outcomeEntry(seeded), result: "null" }, "invalid"))

      it("an outcome citing a claim the prediction cites is not_independent", async () => {
        await refused({ ...outcomeEntry(seeded), cites: { claim_ids: [seeded.linked.claimId] } }, "not_independent")
        await refused({ ...outcomeEntry(seeded), cites: { claim_ids: [seeded.outcomeClaim.claimId, seeded.unverified.claimId] } }, "not_independent")
      })

      it("an outcome citing a new claim over the prediction's artifact is not_independent", async () => {
        const i = aravaClaim(0, seeded.candidateId)
        i.text = "The ARAVA label, cited again by a different claim."
        i.evidence = [i.evidence[2]]
        const same = await saveOk(s.db, OWNER, seeded.runId, i)
        await refused({ ...outcomeEntry(seeded), cites: { claim_ids: [same.claimId] } }, "not_independent")
      })

      for (const value of ["2026-02-30", "2026-13-01", "25 Feb 2026", "soon"]) {
        it(`(T3, C3a) first_available ${value} is not a calendar date: invalid`, () =>
          refused({ ...outcomeEntry(seeded), first_available: { state: "pinned", value } }, "invalid"))

        it(`(Amendment 5a, C3a alone) first_available ${value} on an outcome citing only an undated claim: invalid, naming the rule`, async () => {
          const undated = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "an undated public record"))
          const e = { ...outcomeEntry(seeded), cites: { claim_ids: [undated.claimId] }, first_available: { state: "pinned", value } }
          await assert.rejects(outcome(s.db, OWNER, seeded.runId, decisionId, e), (err) => {
            isKind("invalid")(err)
            assert.ok((err as Error).message.includes("entry.first_available.value: not a YYYY-MM-DD calendar date"), (err as Error).message)
            return true
          })
          assert.equal(await entryCount(s.pg), 1)
        })
      }

      for (const date of ["June 2025", "25 Feb 2026"]) {
        it(`(Amendment 5b, C3c) evidence pinned first_available "${date}" (not a calendar date): the outcome is invalid, naming first_available`, async () => {
          const i = aubagioClaim(seeded.candidateId)
          i.text = `The AUBAGIO label, its first availability recorded as ${date}.`
          for (const ev of i.evidence) ev.dates = { ...ev.dates, first_available: { state: "pinned", value: date } }
          const odd = await saveOk(s.db, OWNER, seeded.runId, i)
          const e = { ...outcomeEntry(seeded), cites: { claim_ids: [odd.claimId] }, first_available: { state: "pinned", value: "2027-01-01" } }
          await assert.rejects(outcome(s.db, OWNER, seeded.runId, decisionId, e), (err) => {
            isKind("invalid")(err)
            assert.ok((err as Error).message.includes("first_available"), (err as Error).message)
            return true
          })
          assert.equal(await entryCount(s.pg), 1)
        })
      }

      it("(T3, C3b) an outcome dated later than its evidence's pinned first_available is invalid", () =>
        refused({ ...outcomeEntry(seeded), first_available: { state: "pinned", value: "2027-01-01" } }, "invalid"))

      it("(T3, C3b) an unpinned first_available when its evidence has a pinned one is invalid", () =>
        refused({ ...outcomeEntry(seeded), first_available: { state: "not_reported", reason: "not checked" } }, "invalid"))

      it("(T3, C3b) the evidence's own date, or an earlier one, appends", async () => {
        assert.equal(OUTCOME.dates.first_available.value, "2026-02-25")
        for (const value of ["2026-02-25", "2026-02-24"]) {
          assert.ok(await outcome(s.db, OWNER, seeded.runId, decisionId, { ...outcomeEntry(seeded), first_available: { state: "pinned", value } }), value)
        }
        assert.equal(await entryCount(s.pg), 3)
      })

      it("(C3b) an outcome citing only claims without a pinned date may leave first_available unpinned", async () => {
        const u = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "an undated record"))
        const e = { ...outcomeEntry(seeded), cites: { claim_ids: [u.claimId] }, first_available: { state: "not_reported", reason: "no date" } }
        assert.ok(await outcome(s.db, OWNER, seeded.runId, decisionId, e))
      })

      it("keeps the producer's source_status words verbatim", async () => {
        const words = "Terminated (recruitment): the sponsor stopped enrolment"
        const e = { ...outcomeEntry(seeded), source_status: { state: "pinned", value: words } }
        const o = await outcome(s.db, OWNER, seeded.runId, decisionId, e)
        assert.equal((await storedEntry(s, o!.entryId)).entry.source_status.value, words)
      })
    })

    describe("(8) another user's run, a missing run or a non-UUID id: null, nothing written", () => {
      it("every function gives null for another user's run", async () => {
        const theirs = await seedRun(s.db, OTHER)
        const d = await lock(s.db, OTHER, theirs.runId, theirs.candidateId, decision(theirs))
        const before = await dossierRows(s.pg)
        assert.equal(await lock(s.db, OWNER, theirs.runId, theirs.candidateId, { ...decision(theirs), verdict: "defer" }), null)
        assert.equal(await outcome(s.db, OWNER, theirs.runId, d!.entryId, outcomeEntry(theirs)), null)
        assert.equal(await correction(s.db, OWNER, theirs.runId, d!.entryId, correctionEntry()), null)
        assert.equal(await getRunRegistry(s.db, OWNER, theirs.runId), null)
        assert.deepEqual(await dossierRows(s.pg), before)
      })

      for (const [what, run] of [
        ["a missing run", () => randomUUID()],
        ["a run id that is not a UUID", () => "not-a-uuid"],
      ] as const) {
        it(`gives null for ${what}`, async () => {
          const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
          assert.equal(await lock(s.db, OWNER, run(), seeded.candidateId, decision(seeded)), null)
          assert.equal(await outcome(s.db, OWNER, run(), d!.entryId, outcomeEntry(seeded)), null)
          assert.equal(await correction(s.db, OWNER, run(), d!.entryId, correctionEntry()), null)
          assert.equal(await getRunRegistry(s.db, OWNER, run()), null)
          assert.equal(await entryCount(s.pg), 1)
        })
      }

      it("gives null for a candidate, decision or refersTo id that is not a UUID", async () => {
        await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
        assert.equal(await lock(s.db, OWNER, seeded.runId, "EC:01600", decision(seeded)), null)
        assert.equal(await outcome(s.db, OWNER, seeded.runId, "1", outcomeEntry(seeded)), null)
        assert.equal(await correction(s.db, OWNER, seeded.runId, "not-a-uuid", correctionEntry()), null)
        assert.equal(await entryCount(s.pg), 1)
      })

      it("never locks a prediction on another user's candidate inside the caller's run", async () => {
        const theirs = await seedRun(s.db, OTHER)
        const r = await lock(s.db, OWNER, seeded.runId, theirs.candidateId, decision(seeded)).catch((e: unknown) => e)
        assert.ok(r === null || r instanceof Error, `refused, got ${JSON.stringify(r)}`)
        assert.equal(await entryCount(s.pg), 0)
      })
    })
  })
}

describe("input refused before SQL (PGlite)", () => {
  let s: Store
  let seeded: Seeded
  before(async () => void (s = await pgliteStore()))
  after(() => s.close())
  beforeEach(async () => {
    await reset(s.pg)
    seeded = await seedRun(s.db)
  })

  describe("(invalid, nothing written)", () => {
    const decisionCases: [string, (e: Obj) => void][] = [
      ["an unknown key", (e) => void (e.confidence = 0.9)],
      ["an unknown key in cites", (e) => void (e.cites.passages = [])],
      ["kind outcome on a decision", (e) => void (e.kind = "outcome")],
      ["an unknown verdict", (e) => void (e.verdict = "supported")],
      ["an unknown proposed_effect", (e) => void (e.proposed_effect = "cure")],
      ["an empty pin", (e) => void (e.endpoint = { state: "pinned" })],
      ["no claim ids", (e) => void (e.cites = { claim_ids: [], evidence_ids: [] })],
      ["a duplicate claim id", (e) => void e.cites.claim_ids.push(e.cites.claim_ids[0])],
      ["a duplicate evidence id", (e) => void e.cites.evidence_ids.push(e.cites.evidence_ids[0])],
      ["a policy id other than heisenberg.decision.v1", (e) => void (e.policy.id = "heisenberg.decision.v2")],
      ["a policy sha256 other than DECISION_POLICY_SHA256", (e) => void (e.policy.sha256 = "0".repeat(64))],
      ["a candidate drug other than the saved row's", (e) => void (e.candidate.drug_ec_id = "EC:00001")],
      ["a candidate list other than the saved row's", (e) => void (e.candidate.list = "known_controls")],
      ["a disease id other than the manifest's", (e) => void (e.disease.mondo_id = "MONDO:0007915")],
      ["a disease name other than the manifest's", (e) => void (e.disease.name = "rheumatoid arthritis")],
      [String.raw`\u0000 in the statement`, (e) => void (e.statement = "Teri\u0000flunomide")],
      ["a lone surrogate in the rationale", (e) => void (e.rationale = "claim \uD800 1")],
      ["a lone surrogate in a pin", (e) => void (e.decided_by = { state: "pinned", value: "x\uDC00" })],
    ]
    for (const [what, edit] of decisionCases) {
      it(`a decision with ${what}`, async () => {
        const e = decisionEntry(seeded, DECISION_POLICY_SHA256)
        edit(e)
        await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, e), isKind("invalid"))
        assert.equal(await entryCount(s.pg), 0)
      })
    }

    // Version 2 is decision v2 since 010c (Amendment 1); an unknown version is still unsupported_version.
    it("(9) a decision with schema_version 3 as input is unsupported_version (failure case 9 names no side)", async () => {
      const e = { ...decisionEntry(seeded, DECISION_POLICY_SHA256), schema_version: 3 }
      await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, e), isKind("unsupported_version"))
      assert.equal(await entryCount(s.pg), 0)
    })

    const outcomeCases: [string, (e: Obj) => void][] = [
      ["an unknown key", (e) => void (e.supports = true)],
      ["evidence_ids in cites (an outcome cites claims)", (e) => void (e.cites.evidence_ids = [])],
      ["no claim ids", (e) => void (e.cites.claim_ids = [])],
      ["a duplicate claim id", (e) => void e.cites.claim_ids.push(e.cites.claim_ids[0])],
      ["an unknown observation_kind", (e) => void (e.observation_kind = "anecdote")],
      ["an unknown addresses", (e) => void (e.addresses = "mechanism")],
      ["a missing independence sentence", (e) => void delete e.independence],
      ["a source_status that is not a pin", (e) => void (e.source_status = "Completed")],
    ]
    for (const [what, edit] of outcomeCases) {
      it(`an outcome with ${what}`, async () => {
        const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
        const e = outcomeEntry(seeded)
        edit(e)
        await assert.rejects(outcome(s.db, OWNER, seeded.runId, d!.entryId, e), isKind("invalid"))
        assert.equal(await entryCount(s.pg), 1)
      })
    }

    const correctionCases: [string, (e: Obj) => void][] = [
      ["an unknown key", (e) => void (e.supersedes = "x")],
      ["kind decision", (e) => void (e.kind = "decision")],
      ["no reason", (e) => void delete e.reason],
    ]
    for (const [what, edit] of correctionCases) {
      it(`a correction with ${what}`, async () => {
        const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
        const e = correctionEntry()
        edit(e)
        await assert.rejects(correction(s.db, OWNER, seeded.runId, d!.entryId, e), isKind("invalid"))
        assert.equal(await entryCount(s.pg), 1)
      })
    }
  })

  describe("(5) text and entry caps (over_cap, nothing written)", () => {
    const x = (n: number) => "x".repeat(n)
    it("the rationale: 2,001 refused, 2,000 locks", async () => {
      const e = decisionEntry(seeded, DECISION_POLICY_SHA256)
      e.rationale = x(RATIONALE_CHARS_MAX + 1)
      await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, e), isKind("over_cap"))
      assert.equal(await entryCount(s.pg), 0)
      e.rationale = x(RATIONALE_CHARS_MAX)
      assert.ok(await lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
    })

    for (const field of ["statement", "effect_basis", "disconfirming_check", "decisive_unknown"]) {
      it(`a decision's ${field} of 1,001 UTF-16 units`, async () => {
        const e = decisionEntry(seeded, DECISION_POLICY_SHA256)
        e[field] = x(ENTRY_TEXT_CHARS_MAX + 1)
        await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, e), isKind("over_cap"))
        assert.equal(await entryCount(s.pg), 0)
      })
    }

    it("counts UTF-16 units, not bytes: a statement of 1,000 '€' (3,000 bytes) locks", async () => {
      const e = decisionEntry(seeded, DECISION_POLICY_SHA256)
      e.statement = "€".repeat(ENTRY_TEXT_CHARS_MAX)
      assert.ok(await lock(s.db, OWNER, seeded.runId, seeded.candidateId, e))
    })

    for (const field of ["statement", "independence"]) {
      it(`an outcome's ${field} of 1,001 units`, async () => {
        const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
        const e = { ...outcomeEntry(seeded), [field]: x(ENTRY_TEXT_CHARS_MAX + 1) }
        await assert.rejects(outcome(s.db, OWNER, seeded.runId, d!.entryId, e), isKind("over_cap"))
        assert.equal(await entryCount(s.pg), 1)
      })
    }

    for (const field of ["corrects", "text", "reason"]) {
      it(`a correction's ${field} of 1,001 units`, async () => {
        const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
        const e = { ...correctionEntry(), [field]: x(ENTRY_TEXT_CHARS_MAX + 1) }
        await assert.rejects(correction(s.db, OWNER, seeded.runId, d!.entryId, e), isKind("over_cap"))
        assert.equal(await entryCount(s.pg), 1)
      })
    }

    it("an entry over 16 KiB canonical with every text under its own cap", async () => {
      const e = decisionEntry(seeded, DECISION_POLICY_SHA256)
      e.rationale = "€".repeat(RATIONALE_CHARS_MAX)
      for (const f of ["statement", "effect_basis", "disconfirming_check", "decisive_unknown"]) e[f] = "€".repeat(ENTRY_TEXT_CHARS_MAX)
      assert.ok(utf8Bytes(canonical(e)) > DOSSIER_ENTRY_BYTES_MAX, "the fixture entry is over the byte cap")
      await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, e), isKind("over_cap"))
      assert.equal(await entryCount(s.pg), 0)
    })

    it("21 claim ids, or 161 evidence ids", async () => {
      const e = decisionEntry(seeded, DECISION_POLICY_SHA256)
      e.cites.claim_ids = Array.from({ length: CLAIMS_PER_CANDIDATE_MAX + 1 }, () => randomUUID())
      await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, e), isKind("over_cap"))
      const f = decisionEntry(seeded, DECISION_POLICY_SHA256)
      f.cites.evidence_ids = Array.from({ length: 161 }, () => randomUUID())
      await assert.rejects(lock(s.db, OWNER, seeded.runId, seeded.candidateId, f), isKind("over_cap"))
      const o = outcomeEntry(seeded)
      o.cites.claim_ids = Array.from({ length: CLAIMS_PER_CANDIDATE_MAX + 1 }, () => randomUUID())
      await assert.rejects(outcome(s.db, OWNER, seeded.runId, randomUUID(), o), isKind("over_cap"))
      assert.equal(await entryCount(s.pg), 0)
    })
  })
})

describe("(5) the caps in storage (PGlite and neon-http)", () => {
  for (const [driver, open] of STORES) {
    describe(driver, () => {
      let s: Store
      before(async () => void (s = await open()))
      after(() => s.close())
      beforeEach(() => reset(s.pg))

      /** A deep or fast run with `n` candidates (EC:20000 + i), each with one unverified claim. */
      async function manyCandidates(n: number, mode: "deep" | "fast") {
        const runId = await createRun(s.db, OWNER, "rheumatoid arthritis", undefined, { mode })
        const result = resultWithRows(n)
        const out: { candidateId: string; claimId: string; drug: string }[] = []
        for (const row of result.candidates) {
          const candidateId = await saveCandidate(s.db, OWNER, runId, { list: "candidates", drugEcId: row.drug_ec_id }, result)
          const { claimId } = await saveOk(s.db, OWNER, runId, unverifiedClaim(candidateId, `a claim on ${row.drug_ec_id}`))
          out.push({ candidateId, claimId, drug: row.drug_ec_id })
        }
        return { runId, candidates: out }
      }
      const fakeSeed = { linked: { claimId: "", evidenceIds: [] }, unverified: { claimId: "", evidenceIds: [] } } as unknown as Seeded
      const decisionFor = (c: { claimId: string; drug: string }) => ({
        ...decisionEntry(fakeSeed, DECISION_POLICY_SHA256),
        candidate: { drug_ec_id: c.drug, list: "candidates" },
        cites: { claim_ids: [c.claimId], evidence_ids: [] },
      })

      it(`the 11th candidate dossier on a deep run is over_cap (CEILINGS.deep.dossiersMax ${CEILINGS.deep.dossiersMax})`, async () => {
        const { runId, candidates } = await manyCandidates(CEILINGS.deep.dossiersMax + 1, "deep")
        for (const c of candidates.slice(0, -1)) assert.ok(await lock(s.db, OWNER, runId, c.candidateId, decisionFor(c)))
        await assert.rejects(lock(s.db, OWNER, runId, candidates.at(-1)!.candidateId, decisionFor(candidates.at(-1)!)), isKind("over_cap"))
        assert.equal(await entryCount(s.pg), CEILINGS.deep.dossiersMax)
      })

      it("the 10th and 11th dossiers appended at once: exactly one locks", async () => {
        const { runId, candidates } = await manyCandidates(CEILINGS.deep.dossiersMax + 1, "deep")
        for (const c of candidates.slice(0, -2)) assert.ok(await lock(s.db, OWNER, runId, c.candidateId, decisionFor(c)))
        const results = await Promise.allSettled(candidates.slice(-2).map((c) => lock(s.db, OWNER, runId, c.candidateId, decisionFor(c))))
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1)
        isKind("over_cap")((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason)
        assert.equal(await entryCount(s.pg), CEILINGS.deep.dossiersMax)
        const seqs = (await s.pg.query<{ seq: number }>(`SELECT seq FROM dossier_entries ORDER BY seq`)).rows.map((r) => r.seq)
        assert.deepEqual(seqs, Array.from({ length: CEILINGS.deep.dossiersMax }, (_, i) => i + 1), "no two appends share a seq")
      })

      it("the first candidate dossier on a fast run is over_cap (CEILINGS.fast.dossiersMax 0)", async () => {
        const { runId, candidates } = await manyCandidates(1, "fast")
        await assert.rejects(lock(s.db, OWNER, runId, candidates[0].candidateId, decisionFor(candidates[0])), isKind("over_cap"))
        assert.equal(await entryCount(s.pg), 0)
      })

      it("the 21st claim on a candidate is EvidenceRecordError over_cap; a replayed save on a full candidate is not refused", async () => {
        const seeded = await seedRun(s.db) // 3 claims on the candidate
        const first = (await getRunClaims(s.db, OWNER, seeded.runId))!.length
        assert.equal(first, 3)
        for (let i = first; i < CLAIMS_PER_CANDIDATE_MAX; i++) await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, `claim ${i}`))
        assert.equal(await claimCount(s.pg), CLAIMS_PER_CANDIDATE_MAX)
        await assert.rejects(
          saveClaim(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "the 21st claim")),
          (e) => e instanceof EvidenceRecordError && e.kind === "over_cap"
        )
        assert.equal(await claimCount(s.pg), CLAIMS_PER_CANDIDATE_MAX)
        assert.deepEqual(await saveClaim(s.db, OWNER, seeded.runId, aravaClaim(0, seeded.candidateId)), seeded.linked, "a replay is a no-op")
        assert.ok(await saveClaim(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "another candidate has room")))
      })

      it("the 20th and 21st claims saved at once: exactly one saves", async () => {
        const seeded = await seedRun(s.db)
        for (let i = 3; i < CLAIMS_PER_CANDIDATE_MAX - 1; i++) await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, `claim ${i}`))
        const results = await Promise.allSettled(["twentieth", "twenty-first"].map((t) => saveClaim(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, t))))
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1)
        const reason = (results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason
        assert.ok(reason instanceof EvidenceRecordError && reason.kind === "over_cap", String(reason))
        assert.equal(await scalar(s, `SELECT count(*)::int AS n FROM claim_records WHERE candidate_id = '${seeded.candidateId}'`), CLAIMS_PER_CANDIDATE_MAX)
      })

      it("(T1) the 101st entry of a run is over_cap (a chain of identical corrections, each on the one before)", async () => {
        const seeded = await seedRun(s.db)
        const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
        let target = d!.entryId
        for (let i = 1; i < DOSSIER_ENTRIES_PER_RUN_MAX; i++) {
          const c = await correction(s.db, OWNER, seeded.runId, target, correctionEntry())
          assert.ok(c)
          assert.equal(c.seq, i + 1)
          target = c.entryId
        }
        assert.equal(await entryCount(s.pg), DOSSIER_ENTRIES_PER_RUN_MAX)
        await assert.rejects(correction(s.db, OWNER, seeded.runId, target, correctionEntry()), isKind("over_cap"))
        assert.equal(await entryCount(s.pg), DOSSIER_ENTRIES_PER_RUN_MAX)
        assert.equal((await getRunRegistry(s.db, OWNER, seeded.runId))!.length, DOSSIER_ENTRIES_PER_RUN_MAX)
      })
    })
  }
})

async function scalar(s: Store, query: string): Promise<number> {
  return Number((await s.pg.query<{ n: number }>(query)).rows[0].n)
}

describe("(2, I1) the database refuses overwrites; run deletion removes everything (PGlite)", () => {
  let s: Store
  let seeded: Seeded
  let ids: string[]
  before(async () => void (s = await pgliteStore()))
  after(() => s.close())
  beforeEach(async () => {
    await reset(s.pg)
    seeded = await seedRun(s.db)
    ids = (await appendDemo(s, seeded)).map((a) => a.entryId)
  })
  const immutable = (e: unknown) => e instanceof Error && /immutable_row/.test(`${e.message} ${String((e as Obj).cause ?? "")}`)

  it("an UPDATE of any entry column is refused with immutable_row", async () => {
    const before = await storedEntry(s, ids[0])
    await assert.rejects(s.pg.query(`UPDATE dossier_entries SET entry_sha256 = entry_sha256 WHERE id = $1`, [ids[0]]), immutable)
    await assert.rejects(s.pg.query(`UPDATE dossier_entries SET entry = jsonb_set(entry, '{verdict}', '"defer"') WHERE id = $1`, [ids[0]]), immutable)
    await assert.rejects(s.pg.query(`UPDATE dossier_entries SET recorded_at = now() - interval '1 day'`), immutable)
    assert.deepEqual(await storedEntry(s, ids[0]), before)
  })

  it("a direct DELETE of an entry is refused with immutable_row", async () => {
    await assert.rejects(s.pg.query(`DELETE FROM dossier_entries WHERE id = $1`, [ids[2]]), immutable)
    await assert.rejects(s.pg.query(`DELETE FROM dossier_entries`), immutable)
    assert.equal(await entryCount(s.pg), 3)
  })

  it("deleting the run (deleteRun, or DELETE FROM runs) removes its entries and leaves other runs' entries", async () => {
    const other = await seedRun(s.db)
    await lock(s.db, OWNER, other.runId, other.candidateId, decisionEntry(other, DECISION_POLICY_SHA256))
    assert.equal(await deleteRun(s.db, OWNER, seeded.runId), true)
    assert.equal(await scalar(s, `SELECT count(*)::int AS n FROM dossier_entries WHERE run_id = '${seeded.runId}'`), 0)
    assert.equal(await entryCount(s.pg), 1)
    await s.pg.query(`DELETE FROM runs`)
    assert.equal(await entryCount(s.pg), 0)
  })

  describe("(T9) dossier_entries_ck, one clause at a time (triggers off, so only the CHECK speaks)", () => {
    let n = 0
    const insert = (over: Obj) =>
      withUserTriggersOff(
        s.pg,
        "dossier_entries",
        `INSERT INTO dossier_entries (id, run_id, seq, kind, candidate_id, refers_to, entry, entry_sha256) VALUES ($1, $2, $3, $4, $5, $6, '{}'::jsonb, $7)`,
        [randomUUID(), seeded.runId, over.seq ?? 50 + n++, over.kind ?? "correction", over.candidate ?? seeded.controlId, "refersTo" in over ? over.refersTo : ids[0], over.hash ?? sha256(`hash ${n++}`)]
      )

    it("a valid row inserts (the baseline every case below breaks in one clause)", async () => {
      await insert({})
      await insert({ kind: "decision", refersTo: null })
      assert.equal(await entryCount(s.pg), 5)
    })
    const cases: [string, Obj][] = [
      ["seq 0", { seq: 0 }],
      ["seq -1", { seq: -1 }],
      ["a decision with refers_to", { kind: "decision" }],
      ["a correction without refers_to", { refersTo: null }],
      ["an outcome without refers_to", { kind: "outcome", refersTo: null }],
      ["an entry_sha256 that is not 64 hex", { hash: "hash-1" }],
      ["a kind outside the three", { kind: "prediction" }],
    ]
    for (const [what, over] of cases) {
      it(`refuses ${what}`, async () => {
        await assert.rejects(insert(over), violates("dossier_entries_ck"))
        assert.equal(await entryCount(s.pg), 3)
      })
    }

    it("refuses a refers_to that is not an entry of the run (the foreign key)", async () => {
      await assert.rejects(insert({ refersTo: randomUUID() }))
      assert.equal(await entryCount(s.pg), 3)
    })
  })
})

describe("stored entries changed by hand (getRunRegistry, PGlite)", () => {
  let s: Store
  let seeded: Seeded
  let ids: string[]
  before(async () => void (s = await pgliteStore()))
  after(() => s.close())
  beforeEach(async () => {
    await reset(s.pg)
    seeded = await seedRun(s.db)
    ids = (await appendDemo(s, seeded)).map((a) => a.entryId)
  })
  const read = () => getRunRegistry(s.db, OWNER, seeded.runId)

  it("(I1) an entry_sha256 that is not the entry's: dossier entry hash:", async () => {
    await editEntry(s.pg, ids[0], (e) => e, "0".repeat(64))
    await assert.rejects(read(), assertsWith("dossier entry hash:"))
  })

  it("(I1) an entry edited with its hash left: dossier entry hash:", async () => {
    const old = (await storedEntry(s, ids[0])).entry_sha256
    await editEntry(s.pg, ids[0], (e) => ({ ...e, verdict: "defer" }), old)
    await assert.rejects(read(), assertsWith("dossier entry hash:"))
  })

  it("an entry that fails its v1 schema, hash recomputed: dossier entry schema:", async () => {
    await editEntry(s.pg, ids[0], (e) => ({ ...e, verdict: "supported" }))
    await assert.rejects(read(), assertsWith("dossier entry schema:"))
  })

  it("an entry with an unknown key, hash recomputed: dossier entry schema:", async () => {
    await editEntry(s.pg, ids[2], (e) => ({ ...e, supersedes: ids[0] }))
    await assert.rejects(read(), assertsWith("dossier entry schema:"))
  })

  it("(I6) a stored registration with an efficacy result, hash recomputed: dossier entry schema:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, observation_kind: "trial_registration", addresses: "registration", result: "positive" }))
    await assert.rejects(read(), assertsWith("dossier entry schema:"))
  })

  it("(I6) a stored registration_only addressing efficacy, hash recomputed: dossier entry schema:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, observation_kind: "trial_registration", addresses: "efficacy", result: "registration_only" }))
    await assert.rejects(read(), assertsWith("dossier entry schema:"))
  })

  it("a stored entry whose kind column disagrees with its JSON is refused on read", async () => {
    await editEntry(s.pg, ids[2], (e) => ({ ...e, kind: "outcome" }))
    await assert.rejects(read(), (e) => e instanceof Error)
  })

  it("(9) an unknown stored schema_version, hash recomputed: unsupported_version, nothing dropped", async () => {
    await editEntry(s.pg, ids[2], (e) => ({ ...e, schema_version: 2 }))
    await assert.rejects(read(), isKind("unsupported_version"))
    assert.equal(await entryCount(s.pg), 3)
  })

  it("(I5) more than 100 entries stored past the cap: dossier cap:", async () => {
    for (let i = 4; i <= DOSSIER_ENTRIES_PER_RUN_MAX + 1; i++) {
      const entry = { ...correctionEntry(), text: `stored past the cap ${i}` }
      await withUserTriggersOff(
        s.pg,
        "dossier_entries",
        `INSERT INTO dossier_entries (id, run_id, seq, kind, candidate_id, refers_to, entry, entry_sha256) VALUES ($1, $2, $3, 'correction', $4, $5, $6::jsonb, $7)`,
        [randomUUID(), seeded.runId, i, seeded.candidateId, ids[0], JSON.stringify(entry), sha256(canonical(entry))]
      )
    }
    assert.equal(await entryCount(s.pg), DOSSIER_ENTRIES_PER_RUN_MAX + 1)
    await assert.rejects(read(), assertsWith("dossier cap:"))
  })

  it("a recorded_at with microseconds round-trips as text", async () => {
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET recorded_at = '2026-01-01 08:09:10.123456+00' WHERE id = $1`, [ids[0]])
    assert.equal((await read())![0].recordedAt, "2026-01-01T08:09:10.123456Z")
  })
})

describe("getRunClaims (lib/evidence-records.ts, 009)", () => {
  for (const [driver, open] of STORES) {
    it(`every claim of the run in one statement, ordered by candidate, then save order (${driver})`, async () => {
      const s = await open()
      try {
        const seeded = await seedRun(s.db)
        await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim on the known control"))
        await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.excludedId, "a claim on the excluded drug"))
        if (s.counter) s.counter.calls = 0
        const claims = await getRunClaims(s.db, OWNER, seeded.runId)
        if (s.counter) assert.equal(s.counter.calls, 1)
        const rows = (await s.pg.query<Obj>(`SELECT id FROM claim_records ORDER BY candidate_id, created_at, id`)).rows.map((r) => r.id)
        assert.deepEqual(claims!.map((c) => c.claimId), rows)
        const linked = claims!.find((c) => c.claimId === seeded.linked.claimId)!
        assert.deepEqual(linked.evidence.map((e) => e.evidenceId), seeded.linked.evidenceIds)
        assert.equal(await getRunClaims(s.db, OTHER, seeded.runId), null)
        assert.equal(await getRunClaims(s.db, OWNER, "not-a-uuid"), null)
        const empty = await createRun(s.db, OWNER, "lupus")
        assert.deepEqual(await getRunClaims(s.db, OWNER, empty), [])
      } finally {
        await s.close()
      }
    })
  }

  it("re-checks each claim as getCandidateClaims does: a passage changed by hand is an AssertionError", async () => {
    const s = await pgliteStore()
    try {
      const seeded = await seedRun(s.db)
      const row = (await s.pg.query<Obj>(`SELECT id, record FROM evidence_records WHERE claim_id = $1 AND ordinal = 0`, [seeded.linked.claimId])).rows[0]
      const record = { ...row.record, passage: row.record.passage.replace("(RA).", "(RA)!") }
      await s.pg.query(`UPDATE evidence_records SET record = $1::jsonb, record_sha256 = $2 WHERE id = $3`, [JSON.stringify(record), sha256(canonical(record)), row.id])
      await assert.rejects(getRunClaims(s.db, OWNER, seeded.runId), (e) => e instanceof Error && e.name === "AssertionError")
    } finally {
      await s.close()
    }
  })
})

