// 010c2, the pure dossier functions (lib/dossier-run.ts): the Gate A selection, the claim texts and PubMed queries,
// the edges a review draws, the verdict rules, the contradiction order and independence by study key. Written from
// the slice contract (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, "010c") and
// the 010c2 brief by an independent author who never read the implementation. Inputs are real records: the recorded
// RA raw candidate table, trial searches built by 010a's buildTrialSearch from crafted captures of recorded study
// records, and literature traces built by 010b's traceLiterature and buildLiteratureTrace over the recorded PubMed
// fixture (crafted edits labelled). Expected values are computed here from those inputs, never from the code under test.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

import {
  CONTRADICTION_ORDER_V1,
  DOSSIER_CANDIDATES_MAX,
  DOSSIER_DEADLINE_MS_MAX,
  DOSSIER_EDGES_PER_CANDIDATE_MAX,
  DOSSIER_EDGES_PER_RUN_MAX,
  DOSSIER_EDGE_ROWS_PER_RUN_MAX,
  DOSSIER_HOPS_MAX,
  JUDGE_RECORDS_PER_TRACE_MAX,
  REVIEWS_PER_CANDIDATE_MAX,
  STEP_MS_MAX,
  DOSSIER_VERDICT_RULES_V1,
  DossierRunError,
  NEXT_CHECK_V1,
  buildReview,
  checkDossierOptions,
  claimTexts,
  discoveryQueries,
  dossierOptions,
  independentSupport,
  proposeVerdict,
  pubmedQueries,
  selectCandidates,
} from "../lib/dossier-run"
import { LIT_LINKS_PER_RECORD_MAX } from "../lib/pubmed"
import { canonical, pgliteStore, sha256, type Store } from "./_dossier"
import {
  OPTIONS,
  RA_DISEASE,
  RA_RAW,
  TERI,
  THAL,
  pinnedClaims,
  raRow,
  rankOf,
  savedCandidates,
  seedEvidence,
  storedInputs,
  trialCapture,
  type Obj,
  type Spec,
  C_ALLOWLISTED,
  type TraceSpec as TraceSpecLike,
} from "./_dossier-010c"
import { addCites, addDatabank, setEntrez } from "./_literature-010b"
import { OVERLAP_FIXTURE } from "./_stage1-results"
import { walk } from "./_trials"

const isRunError = (kind: string) => (e: unknown) => {
  assert.ok(e instanceof DossierRunError, `DossierRunError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, `kind ${kind}, got ${e.kind}: ${e.message}`)
  return true
}

/** The contract's order, written here: matrix.rank_among_candidates ascending, then drug_ec_id. */
const contractOrder = (rows: Obj[]) =>
  [...rows].sort((a, b) => a.matrix.rank_among_candidates - b.matrix.rank_among_candidates || (a.drug_ec_id < b.drug_ec_id ? -1 : 1))

describe("selection (Gate A selector)", () => {
  it("14 eligible give the first 10 in rank order and 4 not_selected dossier_cap with their ranks", () => {
    const saved = savedCandidates(RA_RAW.result.candidates.slice(0, 14))
    const out = selectCandidates(saved[0].manifest, [...saved].reverse(), OPTIONS)
    const order = contractOrder(saved.map((s) => s.row))
    const idOf = (ec: string) => saved.find((s) => s.row.drug_ec_id === ec)!.candidateId
    assert.deepEqual([out.outcome, out.n_eligible], ["selected", 14])
    assert.deepEqual(
      out.selected.map((s: Obj) => [s.candidate_id, s.drug_ec_id, s.drug_name, s.rank]),
      order.slice(0, 10).map((r) => [idOf(r.drug_ec_id), r.drug_ec_id, r.drug_name, r.matrix.rank_among_candidates])
    )
    assert.deepEqual(
      out.not_selected.map((s: Obj) => [s.candidate_id, s.rank, s.reason]),
      order.slice(10).map((r) => [idOf(r.drug_ec_id), r.matrix.rank_among_candidates, "dossier_cap"])
    )
  })

  it("3 eligible give 3 dossiers and no filler", () => {
    const saved = savedCandidates(RA_RAW.result.candidates.slice(0, 3))
    const out = selectCandidates(saved[0].manifest, saved, OPTIONS)
    assert.deepEqual([out.outcome, out.abstain_reason, out.n_eligible], ["selected", null, 3])
    assert.equal(out.selected.length, 3)
    assert.deepEqual(out.not_selected, [])
  })

  it("0 eligible give a run-level abstain; ineligible, unscored and non-candidate rows are never selected", () => {
    const rows = RA_RAW.result.candidates.slice(0, 3).map((r: Obj) => structuredClone(r))
    rows[0].eligible = false
    rows[0].eligibility_reason = "crafted: ineligible"
    rows[1].matrix_status = "trained_label"
    const saved = savedCandidates(rows)
    saved[2].list = "excluded"
    const out = selectCandidates(saved[0].manifest, saved, OPTIONS)
    assert.deepEqual([out.outcome, out.abstain_reason, out.n_eligible], ["abstain", "no_eligible_candidate", 0])
    assert.deepEqual(out.selected, [])
    assert.deepEqual(out.not_selected, [])
    // 010c3: a known_controls row makes the run a transfer donor run, which holds that one row and nothing else
    saved[2].list = "known_controls"
    assert.throws(() => selectCandidates(saved[0].manifest, saved, OPTIONS), isRunError("selector_input_mismatch"))
  })

  it("one eligible row among ineligible ones is the only one selected", () => {
    const rows = RA_RAW.result.candidates.slice(0, 3).map((r: Obj) => structuredClone(r))
    rows[0].eligible = false
    rows[1].matrix_status = "no_score"
    const saved = savedCandidates(rows)
    const out = selectCandidates(saved[0].manifest, saved, OPTIONS)
    assert.deepEqual(out.selected.map((s: Obj) => s.drug_ec_id), [rows[2].drug_ec_id])
  })

  it("an eligible row with no drug name is not selected: listed not_selected no_drug_name, counted eligible", () => {
    const rows = RA_RAW.result.candidates.slice(0, 3).map((r: Obj) => structuredClone(r))
    rows[0].drug_name = null
    const saved = savedCandidates(rows)
    const out = selectCandidates(saved[0].manifest, saved, OPTIONS)
    assert.deepEqual(out.selected.map((s: Obj) => s.drug_ec_id), [rows[1], rows[2]].sort((a, b) => a.matrix.rank_among_candidates - b.matrix.rank_among_candidates).map((r) => r.drug_ec_id))
    assert.deepEqual(out.not_selected, [{ candidate_id: saved[0].candidateId, drug_ec_id: rows[0].drug_ec_id, rank: rows[0].matrix.rank_among_candidates, reason: "no_drug_name" }])
    assert.equal(out.n_eligible, 3)
  })

  it("equal ranks are ordered by drug_ec_id", () => {
    const rows = RA_RAW.result.candidates.slice(0, 11).map((r: Obj) => structuredClone(r))
    for (const r of rows) r.matrix.rank_among_candidates = 7
    const saved = savedCandidates(rows)
    const out = selectCandidates(saved[0].manifest, [...saved].reverse(), OPTIONS)
    const ecs = rows.map((r: Obj) => r.drug_ec_id as string).sort()
    assert.deepEqual(out.selected.map((s: Obj) => s.drug_ec_id), ecs.slice(0, 10))
    assert.deepEqual(out.not_selected.map((s: Obj) => s.drug_ec_id), ecs.slice(10))
  })

  it("candidates_max smaller than the list selects that many, in order", () => {
    const saved = savedCandidates(RA_RAW.result.candidates.slice(0, 6))
    const out = selectCandidates(saved[0].manifest, saved, { ...OPTIONS, candidates_max: 2 })
    const order = contractOrder(saved.map((s) => s.row))
    assert.deepEqual(out.selected.map((s: Obj) => s.drug_ec_id), order.slice(0, 2).map((r) => r.drug_ec_id))
    assert.equal(out.not_selected.length, 4)
  })

  it("a manifest of another variant is refused selector_input_mismatch", () => {
    const saved = savedCandidates(RA_RAW.result.candidates.slice(0, 3), { variant: "transformed" })
    assert.throws(() => selectCandidates(saved[0].manifest, saved, OPTIONS), isRunError("selector_input_mismatch"))
  })

  it("the recorded RA raw table selects its top 10 by MATRIX rank, Teriflunomide third", () => {
    const saved = savedCandidates(RA_RAW.result.candidates)
    const out = selectCandidates(saved[0].manifest, saved, OPTIONS)
    assert.equal(out.selected.length, 10)
    assert.equal(out.not_selected.length, 90)
    assert.deepEqual(out.selected.map((s: Obj) => s.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    assert.equal(out.selected[2].drug_name, "Teriflunomide")
    assert.equal(rankOf(out.not_selected[0].drug_ec_id), 11)
  })
})

describe("the pinned caps", () => {
  it("are the contract's: 10 dossiers, 4 hops, 64 edges a review, 640 edges and 2,560 edge rows a run, 4 reviews a candidate, 3 judged records a trace, 55 s a step, 40 min a dossier run", () => {
    assert.deepEqual(
      [DOSSIER_CANDIDATES_MAX, DOSSIER_HOPS_MAX, DOSSIER_EDGES_PER_CANDIDATE_MAX, DOSSIER_EDGES_PER_RUN_MAX, DOSSIER_EDGE_ROWS_PER_RUN_MAX, REVIEWS_PER_CANDIDATE_MAX, JUDGE_RECORDS_PER_TRACE_MAX, STEP_MS_MAX, DOSSIER_DEADLINE_MS_MAX],
      [10, 4, 64, 640, 2_560, 4, 3, 55_000, 2_400_000]
    )
    assert.equal(DOSSIER_EDGES_PER_RUN_MAX, DOSSIER_CANDIDATES_MAX * DOSSIER_EDGES_PER_CANDIDATE_MAX)
    assert.equal(DOSSIER_EDGE_ROWS_PER_RUN_MAX, DOSSIER_EDGES_PER_RUN_MAX * REVIEWS_PER_CANDIDATE_MAX)
  })
})

describe("the pinned options", () => {
  const LIT = { cutoff: "2026-12-09", search_ids_max: 20, sort: "pub_date", discovery_results_max: 10, records_max: 20, passages_per_record_max: 24, passage_chars_max: 10_000, attempts_max: 3, attempt_timeout_ms: 10_000, deadline_ms: 45_000, xml_bytes_max: 1024 * 1024, json_bytes_max: 256 * 1024, trace_artifact_bytes_max: 4 * 1024 * 1024 }
  it("are the brief's values: NCBI pace 400 ms without an API key, 110 ms with one", () => {
    const o = dossierOptions({})
    assert.deepEqual(
      [o.candidates_max, o.hops_max, o.edges_per_candidate_max, o.judge_records_per_trace_max, o.step_ms_max, o.dossier_deadline_ms, o.purpose],
      [10, 4, 64, 3, 55_000, 2_400_000, "product"]
    )
    assert.deepEqual(o.trials, { cutoff: "2026-12-09", page_size: 100, pages_max: 2, studies_max: 20, attempts_max: 3, attempt_timeout_ms: 10_000, deadline_ms: 45_000, pace_ms: 1_500, response_bytes_max: 1024 * 1024 })
    assert.deepEqual(o.literature, { ...LIT, pace_ms: 400 })
    assert.equal(dossierOptions({ NCBI_API_KEY: "a-key" }).literature.pace_ms, 110)
    assert.deepEqual(checkDossierOptions(structuredClone(o)), o)
  })

  const over: [string, (o: Obj) => void][] = [
    ["candidates_max 11", (o) => void (o.candidates_max = 11)],
    ["hops_max 5", (o) => void (o.hops_max = 5)],
    ["edges_per_candidate_max 65", (o) => void (o.edges_per_candidate_max = 65)],
    ["judge_records_per_trace_max 4", (o) => void (o.judge_records_per_trace_max = 4)],
    ["step_ms_max 55001", (o) => void (o.step_ms_max = 55_001)],
    ["dossier_deadline_ms 2400001", (o) => void (o.dossier_deadline_ms = 2_400_001)],
    ["another purpose", (o) => void (o.purpose = "locked_evaluation")],
    ["a missing option (never defaulted)", (o) => void delete o.edges_per_candidate_max],
    ["trial pages_max 3", (o) => void (o.trials.pages_max = 3)],
    ["literature records_max 21", (o) => void (o.literature.records_max = 21)],
  ]
  for (const [what, edit] of over) {
    it(`refuses ${what}: invalid`, () => {
      const o = structuredClone(dossierOptions({})) as Obj
      edit(o)
      assert.throws(() => checkDossierOptions(o), isRunError("invalid"))
    })
  }
})

describe("claim texts and PubMed queries", () => {
  const RA = "Rheumatoid arthritis"
  it("the claim texts are the pinned templates, exactly", () => {
    assert.deepEqual(claimTexts("Teriflunomide", RA), {
      support: "In people with Rheumatoid arthritis, Teriflunomide improved a clinical outcome compared with a control or with baseline.",
      contrary:
        "In people with Rheumatoid arthritis, Teriflunomide did not improve a clinical outcome compared with a control or with baseline, worsened it, or caused harm that led to stopping it more often than with the control.",
    })
  })

  it("the PubMed queries are the pinned templates: names unquoted and untagged, so PubMed maps them (Amendment 7)", () => {
    assert.deepEqual(pubmedQueries("Mycophenolate mofetil", RA), {
      support: `(Mycophenolate mofetil) AND (Rheumatoid arthritis) AND (clinical trial[pt] OR randomized controlled trial[pt] OR observational study[pt])`,
      contrary: `(Mycophenolate mofetil) AND (Rheumatoid arthritis) AND (ineffective[tiab] OR "no significant"[tiab] OR "lack of efficacy"[tiab] OR failed[tiab] OR worsen*[tiab] OR "adverse event*"[tiab] OR contraindicat*[tiab] OR discontinu*[tiab] OR toxicity[tiab])`,
    })
  })

  for (const [drug, disease] of [["Interferon alfa", RA], ["5-aminosalicylic acid", RA], ["Teriflunomide", "Alzheimer's disease"], ["Andrographis", "Rheumatoid arthritis (adult-onset), type 2/3"], ["Teriflunomide", "Hand, foot and mouth disease"], ["Teriflunomide", "arthritis or gout"], ["Teriflunomide", "not otherwise specified arthritis"]]) {
    it(`accepts ${drug} × ${disease}`, () => {
      assert.ok(pubmedQueries(drug, disease).support.startsWith(`(${drug}) AND (${disease}) AND (`))
    })
  }

  it("the discovery queries are the drug, the disease and \"trial\" or \"adverse effects\"", () => {
    assert.deepEqual(discoveryQueries("Teriflunomide", RA), { support: "Teriflunomide Rheumatoid arthritis trial", contrary: "Teriflunomide Rheumatoid arthritis adverse effects" })
  })

  const refusedNames: [string, string, string][] = [
    ["a double quote in a drug name", 'Vitamin "D"', RA],
    ["a double quote in a disease name", "Teriflunomide", 'Rheumatoid "arthritis"'],
    ["a field tag", "Teriflunomide[mh]", RA],
    ["a semicolon", "Teriflunomide; x", RA],
    ["an ampersand", "Teriflunomide & x", RA],
    ["the word AND", "Teriflunomide AND aspirin", RA],
    ["the operator OR", "Teriflunomide", "arthritis OR gout"],
    ["the operator NOT", "Teriflunomide", "arthritis NOT gout"],
    ["the operator AND between two words", "X AND Y", RA],
    ["an unbalanced parenthesis", "Teriflunomide (oral", RA],
    ["a closing parenthesis first", "Teriflunomide) (aspirin", RA],
    ["a letter outside ASCII", "Teriflunomide", "Sjögren syndrome"],
  ]
  for (const [what, drug, disease] of refusedNames) {
    it(`a name with ${what} is refused (it would change the query's logic)`, () => {
      assert.throws(() => pubmedQueries(drug, disease), (e: unknown) => isRunError("invalid")(e) && /query_refused/.test((e as Error).message))
    })
  }
})

// ---------- one candidate's review, over stored records ----------

const SNAPSHOT = RA_RAW.result.matrix.snapshot_id as string
const OVERLAP_REVISION = OVERLAP_FIXTURE.result.snapshot.matrix_revision as string
const NO_CONTRARY = "no contrary evidence found in the searches below: not evidence of safety"
const NEXT = {
  pending_review: (n: number, m: number) => `confirm passages of ${n} records (${m} without a proposal)`,
  registered_trial: (nct: string) => `posted results or a publication of registered trial ${nct}`,
  no_record: "a registry or publication record of this drug in this disease",
  contradiction: "an independent study of the same endpoint in this disease",
  support_only: "an independent study that could refute the supporting finding",
}

let store: Store
before(async () => void (store = await pgliteStore()))
after(async () => store.close())

/** Seed `spec` in a fresh run, read it back and build the review (the pure function under test). */
async function review(spec: Spec, options: Obj = OPTIONS) {
  const seeded = await seedEvidence(store.db, spec)
  const inputs = await storedInputs(store.db, seeded)
  const built = buildReview({ ...inputs, options } as never) as { review: Obj; edges: Obj[] }
  return { ...built, seeded, inputs }
}
const relations = (edges: Obj[]) => edges.map((e) => e.relation)
const reported = (edges: Obj[], stance: "supports" | "contradicts") => edges.filter((e) => e.relation === "reported_in" && e.stance === stance)
const passageSha = (trace: Obj, pmid: string, index: number) =>
  (trace.trace.records as Obj[]).find((r) => r.pmid === pmid)!.passages.find((p: Obj) => p.index === index).sha256 as string

describe("edges, in the stated order, with pointers, values and lineage", () => {
  it("MATRIX, TxGNN, overlap, registration, then confirmed passages; each pointer's value is the stored value", async () => {
    const { edges, inputs, seeded } = await review({ ec: THAL, overlap: true, support: { entails: ["28724365"] }, contrary: { entails: [] } })
    const row = inputs.candidate.row as Obj
    const drugNode = `drug:${THAL}`
    const disease = `disease:${RA_DISEASE.mondo_id}`
    assert.deepEqual(relations(edges), ["retrieved_for", "retrieved_for", "retrieved_for", "registered_in", "registered_in", "reported_in"])
    edges.forEach((e, i) => assert.equal(e.schema_version, 1, `edge ${i}`))

    const [matrix, txgnn, overlap, ...rest] = edges
    assert.deepEqual([matrix.from, matrix.to, matrix.kind, matrix.stance, matrix.exploratory], [drugNode, disease, "predicted", "none", false])
    assert.deepEqual(matrix.pointer, { kind: "candidate_field", record_id: seeded.candidateId, path: ["matrix", "rank_among_candidates"] })
    assert.equal(matrix.value, row.matrix.rank_among_candidates)
    assert.deepEqual(matrix.lineage, [`matrix:${SNAPSHOT}`])

    assert.deepEqual([txgnn.from, txgnn.to, txgnn.kind, txgnn.exploratory], [drugNode, disease, "predicted", true])
    assert.deepEqual(txgnn.pointer, { kind: "candidate_field", record_id: seeded.candidateId, path: ["txgnn", "rank_among_candidates"] })
    assert.equal(txgnn.value, row.txgnn.rank_among_candidates)
    assert.deepEqual(txgnn.lineage, ["primekg"])

    const k = (OVERLAP_FIXTURE.result.rows as Obj[]).findIndex((r) => r.drug_ec_id === THAL)
    assert.ok(k >= 0)
    assert.deepEqual([overlap.from, overlap.to, overlap.kind, overlap.stance], [drugNode, disease, "predicted", "none"])
    assert.deepEqual(overlap.pointer, { kind: "overlap_field", record_id: seeded.overlapId, path: ["result", "rows", k, "rank"] })
    assert.equal(overlap.value, OVERLAP_FIXTURE.result.rows[k].rank)
    assert.deepEqual(overlap.lineage, [`matrix:${OVERLAP_REVISION}`])

    const search = inputs.trialSearch!.search as Obj
    const matched = (search.studies as Obj[]).filter((s) => s.intervention.state === "matched").map((s) => s.nct_id.value as string)
    assert.deepEqual(matched, ["NCT01941095", "NCT02281799"], "setup: two matched studies, one unmatched")
    const regs = rest.slice(0, 2)
    regs.forEach((e, i) => {
      assert.deepEqual([e.from, e.to, e.kind, e.stance, e.rule], [drugNode, `study:nct:${matched[i]}`, "observed", "none", null])
      assert.equal(e.pointer.kind, "trial_field")
      assert.equal(e.pointer.record_id, seeded.searchId)
      assert.deepEqual(e.value, walk(search, e.pointer.path), "the value is the search's value at the path")
      const study = (search.studies as Obj[]).find((s) => s.nct_id.value === matched[i])!
      assert.equal(e.value, study.intervention.matches[0].name.value, "the path is the study's first intervention match name")
      assert.deepEqual(e.lineage, [`nct:${matched[i]}`])
    })

    const passage = rest[2]
    assert.deepEqual([passage.from, passage.to, passage.kind, passage.stance], ["study:pmid:28724365", "claim:support", "observed", "supports"])
    assert.deepEqual(passage.pointer, { kind: "literature_passage", record_id: seeded.traceIds.support, pmid: "28724365", passage_index: 1 })
    assert.equal(passage.value, passageSha(inputs.traces.support!, "28724365", 1))
    assert.deepEqual(passage.lineage, ["study:pmid:28724365".slice("study:".length)])
  })

  it("no overlap edge for a drug outside the overlap rows; no TxGNN edge when TxGNN did not score it", async () => {
    const { edges } = await review({ overlap: true, support: { entails: [] }, contrary: { entails: [] } })
    assert.deepEqual(relations(edges), ["retrieved_for", "retrieved_for", "registered_in", "registered_in"])
    const row = structuredClone(raRow(TERI))
    row.txgnn = null
    row.txgnn_status = "no_score"
    row.txgnn_reason = "crafted: not scored"
    const seeded = await seedEvidence(store.db, { support: { entails: [] }, contrary: { entails: [] } })
    const inputs = await storedInputs(store.db, seeded)
    const out = buildReview({ ...inputs, candidate: { ...inputs.candidate, row }, options: OPTIONS } as never) as { edges: Obj[] }
    assert.deepEqual(relations(out.edges), ["retrieved_for", "registered_in", "registered_in"])
  })

  it("a judge proposal, an unconfirmed passage, a does_not_entail and a retracted record draw no stance edge", async () => {
    const { edges } = await review({ support: { entails: ["36226244"], skip: ["41037123"] }, contrary: { entails: [] } })
    assert.deepEqual(reported(edges, "supports"), [], "36226244 is retracted: never substantiates")
    assert.deepEqual(reported(edges, "contradicts"), [])
    for (const e of edges) if (e.relation === "registered_in") assert.equal(e.stance, "none", "registration is never a stance")
  })

  it("one reported_in edge per confirmed record, at its lowest confirmed passage, however many passages are confirmed", async () => {
    const { edges, inputs } = await review({ support: { entailIndices: { "28724365": [3, 1, 2] } }, contrary: { entails: [] } })
    const r = reported(edges, "supports")
    assert.equal(r.length, 1)
    assert.deepEqual([r[0].pointer.pmid, r[0].pointer.passage_index], ["28724365", 1])
    assert.equal(r[0].value, passageSha(inputs.traces.support!, "28724365", 1))
  })

  it("20 matched studies and 20 + 20 confirmed records draw all 63 edges: no cap reason, every contradiction present", async () => {
    const { inputs } = await review({ ec: THAL, overlap: true, support: { entails: ["28724365"] }, contrary: { entails: ["28724365"] } })
    // crafted: the stored search's first matched study copied to 20 ids; the stored traces' 28724365 copied to 20 PMIDs.
    const search = structuredClone(inputs.trialSearch!.search) as Obj
    const study = (search.studies as Obj[]).find((x) => x.intervention.state === "matched")!
    search.studies = Array.from({ length: 20 }, (_, i) => {
      const x = structuredClone(study)
      x.nct_id.value = `NCT9${String(i).padStart(7, "0")}`
      return x
    })
    const widen = (t: Obj, entails: boolean): Obj => {
      const trace = structuredClone(t.trace)
      const base = (trace.records as Obj[]).find((r) => r.pmid === "28724365")
      const pmids = Array.from({ length: 20 }, (_, i) => String(90_000_001 + i))
      trace.records = pmids.map((pmid) => ({ ...structuredClone(base), pmid }))
      trace.studies = pmids.map((pmid) => ({ study_key: `pmid:${pmid}`, pmids: [pmid], joined_by: [] }))
      trace.confirmations = pmids.map((pmid) => ({ pmid, passage_index: 1, verdict: entails ? "entails" : "does_not_entail", reason: "crafted", confirmed_by: { state: "pinned", value: "user_test" } }))
      trace.resolution = { state: "linked", reason: null, cites: pmids.map((pmid) => ({ pmid, passage_index: 1 })), independent_observations: 20 }
      return { ...t, trace }
    }
    const wide = {
      ...inputs,
      trialSearch: { ...inputs.trialSearch!, search },
      traces: { support: widen(inputs.traces.support!, true), contrary: widen(inputs.traces.contrary!, true) },
      options: OPTIONS,
    }
    // Disjoint study keys between sides: the contrary copies get other PMIDs.
    wide.traces.contrary.trace.records.forEach((r: Obj, i: number) => (r.pmid = String(91_000_001 + i)))
    wide.traces.contrary.trace.studies = wide.traces.contrary.trace.records.map((r: Obj) => ({ study_key: `pmid:${r.pmid}`, pmids: [r.pmid], joined_by: [] }))
    wide.traces.contrary.trace.confirmations.forEach((c: Obj, i: number) => (c.pmid = String(91_000_001 + i)))
    wide.traces.contrary.trace.resolution.cites.forEach((c: Obj, i: number) => (c.pmid = String(91_000_001 + i)))
    const out = buildReview(wide as never) as { review: Obj; edges: Obj[] }
    assert.equal(out.edges.length, 63)
    assert.equal(reported(out.edges, "contradicts").length, 20)
    assert.equal(reported(out.edges, "supports").length, 20)
    assert.ok(!JSON.stringify(out.review.coverage).includes("edge_cap"), JSON.stringify(out.review.coverage))
  })

})

describe("a trace that is not this review's claim", () => {
  it("the support trace handed in as the contrary one is refused invalid (support never read as contradiction)", async () => {
    const { inputs } = await review({ support: { entails: ["28724365"] }, contrary: { entails: [] } })
    const swapped = { ...inputs, traces: { support: inputs.traces.contrary, contrary: inputs.traces.support }, options: OPTIONS }
    assert.throws(() => buildReview(swapped as never), isRunError("invalid"))
  })

  const edits: [string, (t: Obj) => void][] = [
    ["its subject naming another drug", (t) => void (t.trace.claim.subject.drug_name = "Thalidomide")],
    ["its disease another MONDO id", (t) => void (t.trace.claim.disease.mondo_id = "MONDO:0004975")],
  ]
  for (const [what, edit] of edits) {
    it(`a trace with the pinned text but ${what} is refused invalid`, async () => {
      const { inputs } = await review({ support: { entails: [] }, contrary: { entails: [] } })
      const support = structuredClone(inputs.traces.support!) as Obj
      edit(support)
      assert.throws(() => buildReview({ ...inputs, traces: { ...inputs.traces, support }, options: OPTIONS } as never), isRunError("invalid"))
    })
  }
})

describe("the lead line, absent links and pinned rules", () => {
  it("form and endpoint not reported with the contract's reasons; target and tissue absent; rules hashed", async () => {
    const { review: r, seeded } = await review({ support: { entails: [] }, contrary: { entails: [] } })
    assert.deepEqual(r.candidate.candidate_id, seeded.candidateId)
    assert.deepEqual([r.candidate.drug_ec_id, r.candidate.drug_name], [TERI, "Teriflunomide"])
    assert.deepEqual(r.candidate.form, { state: "not_reported", reason: "the candidate table names the curated drug, not a salt, prodrug or formulation" })
    assert.deepEqual(r.lead, { proposed_effect: "unknown", endpoint: { state: "not_reported", reason: "no confirmed passage names an endpoint" } })
    assert.deepEqual(r.absent_links, [
      { node: "target", reason: "no_source: mechanism is 011" },
      { node: "tissue", reason: "no_source: exposure and tissue are 012" },
    ])
    assert.deepEqual(r.rules, {
      verdict_sha256: sha256(canonical(DOSSIER_VERDICT_RULES_V1)),
      contradiction_sha256: sha256(canonical(CONTRADICTION_ORDER_V1)),
      next_check_sha256: sha256(canonical(NEXT_CHECK_V1)),
    })
    const kinds = (r.unknowns as Obj[]).map((u) => u.kind)
    assert.equal(kinds.filter((k) => k === "absent_link").length, 2)
    assert.ok(kinds.includes("exposure"))
    assert.deepEqual([r.claims.support.text, r.claims.contrary.text], [pinnedClaims("Teriflunomide", RA_DISEASE.name).support, pinnedClaims("Teriflunomide", RA_DISEASE.name).contrary])
  })
})

describe("verdict rules, first match", () => {
  it("rule 4 abstain: every source completed, no confirmed passage either way", async () => {
    const { review: r, edges } = await review({ support: { entails: [] }, contrary: { entails: [] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
    assert.deepEqual(proposeVerdict(r as never, edges as never), r.proposal, "the stored proposal is proposeVerdict's")
    assert.ok((r.proposal.reasons as string[]).length > 0, "the rule states its reason")
    assert.deepEqual(r.next_check, { key: "registered_trial", text: NEXT.registered_trial("NCT01941095") }, "the lowest registered NCT id")
    assert.equal(r.strongest.contradiction, null)
    assert.equal(r.strongest.none_reason, NO_CONTRARY)
    for (const s of ["trials", "support", "contrary"]) assert.equal(r.sources[s].completed, true, s)
  })

  it("a zero-match trial search is completed (not a gap): still abstain", async () => {
    const { review: r } = await review({ trials: "zero", support: { entails: [] }, contrary: { entails: [] } })
    assert.deepEqual([r.sources.trials.state, r.sources.trials.completed], ["zero_matches", true])
    assert.equal(r.proposal.verdict, "abstain")
    assert.deepEqual(r.next_check, { key: "no_record", text: NEXT.no_record }, "no registered trial: ask for any record")
  })

  it("rule 3 investigate: one independent supporting study, no contradiction", async () => {
    const { review: r, edges } = await review({ support: { entails: ["28724365"] }, contrary: { entails: [] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["investigate", 3])
    assert.equal(r.claims.support.resolution, "linked")
    assert.equal(r.claims.support.independent_studies, 1)
    assert.equal(r.strongest.support, edges.findIndex((e) => e.stance === "supports"))
    assert.equal(r.next_check.key, "support_only")
    assert.equal(r.next_check.text, NEXT.support_only)
  })

  it("rule 1 set_aside: an applicable confirmed contradiction with contradicting studies equal to supporting", async () => {
    const { review: r, edges } = await review({ support: { entails: ["28724365"] }, contrary: { entails: ["31885755"] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["set_aside", 1])
    assert.equal(r.strongest.contradiction, edges.findIndex((e) => e.stance === "contradicts"))
    assert.equal(r.strongest.none_reason, null)
    assert.equal(r.next_check.key, "contradiction")
    assert.equal(r.next_check.text, NEXT.contradiction)
  })

  it("fewer contradicting than supporting studies is not rule 1: investigate", async () => {
    const { review: r } = await review({ support: { entails: ["28724365", "34721377"] }, contrary: { entails: ["31885755"] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["investigate", 3])
    assert.ok((r.proposal.reasons as string[]).includes("1 contradicting studies"), JSON.stringify(r.proposal.reasons))
    assert.equal(r.next_check.key, "contradiction", "the contradiction is the gap to check")
  })

  it("pending contrary passages do not block rule 1: a confirmed contradiction with complete support sets aside", async () => {
    const { review: r } = await review({ support: { entails: [] }, contrary: { entails: ["31885755"], skip: ["34721377"] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["set_aside", 1])
  })

  const BLOCKED = "set_aside blocked: support not complete"
  const blocked: [string, TraceSpecLike][] = [
    ["a support search that failed", { timeout: true }],
    ["a support trace stopped by a cancel", { halt: async () => ({ state: "cancelled" }) }],
    ["a support passage awaiting confirmation", { entails: [], skip: ["34721377"] }],
    ["an unread support record", { entails: [], notInPmc: ["34721377"] }],
  ]
  for (const [what, support] of blocked) {
    it(`rule 1 needs complete support: ${what} with a confirmed contradiction defers, never sets aside`, async () => {
      const { review: r } = await review({ support, contrary: { entails: ["31885755"] } })
      assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["defer", 2])
      assert.ok((r.proposal.reasons as string[]).includes(BLOCKED), JSON.stringify(r.proposal.reasons))
    })
  }

  it("a study confirmed on both sides counts for neither in rule 1 and is listed as benefit and harm in the same study", async () => {
    const { review: r } = await review({ support: { entails: ["28724365"] }, contrary: { entails: ["28724365"] } })
    assert.notEqual(r.proposal.verdict, "set_aside")
    assert.deepEqual(r.benefit_and_harm_same_study, ["pmid:28724365"])
  })

  it("support {X, Y}, contrary {X, Z}: X counts for neither, 1 contradicting >= 1 supporting sets aside", async () => {
    const { review: r } = await review({ support: { entails: ["28724365", "31885755"] }, contrary: { entails: ["28724365", "34721377"] } })
    assert.deepEqual(r.benefit_and_harm_same_study, ["pmid:28724365"])
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["set_aside", 1])
  })

  it("rule 3 with a both-sides study names it in the reasons", async () => {
    const { review: r } = await review({ support: { entails: ["28724365", "31885755"] }, contrary: { entails: ["28724365"] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["investigate", 3])
    assert.ok((r.proposal.reasons as string[]).some((x) => x.includes("(1 with benefit and harm in the same study)")), JSON.stringify(r.proposal.reasons))
  })

  it("a both-sides study does not cancel a separate contradiction", async () => {
    const { review: r } = await review({ support: { entails: ["28724365"] }, contrary: { entails: ["28724365", "31885755"] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["set_aside", 1])
    assert.ok((r.proposal.reasons as string[]).includes("1 studies with benefit and harm counted for neither side"), JSON.stringify(r.proposal.reasons))
  })

  it("rule 2 defer on a pending review, with the count of records to confirm", async () => {
    const { review: r, inputs } = await review({ support: { entails: ["28724365"], skip: ["31885755", "34721377"] }, contrary: { entails: [] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["defer", 2])
    assert.equal(r.claims.support.resolution, "linked", "010b: one substantiating record links the claim")
    assert.ok((r.unknowns as Obj[]).some((u) => u.kind === "pending_review"))
    assert.equal(r.next_check.key, "pending_review")
    assert.equal(r.next_check.text, NEXT.pending_review(2, 2))
    assert.ok(inputs.traces.support)
  })

  it("a judge proposal alone never changes a verdict: proposals say entails, nothing confirmed, still defer", async () => {
    const base = await review({ support: { pending: true }, contrary: { entails: [] } })
    assert.equal(base.review.proposal.verdict, "defer")
    assert.equal(base.review.claims.support.resolution, "pending_review")
    assert.equal(base.review.claims.support.independent_studies, null, "studies are counted only for a linked claim")
    assert.deepEqual(reported(base.edges, "supports"), [])
  })

  it("an incomplete trial search (timeout) defers, never abstains, and is named as an unknown", async () => {
    const { review: r } = await review({ trials: "timeout", support: { entails: [] }, contrary: { entails: [] } })
    assert.deepEqual([r.sources.trials.state, r.sources.trials.completed], ["timeout", false])
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["defer", 2])
    assert.ok((r.unknowns as Obj[]).some((u) => u.kind === "source_incomplete"))
    assert.equal(r.next_check.key, "source_incomplete")
    assert.ok(String(r.next_check.text).startsWith("rerun the incomplete search ("), r.next_check.text)
    assert.ok(String(r.next_check.text).endsWith(") after its cause clears"), r.next_check.text)
  })

  it("a retracted record left unreviewed is never pending: investigate", async () => {
    const { review: r } = await review({ support: { entails: ["28724365"], skip: ["36226244"] }, contrary: { entails: [] } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["investigate", 3])
  })

  it("a discovery that failed after a gap leaves the trace incomplete: defer", async () => {
    const discover = async () => {
      throw new Error("crafted: Exa failed")
    }
    const { review: r, inputs } = await review({ support: { pmids: [], discover }, contrary: { entails: [] } })
    assert.equal(inputs.traces.support!.trace.discovery.state, "failed", "setup")
    assert.equal(r.sources.support.completed, false)
    assert.equal(r.proposal.verdict, "defer")
  })

  it("a trial search with a timed-out study beside its study cap is not its own cap: defer", async () => {
    const c = trialCapture("Teriflunomide", "study_cap")
    const requests = c.requests.map((q) => (q.nct_id === "NCT04066803" ? { ...q, state: "timeout" as const, reason: "attempt_timeout", attempts: 3, http_status: null, retrieved_at: null, bytes: null } : q))
    const { review: r } = await review({ trials: { ...c, requests }, support: { entails: [] }, contrary: { entails: [] } })
    assert.equal(r.sources.trials.completed, false)
    assert.equal(r.proposal.verdict, "defer")
  })

  it("a literature search that did not complete defers", async () => {
    const { review: r } = await review({ support: { timeout: true }, contrary: { entails: [] } })
    assert.equal(r.sources.support.completed, false)
    assert.equal(r.proposal.verdict, "defer")
  })

  for (const word of ["cancelled", "deadline", "approval_required", "budget_exhausted", "halt_failed"]) {
    it(`a trial search stopped "${word}" is incomplete: defer`, async () => {
      const c = trialCapture("Teriflunomide", "matched")
      const [version, page] = c.requests
      const stopped = { ...c, requests: [version, { ...page, state: "not_requested", reason: `stopped: ${word}`, attempts: 0, http_status: null, retrieved_at: null, bytes: null }] }
      const { review: r } = await review({ trials: stopped as never, support: { entails: [] }, contrary: { entails: [] } })
      assert.deepEqual([r.sources.trials.state, r.sources.trials.completed], ["stopped", false])
      assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["defer", 2])
    })
  }

  it("a trial search that ended at its own study cap is completed: researched N of M records, no defer", async () => {
    const { review: r, inputs } = await review({ trials: "study_cap", support: { entails: [] }, contrary: { entails: [] } })
    const out = (inputs.trialSearch!.search as Obj).outcome
    assert.equal(out.state, "incomplete", "setup: 010a's stored word stays")
    assert.deepEqual([r.sources.trials.completed, r.sources.trials.coverage.capped], [true, true])
    assert.equal(r.coverage.state, "partial")
    assert.ok((r.coverage.reasons as string[]).some((x) => x.endsWith(`researched ${out.ids_fetched} of ${out.total_count} records`)), JSON.stringify(r.coverage))
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
  })

  it("a PubMed search over its listed ids is completed: researched N of M records, no defer", async () => {
    const { review: r, inputs } = await review({ support: { count: 57 }, contrary: { entails: [] } })
    const search = inputs.traces.support!.trace.search
    assert.deepEqual([search.state, search.count], ["incomplete", 57], "setup: 010b's stored word stays")
    assert.deepEqual([r.sources.support.completed, r.sources.support.coverage.capped], [true, true])
    assert.ok((r.coverage.reasons as string[]).some((x) => x.endsWith(`researched ${search.ids_listed} of 57 records`)), JSON.stringify(r.coverage))
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
  })

  const C_ALL = ["41037123", "39117445", "36226244", "34721377", "32664175", "31621054", "31885755", "28724365", "27428186"]
  const recordStates = (inputs: Obj) => (inputs.traces.support.trace.records as Obj[]).map((r) => `${r.pmid}:${r.state}:${r.reason}:${r.detail}`)
  const reasonsOf = (r: Obj) => [...(r.proposal.reasons as string[]), ...(r.coverage.reasons as string[])]

  it("records outside the licence allowlist make the trace incomplete: defer, naming licence_not_allowlisted: 4 records", async () => {
    const { review: r, inputs } = await review({ support: { pmids: C_ALL }, contrary: { entails: [] } })
    assert.equal(recordStates(inputs).filter((x) => x.includes(":unavailable:licence_not_allowlisted:")).length, 4, "setup: fixture C's 4 non-CC BY records")
    assert.equal(r.sources.support.completed, false)
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["defer", 2])
    assert.ok(reasonsOf(r).some((x) => x.includes("licence_not_allowlisted: 4 records")), JSON.stringify(reasonsOf(r)))
  })

  it("a record whose fetch failed makes the trace incomplete: defer", async () => {
    const { review: r, inputs } = await review({ support: { efetchStatus: { "31885755": 500 } }, contrary: { entails: [] } })
    assert.ok(recordStates(inputs).some((x) => x.startsWith("31885755:unavailable:fetch_failed")), recordStates(inputs).join(" "))
    assert.equal(r.sources.support.completed, false)
    assert.equal(r.proposal.verdict, "defer")
  })

  it("records past records_max (record_cap) are completed coverage: researched N of M records, no defer", async () => {
    const { review: r, inputs } = await review({ support: { records_max: 3 }, contrary: { entails: [] } })
    const capped = recordStates(inputs).filter((x) => x.includes(":record_cap"))
    assert.ok(capped.length > 0, `setup: ${recordStates(inputs).join(" ")}`)
    assert.deepEqual([r.sources.support.completed, r.sources.support.coverage.capped], [true, true])
    assert.ok((r.coverage.reasons as string[]).some((x) => x.endsWith("researched 3 of 5 records")), `N counts records read: ${JSON.stringify(r.coverage)}`)
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
  })

  const UNREAD_ALL = ["28724365", "31885755", "34721377", "36226244", "41037123"]
  it("5 contrary records not in PMC: defer, each listed unread, never \"no contrary evidence found\"", async () => {
    const { review: r } = await review({ support: { entails: [] }, contrary: { notInPmc: C_ALLOWLISTED } })
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["defer", 2])
    assert.ok((r.proposal.reasons as string[]).includes("unread: 5 records (not_in_pmc 5)"), JSON.stringify(r.proposal.reasons))
    const unread = (r.unknowns as Obj[]).filter((u) => u.kind === "unread").map((u) => u.text).sort()
    assert.deepEqual(unread, UNREAD_ALL.map((p) => `contrary: PMID ${p} not_in_pmc`).sort())
    assert.notEqual(r.strongest.none_reason, NO_CONTRARY)
    assert.ok(!String(r.strongest.none_reason).startsWith("no contrary evidence found"), r.strongest.none_reason)
    assert.deepEqual(r.next_check, { key: "unread_records", text: `read the unread records yourself: PMID ${UNREAD_ALL.join(", ")}` })
    assert.equal(r.coverage.state, "partial")
  })

  it("unread records of every kind, counted in the pinned order across both sides", async () => {
    const otherPmid = (x: string) => x.replace('<ArticleId IdType="pubmed">34721377</ArticleId>', '<ArticleId IdType="pubmed">34721378</ArticleId>')
    const { review: r, inputs } = await review({
      support: { entails: [], xml: { "31885755": (x: string) => x.slice(0, x.length - 40) } },
      contrary: { entails: [], notInPmc: ["28724365"], xml: { "34721377": otherPmid } },
    })
    const states = (t: Obj) => (t.trace.records as Obj[]).map((x) => `${x.pmid}:${x.reason}`)
    assert.ok(states(inputs.traces.contrary!).includes("34721377:identifier_conflict"), states(inputs.traces.contrary!).join(" "))
    assert.ok((r.proposal.reasons as string[]).includes("unread: 3 records (not_in_pmc 1, malformed_xml 1, identifier_conflict 1)"), JSON.stringify(r.proposal.reasons))
    assert.equal(r.proposal.verdict, "defer")
  })

  const ownCapOrNotUnread: [string, TraceSpecLike, string][] = [
    ["after_cutoff", { xml: { "31885755": (x: string) => setEntrez(x, "2027", "01", "05") } }, "31885755:unavailable:after_cutoff"],
    ["passage_cap", { xml: { "31885755": (x: string) => x.replace("</Abstract>", `${"<AbstractText>crafted</AbstractText>".repeat(25)}</Abstract>`) } }, "31885755:unavailable:passage_cap"],
  ]
  for (const [what, spec, state] of ownCapOrNotUnread) {
    it(`a record unavailable as ${what} is not unread: abstain is still possible`, async () => {
      const { review: r, inputs } = await review({ support: spec, contrary: { entails: [] } })
      assert.ok(recordStates(inputs).some((x) => x.startsWith(`${state}:`)), recordStates(inputs).join(" "))
      assert.equal(r.sources.support.completed, true)
      assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
      assert.deepEqual((r.unknowns as Obj[]).filter((u) => u.kind === "unread"), [])
    })
  }

  it("a contrary claim never searched (not_run) never reads \"no contrary evidence found\"", async () => {
    const { review: r } = await review({ support: { entails: [] }, contrary: null })
    assert.equal(r.strongest.contradiction, null)
    assert.ok(!String(r.strongest.none_reason).startsWith("no contrary evidence found"), r.strongest.none_reason)
  })

  it("contrary passages awaiting confirmation never read \"no contrary evidence found\"", async () => {
    const { review: r } = await review({ support: { entails: [] }, contrary: { entails: [], skip: ["34721377"] } })
    assert.equal(r.sources.contrary.completed, true, "setup: the search itself completed")
    assert.ok(!String(r.strongest.none_reason).startsWith("no contrary evidence found"), r.strongest.none_reason)
  })

  it("a record over its link cap (lineage_cap) is the trace's own cap: capped coverage, not unread, abstain still possible", async () => {
    const { review: r, inputs } = await review({ support: { xml: { "31885755": (x: string) => addCites(x, LIT_LINKS_PER_RECORD_MAX + 1) } }, contrary: { entails: [] } })
    assert.ok(recordStates(inputs).some((x) => x.startsWith("31885755:unavailable:lineage_cap")), recordStates(inputs).join(" "))
    assert.equal(r.sources.support.completed, true)
    assert.equal(r.sources.support.coverage.capped, true)
    assert.deepEqual(r.sources.support.unread, [])
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
  })

  it("a record cut by the trace budget (trace_cap) is the trace's own cap: capped coverage, not unread, abstain still possible", async () => {
    // crafted: the stored trace's 31885755 set to what the 010b build writes over the trace budget (no passages).
    const { inputs } = await review({ support: { entails: [] }, contrary: { entails: [] } })
    const support = structuredClone(inputs.traces.support!) as Obj
    const record = (support.trace.records as Obj[]).find((x) => x.pmid === "31885755")!
    Object.assign(record, { state: "unavailable", reason: "trace_cap", passages: [] })
    support.trace.confirmations = (support.trace.confirmations as Obj[]).filter((c) => c.pmid !== "31885755")
    const { review: r } = buildReview({ ...inputs, traces: { ...inputs.traces, support }, options: OPTIONS } as never) as { review: Obj }
    assert.equal(r.sources.support.completed, true)
    assert.equal(r.sources.support.coverage.capped, true)
    assert.deepEqual(r.sources.support.unread, [])
    assert.deepEqual([r.proposal.verdict, r.proposal.rule], ["abstain", 4])
  })

  it("no literature trace at all is not completed (not_run): defer", async () => {
    const { review: r } = await review({ support: null, contrary: { entails: [] } })
    assert.equal(r.sources.support.completed, false)
    assert.equal(r.claims.support.resolution, "not_run")
    assert.equal(r.proposal.verdict, "defer")
  })
})

describe("independence by study key", () => {
  const nct = (id: string) => (xml: string) => addDatabank(xml, id)
  it("two PMIDs naming one NCT id are one study; a trial registration of it adds none", async () => {
    const { review: r } = await review({
      support: { entails: ["28724365", "31885755"], xml: { "28724365": nct("NCT01941095"), "31885755": nct("NCT01941095") } },
      contrary: { entails: [] },
    })
    assert.equal(r.claims.support.independent_studies, 1)
  })

  it("two unrelated studies count 2; MATRIX, TxGNN and overlap edges count 0", async () => {
    const { review: r, edges } = await review({ ec: THAL, overlap: true, support: { entails: ["28724365", "31885755"] }, contrary: { entails: [] } })
    assert.equal(r.claims.support.independent_studies, 2)
    assert.equal(independentSupport(edges as never), 2)
    assert.equal(independentSupport(edges.filter((e) => e.relation !== "reported_in") as never), 0)
  })

  it("independentSupport counts distinct study keys of supporting passages, never edges or contradictions", () => {
    const edge = (from: string, stance: string): Obj => ({
      schema_version: 1,
      relation: "reported_in",
      kind: "observed",
      from,
      to: stance === "supports" ? "claim:support" : "claim:contrary",
      stance,
      exploratory: false,
      pointer: { kind: "literature_passage", record_id: "00000000-0000-4000-8000-000000000001", pmid: from.split(":").at(-1), passage_index: 1 },
      value: "0".repeat(64),
      lineage: [from.slice("study:".length)],
      rule: null,
    })
    assert.equal(independentSupport([edge("study:pmid:1", "supports"), edge("study:pmid:1", "supports")] as never), 1)
    assert.equal(independentSupport([edge("study:pmid:1", "supports"), edge("study:pmid:2", "supports")] as never), 2)
    assert.equal(independentSupport([edge("study:nct:NCT01941095", "supports"), edge("study:pmid:2", "contradicts")] as never), 1)
  })
})

describe("strongest evidence (CONTRADICTION_ORDER_V1, the same for support)", () => {
  const nct = (id: string) => (xml: string) => addDatabank(xml, id)
  const clinicalTrial = (xml: string) => xml.replace(/<PublicationType UI="[^"]*">Randomized Controlled Trial<\/PublicationType>/, '<PublicationType UI="D016430">Clinical Trial</PublicationType>')
  const notATrial = (xml: string) => xml.replace(/<PublicationType UI="[^"]*">Randomized Controlled Trial<\/PublicationType>/, "")
  const strongestPmid = (r: Obj, edges: Obj[], side: "support" | "contradiction") => edges[r.strongest[side]]?.pointer.pmid

  it("a record with an NCT id first, whatever its publication type", async () => {
    const { review: r, edges } = await review({
      support: { entails: [] },
      contrary: { entails: ["28724365", "31885755", "34721377"], xml: { "34721377": (x) => notATrial(nct("NCT01941095")(x)) } },
    })
    assert.equal(strongestPmid(r, edges, "contradiction"), "34721377")
  })

  it("then Randomized Controlled Trial before Clinical Trial, before other", async () => {
    const { review: r, edges } = await review({
      support: { entails: ["28724365", "31885755"], xml: { "28724365": clinicalTrial } },
      contrary: { entails: ["28724365", "34721377"], xml: { "28724365": notATrial } },
    })
    assert.equal(strongestPmid(r, edges, "support"), "31885755")
    assert.equal(strongestPmid(r, edges, "contradiction"), "34721377")
  })

  it("two records of one study tie: the lowest edge ordinal wins", async () => {
    const both = { "28724365": nct("NCT01941095"), "31885755": nct("NCT01941095") }
    const { review: r, edges } = await review({ support: { entails: ["28724365", "31885755"], xml: both }, contrary: { entails: [] } })
    const ordinals = edges.flatMap((e, i) => (e.stance === "supports" ? [i] : []))
    assert.equal(ordinals.length, 2, "setup: one edge per record")
    assert.equal(r.strongest.support, Math.min(...ordinals))
  })

  it("ties by the lowest study key", async () => {
    const { review: r, edges } = await review({ support: { entails: ["34721377", "31885755"] }, contrary: { entails: [] } })
    assert.equal(strongestPmid(r, edges, "support"), "31885755")
  })
})
