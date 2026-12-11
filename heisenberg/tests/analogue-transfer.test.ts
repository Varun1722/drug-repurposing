// 010c3, the analogue transfer record (lib/analogue-transfer.ts, migration 0017_analogue_transfers): the save rules
// (failure case 7: no_donor_drug, no_donor_observation, the schema with no field for another drug; Amendment 6's
// donor_drug_not_scored), the Gate B guard on the donor (Amendment 5), the 007c choice (not_borrowable), contexts
// copied verbatim from the confirmed passage, support and counter edges computed from the donor's newest review,
// replay, the per-run cap, ids on write (failure case 9) and every read re-check (a stored row edited alone, its hash
// recomputed). The three recorded profiles: 932d… transfers with a crafted donor review, 9c24… is the rejected first
// pick, 49cd… has no donor drug. Written from the slice contract and the 010c3 brief by an independent author who never
// read the implementation; the exported surface came from its implementer.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { NOT_SCORED_WHAT_WOULD_CHANGE, RECORDED_COMPARISONS, TRANSFERS_PER_RUN_MAX, TransferError, TransferV1Schema, getTransfers, saveTransfer } from "../lib/analogue-transfer"
import { getDossierRun, refreshReview, startDossierRun } from "../lib/dossier-records"
import { OTHER, blockNetwork, canonical, neonStore, pgliteStore, sha256, withUserTriggersOff, type NetworkBlock, type Store } from "./_dossier"
import { OPTIONS } from "./_dossier-010c"
import {
  COUNTER,
  designOf,
  DONOR_0009934,
  NO,
  NOT_SCORED,
  OWNER,
  P49CD,
  P932,
  P9C24,
  PFIC10,
  SUPPORT,
  UDCA,
  UDCA_NAME,
  cardAt,
  choiceOf,
  comparison,
  comparisonSha,
  donorEvidence,
  donorRun,
  donorTrace,
  investigateInput,
  passageText,
  rejectedInput,
  udcaRun,
  type Obj,
} from "./_transfer-010c"

const isTransferError = (kind: string, message?: RegExp) => (e: unknown) => {
  assert.ok(e instanceof TransferError, `TransferError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, `kind ${kind}, got ${e.kind}: ${e.message}`)
  if (message) assert.match(e.message, message)
  return true
}
const asserts = (message?: RegExp) => (e: unknown) => {
  assert.ok(e instanceof AssertionError && !(e instanceof TransferError), `AssertionError, got ${String(e)}`)
  if (message) assert.match((e as Error).message, message)
  return true
}
const violates = (name: string) => (e: unknown) => {
  const chain: Obj[] = []
  for (let cur: unknown = e; cur && typeof cur === "object" && chain.length < 6; cur = (cur as Obj).cause) chain.push(cur as Obj)
  const text = chain.map((c) => `${c.message ?? ""} ${c.constraint ?? ""} ${c.code ?? ""}`).join(" | ")
  assert.ok(text.includes(name), `refused by ${name}, got ${text}`)
  return true
}

let store: Store
let network: NetworkBlock
before(async () => {
  network = blockNetwork()
  store = await pgliteStore()
})
after(async () => {
  network.restore()
  await store.close()
})

const transfers = async (runId?: string) =>
  Number((await store.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM analogue_transfers ${runId ? "WHERE run_id = $1" : ""}`, runId ? [runId] : [])).rows[0].n)

/** The 932d… donor run: UDCA's known_controls row, its evidence (`o`), the dossier run started and one review saved. */
async function udcaReviewed(o: { support?: boolean; counter?: boolean } = {}) {
  const { runId, candidateId } = await udcaRun(store.db)
  const ev = await donorEvidence(store.db, runId, candidateId!, o)
  assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
  const r = await refreshReview(store.db, OWNER, runId, candidateId!)
  assert.ok(r)
  const read = (await getDossierRun(store.db, OWNER, runId))!
  const review = read.reviews.find((x: Obj) => x.reviewId === r.reviewId)!.review
  const design = {
    support: o.support === false ? [] : await designOf(store.db, runId, candidateId!, ev.traceIds.support, SUPPORT.pmid),
    counter: o.counter === false ? [] : await designOf(store.db, runId, candidateId!, ev.traceIds.contrary, COUNTER.pmid),
  }
  return { runId, candidateId: candidateId!, ...ev, review: r, strongest: review.strongest as Obj, design }
}

const save932 = (runId: string, candidateId: string | null, transfer: Obj, over: Obj = {}) =>
  saveTransfer(store.db, OWNER, runId, { candidateId, comparison: comparison(P932), choice: choiceOf(1, [UDCA]), transfer, ...over } as never)

describe("the transfer path (932d…, card 1, Ursodeoxycholic acid from PFIC 10)", () => {
  it("transfer_for_investigation: built from the recorded comparison and the donor's newest review; the stored row reads back", async () => {
    const w = await udcaReviewed()
    const supportEdge = w.review.edgeIds[w.strongest.support]
    const counterEdge = w.review.edgeIds[w.strongest.contradiction]
    assert.ok(supportEdge && counterEdge, "setup: the review has a strongest support and contradiction")
    const out = await save932(w.runId, w.candidateId, investigateInput(w.design, supportEdge))
    assert.ok(out)
    const t = out.transfer as Obj
    const c = comparison(P932)
    const card = cardAt(c, 1)
    assert.equal(t.schema_version, 1)
    assert.deepEqual(t.profile, { profile_id: P932, comparison_sha256: comparisonSha(c), mode: "family_withheld", protocol: c.profile.protocol })
    assert.deepEqual(t.card, card, "the card verbatim")
    assert.deepEqual([t.choice.kind, t.choice.rank, t.choice.borrow], ["use_as_analogue", 1, [UDCA]])
    assert.equal(t.choice.decision.kind, "use_as_analogue")
    assert.equal(t.choice.decision.borrowed.length, 1, "exactly one borrowed drug")
    assert.deepEqual(t.choice.decision.donor.mondo_id, PFIC10.mondo_id)
    assert.deepEqual(t.drug, { drug_ec_id: UDCA, drug_name: UDCA_NAME, candidate_id: w.candidateId })
    assert.equal(t.support.edge_id, supportEdge, "support is the newest review's strongest support edge")
    assert.equal(t.counter.edge_id, counterEdge, "counter is the newest review's strongest contradiction edge")
    assert.deepEqual(t.prediction, { resemblance: card.resemblance, label: "computed, not an observation" })
    assert.deepEqual([t.decision.state, t.decision.rejection], ["transfer_for_investigation", null])
    assert.ok(TransferV1Schema.safeParse(t).success)

    const read = (await getTransfers(store.db, OWNER, w.runId))!
    assert.equal(read.length, 1)
    assert.deepEqual([read[0].transferId, read[0].runId, read[0].candidateId], [out.transferId, w.runId, w.candidateId])
    assert.deepEqual(read[0].transfer, t)
    assert.equal(read[0].transferSha256, sha256(canonical(t)))
  })

  it("the contexts are verbatim substrings of each edge's confirmed passage (setup check of the fixture choice)", () => {
    assert.ok(passageText(SUPPORT.pmid, SUPPORT.index).includes(SUPPORT.population))
    assert.ok(passageText(SUPPORT.pmid, SUPPORT.index).includes(SUPPORT.endpoint))
    assert.ok(passageText(COUNTER.pmid, COUNTER.index).includes(COUNTER.population))
    assert.ok(passageText(COUNTER.pmid, COUNTER.index).includes(COUNTER.endpoint))
  })

  it("support and counter edges come from the newest review, never an earlier one", async () => {
    const w = await udcaReviewed()
    await donorTrace(store.db, w.runId, w.candidateId, "support", { entail: { [SUPPORT.pmid]: [SUPPORT.index], "31885755": [1] } })
    const second = (await refreshReview(store.db, OWNER, w.runId, w.candidateId))!
    assert.equal(second.seq, 2)
    const read = (await getDossierRun(store.db, OWNER, w.runId))!
    const newest = read.reviews.find((x: Obj) => x.reviewId === second.reviewId)!.review as Obj
    const out = (await save932(w.runId, w.candidateId, investigateInput(w.design)))!
    const t = out.transfer as Obj
    assert.equal(t.support.edge_id, second.edgeIds[newest.strongest.support])
    assert.equal(t.counter.edge_id, second.edgeIds[newest.strongest.contradiction])
    assert.ok(!w.review.edgeIds.includes(t.support.edge_id), "not the first review's edge")
  })

  it("a paraphrased population, an endpoint not in the passage, or another design is refused invalid, nothing written", async () => {
    const w = await udcaReviewed()
    const edits: [string, (t: Obj) => void][] = [
      ["population paraphrased", (t) => void (t.support.context.population = "rituximab and leflunomide groups")],
      ["population case changed", (t) => void (t.support.context.population = SUPPORT.population.toUpperCase())],
      ["endpoint from another passage", (t) => void (t.support.context.endpoint.value = COUNTER.endpoint)],
      ["counter population from the support passage", (t) => void (t.counter.context.population = SUPPORT.population)],
      ["design not the stored publication types", (t) => void (t.support.context.design = ["Randomized Controlled Trial"])],
    ]
    for (const [what, edit] of edits) {
      const input = investigateInput(w.design)
      edit(input)
      await assert.rejects(save932(w.runId, w.candidateId, input), isTransferError("invalid"), what)
    }
    assert.equal(await transfers(w.runId), 0)
  })

  it("transfer_for_investigation needs a non-empty missing link and a candidate; refused invalid, nothing written", async () => {
    const w = await udcaReviewed()
    const blank = investigateInput(w.design)
    blank.missing_link.text = ""
    await assert.rejects(save932(w.runId, w.candidateId, blank), isTransferError("invalid"))
    // the run holds the borrowed drug's row: a candidateId of null is refused
    await assert.rejects(save932(w.runId, null, investigateInput(w.design)), isTransferError("invalid"))
    assert.equal(await transfers(w.runId), 0)
  })

  it("donor_endpoint.basis must be an edge of the donor's review: another run's edge is refused, nothing written", async () => {
    const w = await udcaReviewed()
    const other = await udcaReviewed()
    await assert.rejects(save932(w.runId, w.candidateId, investigateInput(w.design, other.review.edgeIds[0])), TransferError)
    await assert.rejects(save932(w.runId, w.candidateId, investigateInput(w.design, "00000000-0000-4000-8000-000000000001")), TransferError)
    assert.equal(await transfers(w.runId), 0)
  })

  it("a candidate of another run is dangling; another user's run or a non-uuid run id gives null; nothing written", async () => {
    const w = await udcaReviewed()
    const other = await udcaRun(store.db)
    await assert.rejects(save932(w.runId, other.candidateId, investigateInput(w.design)), isTransferError("dangling"))
    const foreign = await udcaRun(store.db, OTHER)
    assert.equal(await save932(foreign.runId, foreign.candidateId, rejectedInput("no_donor_observation")), null)
    assert.equal(await save932("not-a-uuid", null, rejectedInput("no_donor_observation")), null)
    assert.equal(await getTransfers(store.db, OWNER, foreign.runId), null)
    assert.equal(await transfers(w.runId), 0)
    assert.equal(await transfers(foreign.runId), 0)
  })
})

describe("no donor observation (failure case 7)", () => {
  it("a review with no confirmed supporting study: transfer_for_investigation refused; rejected no_donor_observation saved with no support edge", async () => {
    const w = await udcaReviewed({ support: false, counter: false })
    assert.equal(w.strongest.support, null, "setup: no confirmed support")
    const asInvestigate = investigateInput(w.design)
    asInvestigate.support.context = null
    asInvestigate.counter.context = null
    await assert.rejects(save932(w.runId, w.candidateId, asInvestigate), isTransferError("invalid"))
    assert.equal(await transfers(w.runId), 0)
    const withContext = rejectedInput("no_donor_observation")
    withContext.support.context = { population: SUPPORT.population, design: ["Randomized Controlled Trial"], endpoint: { state: "pinned", value: SUPPORT.endpoint } }
    await assert.rejects(save932(w.runId, w.candidateId, withContext), isTransferError("invalid"), "a context with no edge to copy it from")
    assert.equal(await transfers(w.runId), 0)
    const out = (await save932(w.runId, w.candidateId, rejectedInput("no_donor_observation")))!
    assert.deepEqual([out.transfer.decision.state, out.transfer.decision.rejection], ["rejected", "no_donor_observation"])
    assert.deepEqual([out.transfer.support.edge_id, out.transfer.support.context], [null, null])
    assert.deepEqual(out.transfer.drug, { drug_ec_id: UDCA, drug_name: UDCA_NAME, candidate_id: w.candidateId })
  })

  it("the human may name another rejection reason (counter_observation_applies) when there is no support", async () => {
    const w = await udcaReviewed({ support: false })
    const input = rejectedInput("counter_observation_applies")
    input.counter.context = { population: COUNTER.population, design: w.design.counter, endpoint: { state: "pinned", value: COUNTER.endpoint } }
    const out = (await save932(w.runId, w.candidateId, input))!
    assert.equal(out.transfer.decision.rejection, "counter_observation_applies")
    assert.equal(out.transfer.support.edge_id, null)
  })

  it("no review at all: support and counter edges null; transfer_for_investigation refused", async () => {
    const { runId, candidateId } = await udcaRun(store.db)
    const out = (await save932(runId, candidateId, rejectedInput("no_donor_observation")))!
    assert.deepEqual([out.transfer.support.edge_id, out.transfer.counter.edge_id], [null, null])
    const inv = investigateInput({ support: ["Randomized Controlled Trial"], counter: ["Randomized Controlled Trial"] })
    inv.support.context = null
    inv.counter.context = null
    await assert.rejects(save932(runId, candidateId, inv), isTransferError("invalid"))
  })

  it("rejected with no rejection, or transfer_for_investigation with one, is refused invalid", async () => {
    const w = await udcaReviewed()
    const a = investigateInput(w.design)
    a.decision.state = "rejected"
    a.decision.rejection = null
    await assert.rejects(save932(w.runId, w.candidateId, a), isTransferError("invalid"))
    const b = investigateInput(w.design)
    b.decision.rejection = "no_donor_observation"
    await assert.rejects(save932(w.runId, w.candidateId, b), isTransferError("invalid"))
    assert.equal(await transfers(w.runId), 0)
  })
})

describe("the rejected first pick (9c24…, card 4, Nitric oxide): donor_drug_not_scored", () => {
  it("a disease_dossier run for MONDO:0009934 with no candidate holds the rejected transfer, candidate_id null", async () => {
    assert.deepEqual(DONOR_0009934.result.known_controls, [], "setup: the donor result has no known_controls row")
    assert.equal(NOT_SCORED_WHAT_WOULD_CHANGE, NOT_SCORED)
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    const out = (await saveTransfer(store.db, OWNER, runId, {
      candidateId: null,
      comparison: comparison(P9C24),
      choice: choiceOf(4, [NO]),
      transfer: rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED }),
    } as never))!
    const t = out.transfer as Obj
    assert.deepEqual(t.card, cardAt(comparison(P9C24), 4))
    assert.deepEqual(t.drug, { drug_ec_id: NO, drug_name: "Nitric oxide", candidate_id: null })
    assert.deepEqual([t.decision.state, t.decision.rejection, t.decision.what_would_change], ["rejected", "donor_drug_not_scored", NOT_SCORED])
    assert.deepEqual([t.support.edge_id, t.counter.edge_id], [null, null])
    const read = (await getTransfers(store.db, OWNER, runId))!
    assert.deepEqual([read.length, read[0].candidateId], [1, null])
  })

  it("another what_would_change, another rejection, or transfer_for_investigation is refused invalid, nothing written", async () => {
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    const save = (transfer: Obj) => saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: comparison(P9C24), choice: choiceOf(4, [NO]), transfer } as never)
    await assert.rejects(save(rejectedInput("donor_drug_not_scored", { whatWouldChange: "crafted: something else" })), isTransferError("invalid"))
    await assert.rejects(save(rejectedInput("no_donor_observation", { whatWouldChange: NOT_SCORED })), isTransferError("invalid"))
    const inv = investigateInput({ support: [], counter: [] })
    inv.support.context = null
    inv.counter.context = null
    await assert.rejects(save(inv), isTransferError("invalid"))
    assert.equal(await transfers(runId), 0)
  })
})

describe("no donor drug (49cd…, every card no_known_drug)", () => {
  it("rejected no_donor_drug, drug null, the choice borrows nothing and holds no decision", async () => {
    const c = comparison(P49CD)
    assert.ok((c.cards as Obj[]).every((x) => x.donor_drugs.status === "no_known_drug"), "setup")
    const { runId } = await donorRun(store.db, cardAt(c, 1).mapping.mondo[0].mondo_id)
    const out = (await saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: c, choice: choiceOf(1, []), transfer: rejectedInput("no_donor_drug") } as never))!
    const t = out.transfer as Obj
    assert.equal(t.drug, null, "no drug, and no replacement")
    assert.deepEqual(t.choice, { kind: "use_as_analogue", rank: 1, borrow: [], decision: null })
    assert.deepEqual([t.decision.state, t.decision.rejection], ["rejected", "no_donor_drug"])
    assert.deepEqual(t.card, cardAt(c, 1))
  })

  it("any other state or rejection on a no_known_drug card is refused invalid; borrowing a drug is not_borrowable", async () => {
    const c = comparison(P49CD)
    const { runId } = await donorRun(store.db, cardAt(c, 1).mapping.mondo[0].mondo_id)
    const save = (transfer: Obj, borrow: string[] = []) => saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: c, choice: choiceOf(1, borrow), transfer } as never)
    await assert.rejects(save(rejectedInput("no_donor_observation")), isTransferError("invalid"))
    await assert.rejects(save(rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED })), isTransferError("invalid"))
    await assert.rejects(save(rejectedInput("no_donor_drug"), [UDCA]), isTransferError("not_borrowable"))
    assert.equal(await transfers(runId), 0)
  })
})

describe("the schema: strict, with no field for another drug", () => {
  const extras: [string, (t: Obj) => void][] = [
    ["a top-level replacement drug", (t) => void (t.replacement_drug = { drug_ec_id: "EC:00835", drug_name: "Interferon alfa" })],
    ["an alternative inside the decision", (t) => void (t.decision.alternative_drug_ec_id = "EC:00835")],
    ["a drug inside the missing link", (t) => void (t.missing_link.drug_ec_id = "EC:00835")],
    ["a suggestion inside a context's reason block", (t) => void (t.support.suggested_drug = "EC:00835")],
    ["a drug field in the input (built by saveTransfer, never given)", (t) => void (t.drug = { drug_ec_id: "EC:00835", drug_name: "Interferon alfa", candidate_id: null })],
  ]
  for (const [what, edit] of extras) {
    it(`${what} is refused invalid, nothing written`, async () => {
      const { runId } = await donorRun(store.db, "MONDO:0007305")
      const input = rejectedInput("no_donor_drug")
      edit(input)
      await assert.rejects(
        saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: comparison(P49CD), choice: choiceOf(1, []), transfer: input } as never),
        isTransferError("invalid")
      )
      assert.equal(await transfers(runId), 0)
    })
  }

  it("the stored record has exactly the contract's fields; the schema refuses another drug anywhere", async () => {
    const { runId } = await donorRun(store.db, "MONDO:0007305")
    const t = (await saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: comparison(P49CD), choice: choiceOf(1, []), transfer: rejectedInput("no_donor_drug") } as never))!.transfer as Obj
    assert.deepEqual(Object.keys(t).sort(), ["card", "choice", "counter", "decided_by", "decision", "donor_endpoint", "drug", "missing_link", "prediction", "profile", "schema_version", "support"])
    assert.deepEqual(Object.keys(t.decision).sort(), ["reason", "rejection", "state", "what_would_change"])
    for (const edit of [(x: Obj) => void (x.replacement = { drug_ec_id: "EC:00835" }), (x: Obj) => void (x.decision.replacement_drug_ec_id = "EC:00835"), (x: Obj) => void (x.prediction.drug_ec_id = "EC:00835")]) {
      const x = structuredClone(t)
      edit(x)
      assert.equal(TransferV1Schema.safeParse(x).success, false)
    }
  })
})

describe("the 007c choice and the comparison", () => {
  it("a rank not in the comparison, a drug not on the card, or a no_known_drug card borrowed from: not_borrowable, nothing written", async () => {
    const { runId, candidateId } = await udcaRun(store.db)
    const input = rejectedInput("no_donor_observation")
    for (const choice of [choiceOf(11, [UDCA]), choiceOf(1, ["EC:00835"]), choiceOf(2, [UDCA])]) {
      await assert.rejects(save932(runId, candidateId, input, { choice }), isTransferError("not_borrowable"), JSON.stringify(choice))
    }
    // 010c3 borrows exactly one drug: two (or a duplicate) are refused, whichever check names it
    await assert.rejects(save932(runId, candidateId, input, { choice: choiceOf(1, [UDCA, UDCA]) }), TransferError)
    assert.equal(await transfers(runId), 0)
  })

  it("a comparison that is not a recorded family_withheld file (edited, or universe_full) is refused invalid", async () => {
    const { runId, candidateId } = await udcaRun(store.db)
    const edited = comparison(P932)
    edited.cards[0].resemblance.score += 1
    await assert.rejects(save932(runId, candidateId, rejectedInput("no_donor_observation"), { comparison: edited }), isTransferError("invalid"))
    await assert.rejects(save932(runId, candidateId, rejectedInput("no_donor_observation"), { comparison: comparison(P932, "universe_full") }), isTransferError("invalid"))
    assert.equal(await transfers(runId), 0)
  })

  it("the candidate's disease is not the card's donor: refused invalid", async () => {
    // the PFIC 10 run with its UDCA row, offered the 9c24 card 4 (donor MONDO:0009934)
    const { runId, candidateId } = await udcaRun(store.db)
    await assert.rejects(
      saveTransfer(store.db, OWNER, runId, { candidateId, comparison: comparison(P9C24), choice: choiceOf(4, [NO]), transfer: rejectedInput("no_donor_observation") } as never),
      TransferError
    )
    assert.equal(await transfers(runId), 0)
  })
})

describe("the Gate B guard on the donor (Amendment 5): held_out_disease", () => {
  // MONDO:0000467 is a member of held-out MONDO:0000468's family node primekg:467_468_1261_466_20744, not a case id.
  const BLOCKED_MEMBER = "MONDO:0000467"
  const BLOCKED_NODE = "467_468_1261_466_20744"
  /** crafted: 9c24's comparison with card 4's donor moved onto the blocked family (registered as a recorded file). */
  function crafted(edit: (card: Obj) => void): Obj {
    const c = comparison(P9C24)
    edit((c.cards as Obj[]).find((x) => x.rank === 4)!)
    return c
  }
  const cases: [string, (card: Obj) => void][] = [
    [
      "a donor MONDO id that is a member of a blocked family",
      (card) => {
        card.mapping.mondo = [{ mondo_id: BLOCKED_MEMBER, name: "crafted" }]
        card.donor_drugs.group = { basis: "mondo_id", group_id: BLOCKED_MEMBER, member_mondo_ids: [BLOCKED_MEMBER] }
        card.donor_drugs.drugs[0].known_for_mondo_ids = [BLOCKED_MEMBER]
      },
    ],
    [
      "a donor whose PrimeKG group is the blocked family node (its own id unblocked)",
      (card) => void (card.donor_drugs.group = { ...card.donor_drugs.group, basis: "primekg_node", group_id: BLOCKED_NODE }),
    ],
  ]
  for (const [what, edit] of cases) {
    it(`${what}: refused, nothing written, no fetch`, async () => {
      const c = crafted(edit)
      const sha = comparisonSha(c)
      RECORDED_COMPARISONS.set(sha, c as never)
      try {
        const { runId } = await donorRun(store.db, "MONDO:0009934")
        const calls = network.calls()
        await assert.rejects(
          saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: c, choice: choiceOf(4, [NO]), transfer: rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED }) } as never),
          isTransferError("held_out_disease")
        )
        assert.equal(await transfers(runId), 0)
        assert.equal(network.calls(), calls)
      } finally {
        RECORDED_COMPARISONS.delete(sha)
      }
    })
  }

  it("setup: the same crafted path with an unblocked donor saves (so the guard is what refuses above)", async () => {
    const c = crafted((card) => void (card.resemblance = { ...card.resemblance }))
    const sha = comparisonSha(c)
    assert.ok(RECORDED_COMPARISONS.has(sha), "an unedited copy is the recorded file")
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    assert.ok(await saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: c, choice: choiceOf(4, [NO]), transfer: rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED }) } as never))
  })
})

describe("replay and caps", () => {
  const save9c24 = (runId: string, reason = "crafted: donor_drug_not_scored") => {
    const t = rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED })
    t.decision.reason = reason
    return saveTransfer(store.db, OWNER, runId, { candidateId: null, comparison: comparison(P9C24), choice: choiceOf(4, [NO]), transfer: t } as never)
  }

  it("the same transfer saved twice returns the same row; nothing more written", async () => {
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    const a = (await save9c24(runId))!
    const b = (await save9c24(runId))!
    assert.equal(a.transferId, b.transferId)
    assert.equal(await transfers(runId), 1)
  })

  it(`at most ${2} transfers per run: the third is refused conflict, nothing written`, async () => {
    assert.equal(TRANSFERS_PER_RUN_MAX, 2)
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    assert.ok(await save9c24(runId, "crafted: first"))
    assert.ok(await save9c24(runId, "crafted: second"))
    await assert.rejects(save9c24(runId, "crafted: third"), isTransferError("conflict", /transfers_per_run/))
    assert.equal(await transfers(runId), 2)
  })

  it("the database refuses a third row inserted directly (the AFTER INSERT trigger, not only the TypeScript check)", async () => {
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    assert.ok(await save9c24(runId, "crafted: first"))
    assert.ok(await save9c24(runId, "crafted: second"))
    const row = (await store.pg.query<Obj>(`SELECT transfer FROM analogue_transfers WHERE run_id = $1 LIMIT 1`, [runId])).rows[0]
    const t = structuredClone(row.transfer)
    t.decision.reason = "crafted: third, by hand"
    await assert.rejects(
      store.pg.query(`INSERT INTO analogue_transfers (run_id, candidate_id, transfer, transfer_sha256) VALUES ($1, NULL, $2::jsonb, $3)`, [runId, JSON.stringify(t), sha256(canonical(t))]),
      violates("analogue_transfers")
    )
    assert.equal(await transfers(runId), 2)
  })

  it("an UPDATE or DELETE of a transfer is refused; deleting the run removes it", async () => {
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    const { transferId } = (await save9c24(runId))!
    await assert.rejects(store.pg.query(`UPDATE analogue_transfers SET transfer_sha256 = transfer_sha256 WHERE id = $1`, [transferId]), violates("immutable_row"))
    await assert.rejects(store.pg.query(`DELETE FROM analogue_transfers WHERE id = $1`, [transferId]), violates("immutable_row"))
    await store.pg.query(`DELETE FROM runs WHERE id = $1`, [runId])
    assert.equal(await transfers(runId), 0)
  })
})

describe("one statement per read (neon-http)", () => {
  it("getTransfers is one statement (the brief); the save is bounded", async () => {
    const neon = await neonStore()
    try {
      const runId = (await donorRun(neon.db, "MONDO:0009934")).runId
      const t = rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED })
      let calls = neon.counter!.calls
      assert.ok(await saveTransfer(neon.db, OWNER, runId, { candidateId: null, comparison: comparison(P9C24), choice: choiceOf(4, [NO]), transfer: t } as never))
      assert.ok(neon.counter!.calls - calls <= 2, "a read of the facts and one insert")
      calls = neon.counter!.calls
      assert.ok(await getTransfers(neon.db, OWNER, runId))
      assert.equal(neon.counter!.calls - calls, 1, "one statement reads (brief: getTransfers one statement)")
    } finally {
      await neon.close()
    }
  })
})

describe("composite foreign keys: a transfer's candidate belongs to its run", () => {
  it("a transfer row naming another run's candidate is refused by the (candidate_id, run_id) foreign key", async () => {
    const a = await udcaRun(store.db)
    const b = await udcaRun(store.db)
    const t = (await save932(a.runId, a.candidateId, rejectedInput("no_donor_observation")))!.transfer
    const moved = structuredClone(t)
    moved.decision.reason = "crafted: moved"
    await assert.rejects(
      store.pg.query(`INSERT INTO analogue_transfers (run_id, candidate_id, transfer, transfer_sha256) VALUES ($1, $2, $3::jsonb, $4)`, [a.runId, b.candidateId, JSON.stringify(moved), sha256(canonical(moved))]),
      violates("foreign key")
    )
  })
})

describe("read re-checks: the stored transfer edited alone (its hash recomputed) trips its assert", () => {
  async function editTransfer(id: string, edit: (t: Obj) => void, hash?: string) {
    const row = (await store.pg.query<Obj>(`SELECT transfer FROM analogue_transfers WHERE id = $1`, [id])).rows[0]
    const t = structuredClone(row.transfer)
    edit(t)
    await withUserTriggersOff(store.pg, "analogue_transfers", `UPDATE analogue_transfers SET transfer = $1::jsonb, transfer_sha256 = $2 WHERE id = $3`, [JSON.stringify(t), hash ?? sha256(canonical(t)), id])
  }
  async function saved() {
    const w = await udcaReviewed()
    const out = (await save932(w.runId, w.candidateId, investigateInput(w.design, w.review.edgeIds[w.strongest.support])))!
    return { ...w, transferId: out.transferId, transfer: out.transfer as Obj }
  }

  it("the unedited row reads", async () => {
    const s = await saved()
    assert.equal((await getTransfers(store.db, OWNER, s.runId))!.length, 1)
  })

  it("a hash that is not its JSON's", async () => {
    const s = await saved()
    await editTransfer(s.transferId, () => {}, "0".repeat(64))
    await assert.rejects(getTransfers(store.db, OWNER, s.runId), asserts())
  })

  const edits: [string, (t: Obj, s: Obj) => void][] = [
    ["a field the schema does not hold", (t) => void (t.replacement_drug = "EC:00835")],
    [
      "the card's resemblance, the prediction kept equal to it (no longer the recorded card at its rank)",
      (t) => {
        t.card.resemblance.score += 1
        t.prediction.resemblance.score += 1
      },
    ],
    ["the card's shared annotation (a field no other rule reads)", (t) => void (t.card.shared.annotation.frequency = "1/5")],
    ["a comparison_sha256 of no recorded file", (t) => void (t.profile.comparison_sha256 = "a".repeat(64))],
    ["a donor endpoint basis of no edge", (t) => void (t.donor_endpoint.basis = "00000000-0000-4000-8000-000000000001")],
    ["a support edge id of another run's edge", (t, s) => void (t.support.edge_id = s.otherEdge)],
    ["a population no longer a substring of the passage", (t) => void (t.support.context.population = `${SUPPORT.population} (edited)`)],
    ["an endpoint no longer a substring of the passage", (t) => void (t.counter.context.endpoint.value = `${COUNTER.endpoint} (edited)`)],
    ["a design that is not the record's publication types", (t) => void (t.support.context.design = ["Journal Article"])],
    ["the donor endpoint's basis an edge of another run", (t, s) => void (t.donor_endpoint.basis = s.otherEdge)],
  ]
  for (const [what, edit] of edits) {
    it(what, async () => {
      const s = await saved()
      const other = await udcaReviewed()
      await editTransfer(s.transferId, (t) => edit(t, { otherEdge: other.review.edgeIds[other.strongest.support] }))
      await assert.rejects(getTransfers(store.db, OWNER, s.runId), asserts())
    })
  }

  it("the row's candidate_id column moved off the transfer's drug.candidate_id (a transfer naming no edge, so only that check sees it)", async () => {
    const { runId, candidateId } = await udcaRun(store.db)
    const { transferId } = (await save932(runId, candidateId, rejectedInput("no_donor_observation")))!
    await withUserTriggersOff(store.pg, "analogue_transfers", `UPDATE analogue_transfers SET candidate_id = NULL WHERE id = $1`, [transferId])
    await assert.rejects(getTransfers(store.db, OWNER, runId), asserts())
  })
})

describe("the transfer is built from data, not chosen (sanity on the recorded selection)", () => {
  it("932d card 1 is the recorded pick: PFIC 10, MONDO:0030810, group basis mondo_id, UDCA", () => {
    const card = cardAt(comparison(P932), 1)
    assert.deepEqual(
      [card.disease.omim_id, card.donor_drugs.status, card.donor_drugs.group.basis, card.donor_drugs.group.group_id, card.donor_drugs.drugs.map((d: Obj) => d.drug_ec_id)],
      [PFIC10.omim_id, "known", "mondo_id", PFIC10.mondo_id, [UDCA]]
    )
  })
})
