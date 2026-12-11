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
import { refreshReview, startDossierRun } from "../lib/dossier-records"
import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import { LICENCES_BY_SOURCE } from "../lib/evidence-records"
import {
  OTHER,
  at,
  blockNetwork,
  decisionEntry,
  esc,
  exportOptions,
  isKind,
  lock,
  pgliteStore,
  seedRun as seed009Run,
  smallest,
  textOf,
  type NetworkBlock,
  type Obj,
  type Store,
} from "./_dossier"
import { INTERFERON, OPTIONS, OWNER, TERI, THAL, saveSpecTrace, seedEvidence } from "./_dossier-010c"
import { MESAL, NO_CC_BY, PEG_NAME, runWithResult, donorWorld, exportV2, raWorld, rejectedWorld, type DonorWorld, type ExportedV2, type RaWorld } from "./_export-010c4"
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
    assert.ok(textOf(dossierOf(html, "Teriflunomide")).includes("Independent studies: 1"))
    assert.ok(textOf(dossierOf(html, "Interferon alfa")).includes("Independent studies: 0"))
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
