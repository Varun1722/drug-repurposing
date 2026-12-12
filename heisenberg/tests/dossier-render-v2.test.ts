// 010c4: rendering revision 2 (lib/dossier-export-v2.ts checkRender and resolvePointer, the revision page, the
// pointer page). checkRender re-checks every claim, edge, evidence and transfer id against the export body, each rule
// alone (failure case 9, render side; I1-I3); resolvePointer ends at a passage or a structured field; the revision page
// renders every contract section from a seeded RA-like run and a transfer, and a body that fails the check renders an
// error block and no section; the pointer route ends at a passage or field, 404 unless that revision carries the
// edge. Written from the slice contract and the 010c4 brief by an independent author who never read the
// implementation; the exported names and view strings came from its implementer. Postgres (PGlite), fetch throwing.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { createElement, type ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import DossierPage from "../app/(chat-app)/research-center/runs/[id]/dossier/[revision]/page"
import PointerPage from "../app/(chat-app)/research-center/runs/[id]/pointer/[edgeId]/page"
import { DossierV2View } from "../components/dossier-v2-view"
import { setAuthResolver } from "../lib/auth"
import { setDb } from "../lib/db"
import { exportDossier, type DossierV2 } from "../lib/dossier-export"
import { checkRender, resolvePointer } from "../lib/dossier-export-v2"
import { POST } from "../app/api/runs/[id]/dossier/route"
import { getDossierRun, refreshReview, startDossierRun } from "../lib/dossier-records"
import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import { LICENCES_BY_SOURCE } from "../lib/evidence-records"
import {
  CLAIMS,
  DECISION,
  OTHER,
  OUTCOME,
  at,
  blockNetwork,
  correction,
  correctionEntry,
  decisionEntry,
  esc,
  exportOptions,
  isKind,
  lock,
  neonStore,
  outcome,
  outcomeEntry,
  pgliteStore,
  rows,
  seedRun as seed009Run,
  smallest,
  textOf,
  type NetworkBlock,
  type Obj,
  type Store,
} from "./_dossier"
import { INTERFERON, OPTIONS, OWNER, RA_RAW, TERI, THAL, addEvidence, drugOf, saveSpecTrace, seedEvidence, seedRun } from "./_dossier-010c"
import { MESAL, NO_CC_BY, OVERRIDE, PEG, PEG_NAME, haltFailedTrials, lockV2, runWithResult, trialsWorld, donorWorld, exportV2, raWorld, rejectedWorld, type DonorWorld, type ExportedV2, type RaWorld } from "./_export-010c4"
import { COUNTER, P932, SUPPORT, cardAt, comparison, passageText } from "./_transfer-010c"

type Page = (props: { params: Promise<Record<string, string>>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) => Promise<ReactElement> | ReactElement
const DOSSIER_PAGE = DossierPage as unknown as Page
const POINTER_PAGE = PointerPage as unknown as Page
const PUBMED_ATTRIBUTION = LICENCES_BY_SOURCE.pubmed_record.attribution
const HELD_OUT = ((JSON.parse(readFileSync(new URL("../lib/recorded/gate-b-v3-blocked.json", import.meta.url), "utf8")) as Obj).cases as Obj[]).find((c) => c.partition === "held_out")!
const exportRows = async (runId: string) => Number((await store.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM dossier_exports WHERE run_id = $1`, [runId])).rows[0].n)
const NO_CONTRARY = "no contrary evidence found in the searches below: not evidence of safety"
const isNotFound = (e: unknown) => /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(String((e as Obj)?.digest ?? (e as Obj)?.message ?? ""))
const renders = (id: string, rule: RegExp) => (e: unknown) => isKind("invalid")(e) && (assert.ok((e as Error).message.includes(id), `names ${id}: ${(e as Error).message}`), assert.match((e as Error).message, rule), true)

let network: NetworkBlock
let store: Store
let ra: RaWorld
let raExport: ExportedV2
let donor: DonorWorld
let donorExport: ExportedV2
let rejected: { runId: string; transferId: string }
let rejectedExport: ExportedV2

before(async () => {
  network = blockNetwork()
  store = await pgliteStore()
  setDb(store.db)
  ra = await raWorld(store.db)
  raExport = await exportV2(store.db, ra.runId, { asOfSeq: 1 })
  donor = await donorWorld(store.db)
  donorExport = await exportV2(store.db, donor.runId)
  rejected = await rejectedWorld(store.db)
  rejectedExport = await exportV2(store.db, rejected.runId)
})
after(async () => {
  setDb(null)
  setAuthResolver(null)
  await store.close()
  network.restore()
  assert.equal(network.calls(), 0, "render and pointer make no fetch in the whole file")
})
beforeEach(() => setAuthResolver(async () => ({ isAuthenticated: true, userId: OWNER })))
afterEach(() => setAuthResolver(null))

const clone = (e: ExportedV2) => structuredClone(e.dossier) as Obj
const edgesOf = (d: Obj, reviewId: string) => (d.edges as Obj[]).filter((e) => e.review_id === reviewId)
const edgeWhere = (d: Obj, reviewId: string, pick: (edge: Obj) => boolean) => {
  const found = edgesOf(d, reviewId).find((e) => pick(e.edge))
  assert.ok(found, "setup: the review has such an edge")
  return found
}
const teriReview = () => ra.reviews[TERI].reviewId
const supportEdge = (d: Obj) => edgeWhere(d, teriReview(), (e) => e.stance === "supports")
const matrixEdge = (d: Obj) => edgeWhere(d, teriReview(), (e) => e.pointer.kind === "candidate_field" && e.pointer.path.join(".") === "matrix.rank_among_candidates")

describe("checkRender: the stored exports pass", () => {
  it("the RA run, the donor run with its transfer and the rejected transfer each pass the render check", () => {
    for (const e of [raExport, donorExport, rejectedExport]) checkRender(e.dossier as DossierV2)
  })
})

describe("checkRender: each rule alone, naming the id", () => {
  it("an edge whose value differs from the carried record's", () => {
    const d = clone(raExport)
    const e = matrixEdge(d)
    e.edge.value = e.edge.value + 1
    assert.throws(() => checkRender(d as DossierV2), renders(e.edge_id, /render: edge \S+: value differs from the carried record's/))
  })

  it("a carried record changed under its edge (the candidate row's MATRIX rank)", () => {
    const d = clone(raExport)
    const e = matrixEdge(d)
    const c = (d.candidates as Obj[]).find((x) => x.candidate_id === ra.ids[TERI])!
    c.row.matrix.rank_among_candidates += 1
    assert.throws(() => checkRender(d as DossierV2), renders(e.edge_id, /value differs/))
  })

  it("a passage text that is not the text its trace hashed", () => {
    const d = clone(raExport)
    const t = (d.literature_traces as Obj[]).find((x) => x.trace_id === ra.traceIds[TERI].support)!
    const p = (t.passages as Obj[]).find((x) => x.pmid === "28724365" && x.passage_index === 1)!
    p.text = `${p.text} crafted`
    assert.throws(() => checkRender(d as DossierV2), renders(`${t.trace_id}:28724365:1`, /render: passage \S+: text differs from its sha256/))
  })

  it("independent_observations that are not re-derived from the newest review's edges", () => {
    const d = clone(raExport)
    const c = (d.candidates as Obj[]).find((x) => x.candidate_id === ra.ids[TERI])!
    c.support.independent_observations = 2
    assert.throws(() => checkRender(d as DossierV2), renders(ra.ids[TERI], /render: candidate \S+: independent_observations not re-derived/))
  })

  it("a review whose proposal is not proposeVerdict's over its edges", () => {
    const d = clone(raExport)
    const r = (d.dossier_reviews as Obj[]).find((x) => x.review_id === teriReview())!
    r.review.proposal = { verdict: "investigate", rule: 3, reasons: ["crafted: 1 independent supporting study"] }
    assert.throws(() => checkRender(d as DossierV2), renders(teriReview(), /render: review \S+: .*proposal/))
  })

  for (const side of ["support", "counter"] as const) {
    it(`a transfer whose ${side} edge is not its review's strongest`, () => {
      const d = clone(donorExport)
      const t = (d.transfers as Obj[])[0]
      const strongest = (d.edges as Obj[]).find((e) => e.edge_id === t.transfer[side].edge_id)!
      const other = edgesOf(d, strongest.review_id).find((e) => e.edge_id !== t.transfer.support.edge_id && e.edge_id !== t.transfer.counter.edge_id)!
      t.transfer[side].edge_id = other.edge_id
      assert.throws(() => checkRender(d as DossierV2), renders(donor.transferId, new RegExp(`render: transfer \\S+: ${side} edge is not its review's strongest`)))
    })
  }

  it("unknown ids: a decision citing an edge the body does not carry, an edge of an uncarried review, a pointer to an uncarried record", () => {
    const missing = "00000000-0000-4000-8000-00000000c4c4"
    const cites = clone(raExport)
    ;(cites.entries as Obj[])[0].entry.cites.edge_ids = [missing]
    assert.throws(() => checkRender(cites as DossierV2), renders(ra.decisionId, /render: entry \S+: edge \S+ is not an edge of its review/))
    const review = clone(raExport)
    const e1 = matrixEdge(review)
    e1.review_id = missing
    assert.throws(() => checkRender(review as DossierV2), renders(e1.edge_id, /render: edge \S+: review not carried/))
    const record = clone(raExport)
    const e2 = supportEdge(record)
    e2.edge.pointer.record_id = missing
    assert.throws(() => checkRender(record as DossierV2), renders(e2.edge_id, /render: edge \S+: (record|passage) not carried/))
  })

  it("an edge pointing at another candidate's carried record (Teriflunomide's trial edge at Thalidomide's search)", () => {
    const d = clone(raExport)
    const e = edgeWhere(d, teriReview(), (x) => x.pointer.kind === "trial_field")
    e.edge.pointer.record_id = ra.searchIds[THAL]
    assert.throws(() => checkRender(d as DossierV2), renders(e.edge_id, /render: edge \S+: record of another candidate/))
  })

  it("a decision citing a claim that is not a claim of its candidate", () => {
    const d = clone(raExport)
    const claim = "00000000-0000-4000-8000-00000000c1a1"
    ;(d.entries as Obj[])[0].entry.cites.claim_ids = [claim]
    assert.throws(() => checkRender(d as DossierV2), renders(ra.decisionId, new RegExp(`render: entry \\S+: claim ${claim} is not a claim of its candidate`)))
  })
})

describe("resolvePointer", () => {
  it("a passage: trace, PMID, passage index, text, licence and its source's attribution", () => {
    const e = supportEdge(raExport.dossier)
    assert.deepEqual(resolvePointer(raExport.dossier as DossierV2, e.edge_id), {
      kind: "passage",
      traceId: ra.traceIds[TERI].support,
      pmid: "28724365",
      passageIndex: 1,
      text: passageText("28724365", 1),
      licence: "PMC:CC BY",
      attribution: PUBMED_ATTRIBUTION,
    })
  })

  it("a passage under a rights policy without its licence: text null, licence and attribution kept", async () => {
    const narrow = await exportV2(store.db, ra.runId, { asOfSeq: 1, rights: { licences: NO_CC_BY } })
    const e = supportEdge(narrow.dossier)
    assert.deepEqual(resolvePointer(narrow.dossier as DossierV2, e.edge_id), {
      kind: "passage",
      traceId: ra.traceIds[TERI].support,
      pmid: "28724365",
      passageIndex: 1,
      text: null,
      licence: "PMC:CC BY",
      attribution: PUBMED_ATTRIBUTION,
    })
  })

  it("fields: candidate, trial search, overlap and transfer, each with its path and the carried record's value", () => {
    const d = raExport.dossier
    const m = matrixEdge(d)
    assert.deepEqual(resolvePointer(d as DossierV2, m.edge_id), { kind: "field", record: "candidate", recordId: ra.ids[TERI], path: ["matrix", "rank_among_candidates"], value: 3 })

    const trial = edgeWhere(d, teriReview(), (e) => e.pointer.kind === "trial_field")
    const search = (d.trial_searches as Obj[]).find((t) => t.search_id === ra.searchIds[TERI])!
    assert.deepEqual(resolvePointer(d as DossierV2, trial.edge_id), { kind: "field", record: "trial_search", recordId: ra.searchIds[TERI], path: trial.edge.pointer.path, value: at(search.search, trial.edge.pointer.path) })

    const ov = edgeWhere(d, ra.reviews[THAL].reviewId, (e) => e.pointer.kind === "overlap_field")
    const record = (d.overlap_records as Obj[])[0].record
    const value = at(record, ov.edge.pointer.path)
    assert.notEqual(value, undefined)
    assert.deepEqual(resolvePointer(d as DossierV2, ov.edge_id), { kind: "field", record: "overlap", recordId: ra.overlapId, path: ov.edge.pointer.path, value })

    const known = edgeWhere(donorExport.dossier, donor.secondReviewId, (e) => e.pointer.kind === "profile_field" && e.relation === "known_for")
    assert.deepEqual(resolvePointer(donorExport.dossier as DossierV2, known.edge_id), {
      kind: "field",
      record: "transfer",
      recordId: donor.transferId,
      path: ["card", "donor_drugs"],
      value: cardAt(comparison(P932), 1).donor_drugs,
    })
  })

  it("an edge the body does not carry: null", () => {
    assert.equal(resolvePointer(raExport.dossier as DossierV2, "00000000-0000-4000-8000-00000000c4c4"), null)
  })
})

// ---------- the revision page ----------

const page = async (runId: string, revision: number) => renderToStaticMarkup(await DOSSIER_PAGE({ params: Promise.resolve({ id: runId, revision: String(revision) }) }))
/** The smallest block holding the drug's name and the per-dossier headings: that candidate's dossier. */
const dossierOf = (html: string, drugName: string) => {
  const block = smallest(html, [esc(drugName), "Why retrieved", "Next check"])
  assert.ok(block, `a dossier block for ${drugName}`)
  return block.html
}
const reviewOf = (ec: string) => ra.reviews[ec].review

describe("the revision page renders revision 2 (every contract section)", () => {
  let html: string
  let text: string
  before(async () => {
    setAuthResolver(async () => ({ isAuthenticated: true, userId: OWNER }))
    html = await page(ra.runId, raExport.revision)
    text = textOf(html)
  })

  it("the lead line: candidate and form, exact disease, proposed effect and endpoint; a locked decision's values replace them", () => {
    const teri = textOf(dossierOf(html, "Teriflunomide"))
    for (const s of ["Teriflunomide", "EC:01600", "MONDO:0008383", "Rheumatoid arthritis", "the candidate table names the curated drug, not a salt, prodrug or formulation"]) assert.ok(teri.includes(s), s)
    assert.ok(teri.includes("the cited label passages state no endpoint"), "the locked decision's endpoint")
    const thal = textOf(dossierOf(html, "Thalidomide"))
    assert.ok(thal.includes("no confirmed passage names an endpoint"), "unlocked: not_reported")
    assert.ok(thal.includes("unknown"), "unlocked: proposed effect unknown")
  })

  it("why retrieved: each source's rank, the shared lineage named", () => {
    const thal = textOf(dossierOf(html, "Thalidomide"))
    assert.ok(thal.includes("Why retrieved"))
    const overlap = edgeWhere(raExport.dossier, ra.reviews[THAL].reviewId, (e) => e.pointer.kind === "overlap_field")
    for (const v of ["7", "36", String(overlap.edge.value)]) assert.match(thal, new RegExp(`\\b${v}\\b`), `rank ${v}`)
    assert.match(text, /retrieval reasons sharing graph lineage/i)
  })

  it("support and the strongest applicable contradiction side by side; none found says so", () => {
    const teri = dossierOf(html, "Teriflunomide")
    const pair = smallest(teri, ["Strongest applicable contradiction", "28724365", "34721377"])
    assert.ok(pair && textOf(pair.html).includes("Support"), "one block holds support and the contradiction")
    assert.ok(!textOf(pair.html).includes("Next check"), "the pair is its own block")
    assert.ok(textOf(dossierOf(html, "Interferon alfa")).includes(NO_CONTRARY))
  })

  it("benefit and harm in the same study; independent studies counted in studies", () => {
    const thal = textOf(dossierOf(html, "Thalidomide"))
    assert.match(thal, /Benefit and harm in the same study[\s\S]*28724365/)
    assert.ok(textOf(dossierOf(html, "Teriflunomide")).includes("Independent supporting studies: 1"))
    assert.ok(textOf(dossierOf(html, "Interferon alfa")).includes("Independent supporting studies: 0"))
  })

  it("unknowns: unread records by PMID and state, absent target and tissue", () => {
    const thal = textOf(dossierOf(html, "Thalidomide"))
    assert.ok(thal.includes("Unknowns"))
    assert.match(thal, /PMID 34721377[\s\S]{0,40}not_in_pmc/)
    for (const s of ["no_source: mechanism is 011", "no_source: exposure and tissue are 012"]) assert.ok(thal.includes(s), s)
  })

  it("the next check of each dossier", () => {
    for (const [ec, name] of [[TERI, "Teriflunomide"], [THAL, "Thalidomide"], [INTERFERON, "Interferon alfa"]]) {
      assert.ok(textOf(dossierOf(html, name)).includes(reviewOf(ec).next_check.text), `${name}: ${reviewOf(ec).next_check.text}`)
    }
  })

  it("the proposal (verdict, rule, reasons, rule hashes) and the locked v2 decision with its cited review and edges and the override reason", () => {
    const block = dossierOf(html, "Teriflunomide")
    const teri = textOf(block)
    const r = reviewOf(TERI)
    assert.ok(teri.includes("Proposal") && teri.includes("set_aside") && teri.includes("rule 1"))
    for (const reason of r.proposal.reasons as string[]) assert.ok(teri.includes(reason), reason)
    for (const h of Object.values(r.rules) as string[]) assert.ok(teri.includes(h), `rule hash ${h}`)
    assert.ok(teri.includes("Locked decision"))
    assert.match(teri, /Override reason:[\s\S]*the contrary study measured gut bacteria, not a clinical outcome/)
    assert.ok(block.includes(ra.reviews[TERI].reviewId), "the cited review")
    assert.ok(block.includes(`/research-center/runs/${ra.runId}/pointer/${ra.reviews[TERI].edgeIds[0]}?revision=${raExport.revision}`), "the cited edge links to its pointer")
  })

  it("unavailable sources with their status words: status check failed, query_refused, failed: <step>", () => {
    const peg = textOf(dossierOf(html, PEG_NAME))
    assert.ok(peg.includes("Unavailable sources"))
    assert.ok(peg.includes("status check failed"), "halt_failed reads status check failed")
    assert.ok(peg.includes("query_refused"))
    assert.ok(textOf(dossierOf(html, "Interferon alfa")).includes("failed: trials-0"))
  })

  it("partial coverage at a source's own cap: researched N of M records", () => {
    assert.ok(textOf(dossierOf(html, "Thalidomide")).includes("researched 5 of 57 records"))
  })

  it("the not-selected list with ranks and reasons", () => {
    const block = smallest(html, ["Not selected", "dossier_cap"])
    assert.ok(block)
    assert.match(textOf(block.html), /rank 9/)
    assert.ok(textOf(block.html).includes(MESAL), "the not-selected candidate is named")
  })

  it("every carried edge links to the pointer route of this revision", () => {
    for (const e of raExport.dossier.edges as Obj[]) assert.ok(html.includes(`/research-center/runs/${ra.runId}/pointer/${e.edge_id}?revision=${raExport.revision}`), e.edge_id)
  })
})

describe("the revision page: the transfer", () => {
  it("observations in the donor apart from the prediction block, which holds no observation", async () => {
    const html = await page(donor.runId, donorExport.revision)
    const prediction = smallest(html, ['data-section="prediction"'])
    assert.ok(prediction, "a prediction section")
    const p = textOf(prediction.html)
    assert.ok(p.includes("Prediction (computed, not an observation)"))
    for (const s of [SUPPORT.population, COUNTER.population, SUPPORT.endpoint]) assert.ok(!p.includes(s), `no observation in the prediction block: ${s}`)
    const observations = smallest(html, ["Observations in the donor", esc(SUPPORT.population), esc(COUNTER.population)])
    assert.ok(observations, "both observations sit under Observations in the donor")
    assert.ok(!observations.html.includes('data-section="prediction"'), "the prediction block is apart from the observations")
  })

  it("a rejected transfer shows its rejection and reason and offers no drug", async () => {
    const html = await page(rejected.runId, rejectedExport.revision)
    const text = textOf(html)
    assert.ok(text.includes("Rejected: no_donor_drug: crafted: no_donor_drug"))
    assert.doesNotMatch(text, /EC:\d/, "no drug anywhere on the page")
  })
})

describe("a body that fails the render check: an error block, never a partial view", () => {
  it("an edge value edited: only the alert section, no dossier section", () => {
    const d = clone(raExport)
    matrixEdge(d).edge.value = 999
    const html = renderToStaticMarkup(createElement(DossierV2View, { runId: ra.runId, dossier: d as DossierV2 }))
    assert.ok(html.includes("data-render-error") && html.includes('role="alert"'))
    assert.ok(textOf(html).includes("Render check failed:"))
    for (const s of ["Why retrieved", "Locked decision", "Proposal", "Teriflunomide", "Not selected"]) assert.ok(!textOf(html).includes(s), `no ${s}`)
    assert.equal(html.match(/<section\b/g)?.length, 1, "one section")
  })
})

// ---------- the pointer route ----------

const pointer = async (runId: string, edgeId: string, revision?: string) =>
  renderToStaticMarkup(await POINTER_PAGE({ params: Promise.resolve({ id: runId, edgeId }), searchParams: Promise.resolve(revision === undefined ? {} : { revision }) }))

describe("the pointer route", () => {
  it("a passage: trace, PMID, passage index, text, licence, attribution", async () => {
    const e = supportEdge(raExport.dossier)
    const text = textOf(await pointer(ra.runId, e.edge_id, String(raExport.revision)))
    for (const s of [ra.traceIds[TERI].support!, "28724365", "Passage index", passageText("28724365", 1).replace(/\s+/g, " ").trim(), "PMC:CC BY", PUBMED_ATTRIBUTION]) assert.ok(text.includes(s), s.slice(0, 60))
  })

  it("a passage under a policy without its licence: the omission reason, not the text", async () => {
    const narrow = await exportV2(store.db, ra.runId, { asOfSeq: 1, rights: { licences: NO_CC_BY } })
    const text = textOf(await pointer(ra.runId, supportEdge(narrow.dossier).edge_id, String(narrow.revision)))
    assert.ok(text.includes("Passage not shown: licence_not_in_rights_policy: PMC:CC BY"))
    assert.ok(!text.includes(passageText("28724365", 1).replace(/\s+/g, " ").trim()))
  })

  it("a trial field: record kind, id, NCT id, JSON path and value", async () => {
    const e = edgeWhere(raExport.dossier, teriReview(), (x) => x.pointer.kind === "trial_field")
    const search = (raExport.dossier.trial_searches as Obj[]).find((t) => t.search_id === ra.searchIds[TERI])!
    const html = await pointer(ra.runId, e.edge_id, String(raExport.revision))
    const text = textOf(html)
    const nct = /study:nct:(NCT\d{8})/.exec(e.edge.to)?.[1]
    assert.ok(nct, "setup: a registered_in edge names its study")
    assert.match(text, /trial.search/)
    for (const s of [ra.searchIds[TERI]!, "NCT id", nct, JSON.stringify(e.edge.pointer.path), JSON.stringify(at(search.search, e.edge.pointer.path))]) {
      assert.ok(text.includes(s), s)
    }
  })

  it("a candidate field: record kind, id, JSON path and value; no NCT id", async () => {
    const e = matrixEdge(raExport.dossier)
    const text = textOf(await pointer(ra.runId, e.edge_id, String(raExport.revision)))
    for (const s of ["candidate", ra.ids[TERI], JSON.stringify(["matrix", "rank_among_candidates"])]) assert.ok(text.includes(s), s)
    assert.ok(!text.includes("NCT id"))
  })

  it("404: an edge drawn after the revision, a missing or malformed revision, a revision 1, another user's run", async () => {
    const seeded = await seedEvidence(store.db, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, seeded.runId, OPTIONS))
    await refreshReview(store.db, OWNER, seeded.runId, seeded.candidateId)
    const first = await exportV2(store.db, seeded.runId)
    await saveSpecTrace(store.db, seeded.runId, seeded.candidateId, TERI, "support", { entails: ["28724365", "31885755"] })
    const later = (await refreshReview(store.db, OWNER, seeded.runId, seeded.candidateId))!
    const fresh = later.edgeIds.find((id) => !(first.dossier.edges as Obj[]).some((e) => e.edge_id === id))!
    assert.ok(fresh, "setup: the new review draws an edge the revision does not carry")
    await assert.rejects(pointer(seeded.runId, fresh, String(first.revision)), isNotFound)
    const carried = (first.dossier.edges as Obj[])[0].edge_id
    await assert.rejects(pointer(seeded.runId, carried), isNotFound)
    await assert.rejects(pointer(seeded.runId, carried, "x1"), isNotFound)
    await assert.rejects(pointer(seeded.runId, carried, String(first.revision + 9)), isNotFound)
    await assert.rejects(pointer(ra.runId, carried, String(raExport.revision)), isNotFound, "another run's edge")

    const s009 = await seed009Run(store.db)
    await lock(store.db, OWNER, s009.runId, s009.candidateId, decisionEntry(s009, DECISION_POLICY_SHA256))
    const r1 = (await exportDossier(store.db, OWNER, s009.runId, exportOptions({ asOfSeq: 1 })))!
    await assert.rejects(pointer(s009.runId, carried, String(r1.revision)), isNotFound, "a revision 1")

    setAuthResolver(async () => ({ isAuthenticated: true, userId: OTHER }))
    await assert.rejects(pointer(seeded.runId, carried, String(first.revision)), isNotFound, "another user's run")
  })
})


// ---------- the export action (viewing = exporting, D5) ----------

describe("POST /api/runs/{id}/dossier: export the head as revision 2", () => {
  const post = (id: string) => POST(new Request(`http://localhost/api/runs/${id}/dossier`, { method: "POST" }), { params: Promise.resolve({ id }) })

  it("the head under every redistributable licence is the stored revision of those pins: the same export, no new row", async () => {
    const before = await exportRows(ra.runId)
    const res = await post(ra.runId)
    assert.equal(res.status, 200)
    const body = (await res.json()) as Obj
    assert.deepEqual([body.exportId, body.revision, body.bodySha256, body.asOfSeq], [raExport.exportId, raExport.revision, raExport.bodySha256, 1])
    assert.equal(await exportRows(ra.runId), before)
  })

  it("another user's run: 404; a held-out disease: 403 held_out_disease; nothing written", async () => {
    setAuthResolver(async () => ({ isAuthenticated: true, userId: OTHER }))
    assert.equal((await post(ra.runId)).status, 404)
    setAuthResolver(async () => ({ isAuthenticated: true, userId: OWNER }))
    const runId = await runWithResult(store.db, (r) => void (r.disease.mondo_id = r.txgnn.node.member_mondo_ids[0] = HELD_OUT.case_id))
    const res = await post(runId)
    assert.equal(res.status, 403)
    assert.equal(((await res.json()) as Obj).error, "held_out_disease")
    assert.equal(await exportRows(runId), 0)
  })
})

// ---------- review round (science fix list S-F1..S-F8, correctness C-F1, C-F2; surviving mutations) ----------

/** The candidate section whose lead line (h3) names `name`. */
const sectionOf = (html: string, name: string) => {
  const s = smallest(html, [`${esc(name)} (EC:`], (e) => e.tag === "section" && /^<section[^>]*>\s*<h3/.test(e.html))
  assert.ok(s, `a candidate section for ${name}`)
  return s.html
}
/** The text of every `<dd>` labelled exactly `label` in `scope`. */
const rowsOf = (scope: string, label: string) => rows(scope, new RegExp(`^${label}$`))
const boxOf = (scope: string, heading: string) => {
  const b = smallest(scope, [`>${heading}<`], (e) => e.tag === "div")
  assert.ok(b, `a box headed ${heading}`)
  return b.html
}
const listUnder = (scope: string, heading: string) => {
  const s = smallest(scope, [`>${heading}<`], (e) => e.tag === "section")
  assert.ok(s, `a section headed ${heading}`)
  return [...s.html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1]))
}
const href = (runId: string, edgeId: string, revision: number) => `/research-center/runs/${runId}/pointer/${edgeId}?revision=${revision}`
const COVERAGE = RA_RAW.result.coverage.candidates as Obj

describe("review round: why retrieved, stop words, support caveat (S-F1, S-F2, S-F3)", () => {
  let html: string
  before(async () => {
    setAuthResolver(async () => ({ isAuthenticated: true, userId: OWNER }))
    html = await page(ra.runId, raExport.revision)
  })

  it("S-F1 / M2: MATRIX's population is the stage 1 table it ranked (both + matrix_only), never the saved rows", () => {
    const why = listUnder(sectionOf(html, "Teriflunomide"), "Why retrieved").find((l) => l.startsWith("matrix.rank_among_candidates"))!
    assert.ok(why.includes(String(COVERAGE.both + COVERAGE.matrix_only)), why)
    assert.ok(!/among 5 eligible/.test(why), why)
  })

  it("S-F1 / M14: TxGNN's population (both + txgnn_only), labelled exploratory", () => {
    const why = listUnder(sectionOf(html, "Teriflunomide"), "Why retrieved").find((l) => l.startsWith("txgnn.rank_among_candidates"))!
    assert.ok(why.includes(String(COVERAGE.both + COVERAGE.txgnn_only)), why)
    assert.ok(why.includes("exploratory"), why)
  })

  it("S-F2: a halt read that failed reads 'status check failed' in every string of the dossier (unknowns, proposal, coverage)", () => {
    const peg = sectionOf(html, PEG_NAME)
    assert.ok(!textOf(peg).includes("halt_failed"), textOf(peg).match(/.{60}halt_failed.{20}/)?.[0])
    for (const label of ["Proposal", "Coverage"]) assert.ok(rowsOf(peg, label)[0].includes("status check failed"), label)
    assert.ok(listUnder(peg, "Unknowns").some((u) => u.includes("status check failed")))
  })

  for (const where of ["page1", "last"] as const) {
    it(`S-F2: a carried trial search stopped by a failed halt read (${where === "page1" ? "page 1 not requested" : "the last study request"}) reads 'status check failed', never 'trials: stopped'`, async () => {
      const w = await trialsWorld(store.db, haltFailedTrials(drugOf(TERI), where))
      const e = await exportV2(store.db, w.runId)
      const sec = sectionOf(await page(w.runId, e.revision), "Teriflunomide")
      const unavailable = listUnder(sec, "Unavailable sources")
      assert.ok(unavailable.some((u) => u.startsWith("trials") && u.includes("status check failed")), JSON.stringify(unavailable))
      assert.ok(!unavailable.some((u) => /^trials: stopped\b/.test(u)), JSON.stringify(unavailable))
      assert.ok(!textOf(sec).includes("halt_failed"))
    })
  }

  it("S-F3: a support search that never ran is named in the support box, never a bare 'none confirmed'", () => {
    const box = textOf(boxOf(sectionOf(html, PEG_NAME), "Support"))
    assert.ok(box.includes("query_refused"), box)
    assert.notEqual(box, "Support none confirmed")
  })
})

describe("review round: selection, decisions and reviews (S-F4, S-F5, S-F7, M1, M17-M20)", () => {
  it("S-F4: a selected candidate with no review in this revision is listed by drug name", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI, THAL])
    await addEvidence(store.db, runId, ids[TERI], { ec: TERI, support: { entails: [] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    await refreshReview(store.db, OWNER, runId, ids[TERI])
    const html = await page(runId, (await exportV2(store.db, runId)).revision)
    const item = smallest(html, ["Thalidomide", "no review in this revision"])
    assert.ok(item, "Thalidomide is listed with no review in this revision")
    assert.ok(!item.html.includes("Why retrieved"))
  })

  it("S-F5: an override prints its reason once and names the cited review's proposal (verdict, rule)", async () => {
    const sec = sectionOf(await page(ra.runId, raExport.revision), "Teriflunomide")
    const reason = "the contrary study measured gut bacteria, not a clinical outcome"
    assert.equal(textOf(sec).split(reason).length - 1, 1, "the reason once")
    const decision = textOf(smallest(sec, [">Locked decision<"], (e) => e.tag === "section")!.html)
    assert.match(decision, /Override[^]*set_aside[^]*rule 1/)
  })

  it("S-F5, M17, M18: a lock citing an older review names that review's proposal; the boxes come from the newest review's edges", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI])
    await addEvidence(store.db, runId, ids[TERI], { ec: TERI, support: { entails: ["28724365"] }, contrary: { entails: ["34721377"] } })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const first = (await refreshReview(store.db, OWNER, runId, ids[TERI]))!
    await lockV2(store.db, runId, ids[TERI], TERI, first, "investigate", OVERRIDE)
    await saveSpecTrace(store.db, runId, ids[TERI], TERI, "support", { entails: ["28724365", "31885755"] })
    const second = (await refreshReview(store.db, OWNER, runId, ids[TERI]))!
    const read = (await getDossierRun(store.db, OWNER, runId))!
    const reviewOf = (id: string) => read.reviews.find((r: Obj) => r.reviewId === id)!.review
    assert.deepEqual([reviewOf(first.reviewId).proposal.verdict, reviewOf(second.reviewId).proposal.verdict], ["set_aside", "investigate"], "setup")
    const e = await exportV2(store.db, runId, { asOfSeq: 1 })
    const sec = sectionOf(await page(runId, e.revision), "Teriflunomide")
    assert.ok(textOf(sec).includes("Review 2 of 2"), "M18")
    const decision = textOf(smallest(sec, [">Locked decision<"], (x) => x.tag === "section")!.html)
    assert.match(decision, /Override[^]*set_aside[^]*rule 1/, "the cited (first) review's proposal")
    const strongest = reviewOf(second.reviewId).strongest as { support: number; contradiction: number }
    const support = boxOf(sec, "Support")
    const contra = boxOf(sec, "Strongest applicable contradiction")
    assert.ok(support.includes(href(runId, second.edgeIds[strongest.support], e.revision)), "M17: the newest review's strongest support")
    assert.ok(contra.includes(href(runId, second.edgeIds[strongest.contradiction], e.revision)), "M17: the newest review's strongest contradiction")
    for (const id of first.edgeIds) assert.ok(!support.includes(id) && !contra.includes(id), `M17: no edge of the first review (${id})`)
  })

  it("M1: a verdict equal to the cited review's proposal shows no override, even with an 'Override:' rationale", async () => {
    const { runId, ids } = await seedRun(store.db, [THAL])
    await addEvidence(store.db, runId, ids[THAL], { ec: THAL, support: { entails: ["28724365"] }, contrary: { entails: ["34721377"] } })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const r = (await refreshReview(store.db, OWNER, runId, ids[THAL]))!
    await lockV2(store.db, runId, ids[THAL], THAL, r, "set_aside", OVERRIDE)
    const sec = sectionOf(await page(runId, (await exportV2(store.db, runId, { asOfSeq: 1 })).revision), "Thalidomide")
    const decision = smallest(sec, [">Locked decision<"], (x) => x.tag === "section")!.html
    assert.deepEqual(rowsOf(decision, "Override"), [])
    assert.ok(!textOf(decision).includes("Override reason"))
  })

  it("S-F7: labels: independent supporting studies, the not-selected drug by name, the lead's endpoint slot, None. under an empty Omitted", async () => {
    const html = await page(ra.runId, raExport.revision)
    assert.ok(textOf(sectionOf(html, "Teriflunomide")).includes("Independent supporting studies: 1"))
    assert.ok(listUnder(html, "Not selected").some((l) => l.includes("Mesalazine") && l.includes("rank 9")))
    const lead = textOf(smallest(sectionOf(html, "Thalidomide"), ["<h3"], (e) => e.tag === "h3")!.html)
    assert.match(lead, /endpoint: /, lead)
    const omitted = smallest(await page(donor.runId, donorExport.revision), [">Omitted<"], (e) => e.tag === "section")!
    assert.ok(textOf(omitted.html).includes("None."))
  })

  it("M19: the review's edge list shows each edge's stance", async () => {
    const sec = sectionOf(await page(ra.runId, raExport.revision), "Teriflunomide")
    const list = smallest(sec, [">Edges of this review<"], (e) => e.tag === "section")!.html
    const item = (id: string) => textOf(smallest(list, [href(ra.runId, id, raExport.revision)], (e) => e.tag === "li")!.html)
    assert.ok(item(supportEdge(raExport.dossier).edge_id).includes("supports"))
    const contra = edgeWhere(raExport.dossier, teriReview(), (e) => e.stance === "contradicts")
    assert.ok(item(contra.edge_id).includes("contradicts"))
  })

  it("M20, M13, M10: decided by; the exposure unknown; every coverage reason", async () => {
    const html = await page(ra.runId, raExport.revision)
    const teri = sectionOf(html, "Teriflunomide")
    assert.deepEqual(rowsOf(teri, "Decided by"), [DECISION.entry.decided_by.value])
    assert.ok(listUnder(teri, "Unknowns").some((u) => u.includes("exposure of the target tissue to the drug is not assessed: 012")))
    const coverage = rowsOf(sectionOf(html, "Thalidomide"), "Coverage")[0]
    for (const r of ra.reviews[THAL].review.coverage.reasons as string[]) assert.ok(coverage.includes(r), r)
  })

  it("M4: the partial-coverage list names only the sources that stopped at their own cap", async () => {
    const thal = sectionOf(await page(ra.runId, raExport.revision), "Thalidomide")
    assert.deepEqual(listUnder(thal, "Partial coverage"), ["trials: researched 3 of 21 records", "support: researched 5 of 57 records"])
  })

  it("M15: the header counts the omitted passages", async () => {
    const narrow = await exportV2(store.db, ra.runId, { asOfSeq: 1, rights: { licences: NO_CC_BY } })
    const n = narrow.dossier.counts.passages_omitted
    assert.ok(n > 0, "setup")
    assert.ok(rowsOf(await page(ra.runId, narrow.revision), "Counts")[0].includes(`${n} omitted`))
  })
})

describe("review round: sources and terms (S-F6)", () => {
  it("the revision page shows every carried record's attribution in one block", async () => {
    const block = smallest(await page(ra.runId, raExport.revision), ["Sources and terms"], (e) => e.tag === "section")
    assert.ok(block, "a Sources and terms section")
    const want = new Set<string>([
      ...(raExport.dossier.trial_searches as Obj[]).map((t) => t.search.terms.attribution as string),
      ...(raExport.dossier.literature_traces as Obj[]).flatMap((t) => (t.trace.terms as Obj[]).map((x) => x.attribution as string)),
    ])
    assert.ok(want.size >= 2, "setup")
    for (const a of want) assert.ok(textOf(block.html).includes(a), a.slice(0, 60))
  })

  it("a trial-search pointer page shows ClinicalTrials.gov's attribution", async () => {
    const e = edgeWhere(raExport.dossier, teriReview(), (x) => x.pointer.kind === "trial_field")
    const search = (raExport.dossier.trial_searches as Obj[]).find((t) => t.search_id === ra.searchIds[TERI])!
    assert.ok(textOf(await pointer(ra.runId, e.edge_id, String(raExport.revision))).includes(search.search.terms.attribution))
  })
})

describe("review round: the transfer (S-F8, C-F2, M5-M7)", () => {
  const transferOf = (d: Obj) => (d.transfers as Obj[])[0].transfer
  const throwsForTransfer = (d: Obj) => assert.throws(() => checkRender(d as DossierV2), renders(donor.transferId, /render: transfer \S+: /))

  it("C-F2: a support edge from another review of the donor candidate (its strongest there) is refused", () => {
    const d = clone(donorExport)
    const second = (d.dossier_reviews as Obj[]).find((r) => r.review_id === donor.secondReviewId)!
    const edge = edgesOf(d, donor.secondReviewId).sort((a, b) => a.ordinal - b.ordinal)[second.review.strongest.support]
    assert.ok(edge && edge.edge_id !== transferOf(d).support.edge_id, "setup: the second review draws its own strongest support")
    transferOf(d).support.edge_id = edge.edge_id
    throwsForTransfer(d)
  })

  it("C-F2: a donor endpoint basis the body does not carry is refused", () => {
    const d = clone(donorExport)
    transferOf(d).donor_endpoint.basis = "00000000-0000-4000-8000-00000000ba5e"
    throwsForTransfer(d)
  })

  it("C-F2: a donor endpoint basis from another review is refused", () => {
    const d = clone(donorExport)
    transferOf(d).donor_endpoint.basis = edgesOf(d, donor.secondReviewId)[0].edge_id
    throwsForTransfer(d)
  })

  it("S-F8, M7: the donor endpoint shows its kind and reason and links its basis edge", async () => {
    const html = await page(donor.runId, donorExport.revision)
    const row = [...html.matchAll(/<dt\b[^>]*>Donor endpoint<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => m[1])
    assert.equal(row.length, 1)
    assert.ok(row[0].includes(href(donor.runId, donor.basisEdgeId, donorExport.revision)), "the basis links to its pointer")
    const t = transferOf(donorExport.dossier)
    assert.ok(textOf(row[0]).includes(t.donor_endpoint.kind) && textOf(row[0]).includes(t.donor_endpoint.reason))
  })

  it("M5, M6: the missing link and what would change the decision", async () => {
    const text = textOf(await page(donor.runId, donorExport.revision))
    const t = transferOf(donorExport.dossier)
    for (const s of [t.missing_link.kind, t.missing_link.text, t.decision.what_would_change]) assert.ok(text.includes(s), s)
  })
})

describe("review round: checkRender ids (M11/m9, M12/m8, m10) and resolvePointer (m17)", () => {
  it("M11: a v2 decision citing another candidate's review", () => {
    const d = clone(raExport)
    ;(d.entries as Obj[])[0].entry.cites.review_id = ra.reviews[THAL].reviewId
    assert.throws(() => checkRender(d as DossierV2), renders(ra.decisionId, /render: entry \S+: review \S+ is not a review of its candidate/))
  })

  it("M12: a v1 decision citing evidence that is not of its cited claims", async () => {
    const s = await seed009Run(store.db)
    const d1 = (await lock(store.db, OWNER, s.runId, s.candidateId, decisionEntry(s, DECISION_POLICY_SHA256)))!
    const d = (await exportV2(store.db, s.runId, { asOfSeq: 1 })).dossier
    checkRender(d as DossierV2)
    const edited = structuredClone(d)
    edited.entries[0].entry.cites.evidence_ids = [s.outcomeClaim.evidenceIds[0]]
    assert.throws(() => checkRender(edited as DossierV2), renders(d1.entryId, /render: entry \S+: evidence \S+ is not evidence of its cited claims/))
  })

  it("m10: a review whose candidate the body does not carry", () => {
    const d = clone(raExport)
    const reviewId = ra.reviews[PEG].reviewId
    d.edges = (d.edges as Obj[]).filter((e) => e.review_id !== reviewId)
    ;(d.dossier_reviews as Obj[]).find((r) => r.review_id === reviewId)!.candidate_id = "00000000-0000-4000-8000-00000000ca4d"
    assert.throws(() => checkRender(d as DossierV2), renders(reviewId, /render: review \S+: candidate not carried/))
  })

  it("m17: an edge id in upper case resolves as in lower case", () => {
    const e = supportEdge(raExport.dossier)
    assert.deepEqual(resolvePointer(raExport.dossier as DossierV2, e.edge_id.toUpperCase()), resolvePointer(raExport.dossier as DossierV2, e.edge_id))
    assert.notEqual(resolvePointer(raExport.dossier as DossierV2, e.edge_id.toUpperCase()), null)
  })
})

describe("review round: nothing the body carries is silently absent (C-F1)", () => {
  it("a 009-style run (v1 decision, claims, outcome, correction, no dossier run) as revision 2: candidate, decision, claims, outcome and correction", async () => {
    const s = await seed009Run(store.db)
    const d = (await lock(store.db, OWNER, s.runId, s.candidateId, decisionEntry(s, DECISION_POLICY_SHA256)))!
    await outcome(store.db, OWNER, s.runId, d.entryId, outcomeEntry(s))
    await correction(store.db, OWNER, s.runId, d.entryId, correctionEntry())
    const text = textOf(await page(s.runId, (await exportV2(store.db, s.runId, { asOfSeq: 3 })).revision))
    for (const x of ["Teriflunomide", DECISION.entry.statement, CLAIMS.claims[0].text, OUTCOME.entry.statement ?? OUTCOME.claim.text, OUTCOME.correction.entry.text]) {
      assert.ok(text.includes(x), String(x).slice(0, 60))
    }
  })

  it("a locked v2 decision with a later correction: the correction is shown", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI])
    await addEvidence(store.db, runId, ids[TERI], { ec: TERI, support: { entails: [] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const r = (await refreshReview(store.db, OWNER, runId, ids[TERI]))!
    const decisionId = await lockV2(store.db, runId, ids[TERI], TERI, r, "abstain", "crafted: the record holds retrieval ranks only")
    assert.ok(await correction(store.db, OWNER, runId, decisionId, correctionEntry()))
    const text = textOf(await page(runId, (await exportV2(store.db, runId, { asOfSeq: 2 })).revision))
    assert.ok(text.includes(OUTCOME.correction.entry.text))
    assert.ok(text.includes(OUTCOME.correction.entry.reason))
  })
})

describe("review round: the export action maps a moved head to 409 (m12)", () => {
  let n: Store
  before(async () => void (n = await neonStore()))
  after(async () => {
    setDb(store.db)
    await n.close()
  })

  it("an entry appended between the route's registry read and the export: 409, nothing written", async () => {
    const s = await seed009Run(n.db)
    const d = (await lock(n.db, OWNER, s.runId, s.candidateId, decisionEntry(s, DECISION_POLICY_SHA256)))!
    setDb(n.db)
    let seen = false
    let appended = false
    n.hook!.before = async (sql) => {
      if (appended) return
      if (!seen) {
        seen = /dossier_entries/i.test(sql)
        return
      }
      appended = true
      assert.ok(await outcome(n.db, OWNER, s.runId, d.entryId, outcomeEntry(s)))
    }
    try {
      const res = await POST(new Request(`http://localhost/api/runs/${s.runId}/dossier`, { method: "POST" }), { params: Promise.resolve({ id: s.runId }) })
      assert.ok(appended, "setup: the outcome was appended after the registry read")
      assert.equal(res.status, 409)
    } finally {
      n.hook!.before = null
      setDb(store.db)
    }
    assert.equal(Number((await n.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM dossier_exports WHERE run_id = $1`, [s.runId])).rows[0].n), 0)
  })
})
