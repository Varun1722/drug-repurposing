// The render-side checks of a schema revision 2 body (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md,
// 010c4, I1–I3): every id the page draws resolves inside the body, and every value it shows equals the value at its
// pointer in the carried record. Pure: the body is the only input, so the page renders what was exported or nothing.

import { canonicalJson, sha256 } from "./candidate-records"
import type { DossierV2 } from "./dossier-export"
import { DossierError } from "./dossier-registry"
import { independentSupport, reviewProblem, type DossierEdgeV1 } from "./dossier-run"
import { valueAt } from "./evidence-records"

type Edge = DossierV2["edges"][number]

const mismatch = (what: string, rule: string) => new DossierError("invalid", `render: ${what}: ${rule}`)

/** The body's records by id, built once per check. */
function indexOf(dossier: DossierV2) {
  return {
    candidates: new Map(dossier.candidates.map((c) => [c.candidate_id, c])),
    searches: new Map(dossier.trial_searches.map((t) => [t.search_id, t])),
    traces: new Map(dossier.literature_traces.map((t) => [t.trace_id, t])),
    overlaps: new Map(dossier.overlap_records.map((o) => [o.overlap_record_id, o])),
    reviews: new Map(dossier.dossier_reviews.map((v) => [v.review_id, v])),
    edges: new Map(dossier.edges.map((e) => [e.edge_id, e])),
    transfers: new Map(dossier.transfers.map((t) => [t.transfer_id, t])),
  }
}
type Index = ReturnType<typeof indexOf>

export type ResolvedPointer =
  | { kind: "passage"; traceId: string; pmid: string; passageIndex: number; text: string | null; licence: string; attribution: string }
  | { kind: "field"; record: "trial_search" | "candidate" | "overlap" | "transfer"; recordId: string; path: (string | number)[]; value: unknown }

/** The carried record an edge's pointer names and the candidate it belongs to (null: run-level), or a mismatch. */
function pointed(edge: Edge, x: Index): { resolved: ResolvedPointer; candidateId: string | null } {
  const where = `edge ${edge.edge_id}`
  const p = edge.edge.pointer
  const field = (record: "trial_search" | "candidate" | "overlap" | "transfer", root: unknown, candidateId: string | null) => {
    if (root === undefined || p.path === undefined) throw mismatch(where, "record not carried")
    return { resolved: { kind: "field" as const, record, recordId: p.record_id, path: p.path, value: valueAt(root, p.path) }, candidateId }
  }
  switch (p.kind) {
    case "candidate_field":
      return field("candidate", x.candidates.get(p.record_id)?.row, p.record_id)
    case "overlap_field":
      return field("overlap", x.overlaps.get(p.record_id)?.record, null)
    case "trial_field": {
      const t = x.searches.get(p.record_id)
      return field("trial_search", t?.search, t?.candidate_id ?? null)
    }
    case "profile_field": {
      const t = x.transfers.get(p.record_id)
      return field("transfer", t?.transfer, t?.candidate_id ?? null)
    }
    case "literature_passage": {
      const t = x.traces.get(p.record_id)
      if (t === undefined) throw mismatch(where, "record not carried")
      const passage = t.passages.find((q) => q.pmid === p.pmid && q.passage_index === p.passage_index)
      if (passage === undefined || p.pmid === undefined || p.passage_index === undefined) throw mismatch(where, "passage not carried")
      const { text, licence, attribution } = passage
      return { resolved: { kind: "passage", traceId: t.trace_id, pmid: p.pmid, passageIndex: p.passage_index, text, licence, attribution }, candidateId: t.candidate_id }
    }
    case "evidence":
      // No relation draws an evidence pointer (dossier-run.ts RELATION_POINTERS).
      throw mismatch(where, "record not carried")
  }
}

/** The stored value at a passage pointer: the passage's sha256 in its trace's available record, when it is a confirmed cite. */
function passageValue(edge: Edge, x: Index): unknown {
  const p = edge.edge.pointer
  const trace = x.traces.get(p.record_id)?.trace
  const cited = trace?.resolution.cites.some((c) => c.pmid === p.pmid && c.passage_index === p.passage_index) === true
  if (!cited) throw mismatch(`edge ${edge.edge_id}`, "passage is not a confirmed cite of its trace")
  const record = trace?.records.find((r) => r.pmid === p.pmid && r.state === "available")
  return record?.passages.find((q) => q.index === p.passage_index)?.sha256
}

/**
 * Where an edge carried by this revision ends: a passage (trace, PMID, index, its text or null when the rights policy
 * omits it, licence, attribution) or a structured field of a carried record (its value read from that record). Null
 * when the revision does not carry the edge. Throws DossierError invalid ("render: edge <id>: …") when its record or
 * passage is not carried.
 */
export function resolvePointer(dossier: DossierV2, edgeId: string): ResolvedPointer | null {
  const x = indexOf(dossier)
  const edge = x.edges.get(edgeId.toLowerCase())
  return edge === undefined ? null : pointed(edge, x).resolved
}

/** Each edge resolves to a carried record of its review's candidate, and its value equals the value there (I1, I2). */
function checkEdges(x: Index): void {
  for (const e of x.edges.values()) {
    const where = `edge ${e.edge_id}`
    const review = x.reviews.get(e.review_id)
    if (review === undefined) throw mismatch(where, "review not carried")
    const { resolved, candidateId } = pointed(e, x)
    if (candidateId !== null && candidateId !== review.candidate_id) throw mismatch(where, "record of another candidate")
    const value = resolved.kind === "passage" ? passageValue(e, x) : resolved.value
    if (value === undefined || canonicalJson(value) !== canonicalJson(e.edge.value)) throw mismatch(where, "value differs from the carried record's")
  }
}

/** Each review's candidate is carried and its rules re-derive from its edges (proposal, studies, strongest). */
function checkReviews(x: Index, edgesOf: Map<string, DossierEdgeV1[]>): void {
  for (const v of x.reviews.values()) {
    const where = `review ${v.review_id}`
    if (!x.candidates.has(v.candidate_id)) throw mismatch(where, "candidate not carried")
    const problem = reviewProblem(v.review, edgesOf.get(v.review_id) ?? [])
    if (problem !== null) throw mismatch(where, problem)
  }
}

/** Each candidate's independent observations: re-derived from its newest review's edges (I3), null without a review. */
function checkSupport(dossier: DossierV2, edgesOf: Map<string, DossierEdgeV1[]>): void {
  const newest = new Map<string, { seq: number; id: string }>()
  for (const v of dossier.dossier_reviews) if ((newest.get(v.candidate_id)?.seq ?? 0) < v.seq) newest.set(v.candidate_id, { seq: v.seq, id: v.review_id })
  for (const c of dossier.candidates) {
    const review = newest.get(c.candidate_id)
    const derived = review === undefined ? null : independentSupport(edgesOf.get(review.id) ?? [])
    if (c.support.independent_observations !== derived) throw mismatch(`candidate ${c.candidate_id}`, "independent_observations not re-derived")
  }
}

/** Each registry entry cites claims and evidence of its own candidate, and a decision v2 its candidate's review and that review's edges. */
function checkEntries(dossier: DossierV2, x: Index): void {
  for (const e of dossier.entries) {
    const where = `entry ${e.entry_id}`
    const entry = e.entry
    if (entry.kind === "correction") continue
    const claims = x.candidates.get(e.candidate_id)?.claims ?? []
    for (const id of entry.cites.claim_ids) if (!claims.some((c) => c.claim_id === id)) throw mismatch(where, `claim ${id} is not a claim of its candidate`)
    if (entry.kind !== "decision") continue
    const cited = new Set(claims.filter((c) => entry.cites.claim_ids.includes(c.claim_id)).flatMap((c) => c.evidence.map((v) => v.evidence_id)))
    for (const id of entry.cites.evidence_ids) if (!cited.has(id)) throw mismatch(where, `evidence ${id} is not evidence of its cited claims`)
    if (entry.schema_version !== 2) continue
    const review = x.reviews.get(entry.cites.review_id)
    if (review === undefined || review.candidate_id !== e.candidate_id) throw mismatch(where, `review ${entry.cites.review_id} is not a review of its candidate`)
    for (const id of entry.cites.edge_ids) if (x.edges.get(id)?.review_id !== review.review_id) throw mismatch(where, `edge ${id} is not an edge of its review`)
  }
}

/**
 * A transfer names its donor review (010c3): carried and of its candidate; its support, counter and endpoint-basis edges
 * are carried edges of that review, and support and counter are that review's strongest (both null without a review).
 */
function checkTransfers(x: Index, edgesOf: Map<string, Edge[]>): void {
  for (const t of x.transfers.values()) {
    const where = `transfer ${t.transfer_id}`
    const reviewId = t.transfer.donor_review_id
    const review = reviewId === null ? undefined : x.reviews.get(reviewId)
    if (reviewId !== null && review === undefined) throw mismatch(where, "donor review not carried")
    if (review !== undefined && review.candidate_id !== t.candidate_id) throw mismatch(where, "donor review is not a review of its candidate")
    for (const id of [t.transfer.support.edge_id, t.transfer.counter.edge_id, t.transfer.donor_endpoint.basis]) {
      if (id === null) continue
      const edge = x.edges.get(id)
      if (edge === undefined) throw mismatch(where, `edge ${id} not carried`)
      if (edge.review_id !== reviewId) throw mismatch(where, `edge ${id} is not an edge of its donor review`)
    }
    for (const [side, at] of [["support", "support"], ["counter", "contradiction"]] as const) {
      const ordinal = review?.review.strongest[at] ?? null
      const strongest = review === undefined || ordinal === null ? null : (edgesOf.get(review.review_id)?.[ordinal]?.edge_id ?? null)
      if (t.transfer[side].edge_id !== strongest) throw mismatch(where, `${side} edge is not its review's strongest`)
    }
  }
}

/** Each shown passage text hashes to its record's stored passage sha256. */
function checkPassages(dossier: DossierV2): void {
  for (const t of dossier.literature_traces) {
    for (const p of t.passages) {
      if (p.text === null) continue
      const stored = t.trace.records.find((r) => r.pmid === p.pmid)?.passages.find((q) => q.index === p.passage_index)?.sha256
      if (stored !== sha256(p.text)) throw mismatch(`passage ${t.trace_id}:${p.pmid}:${p.passage_index}`, "text differs from its sha256")
    }
  }
}

/**
 * The page's check before it renders a revision 2 body: every edge, claim, evidence, review and transfer id resolves
 * inside the body, each edge's value equals the value at its pointer in the carried record, each candidate's
 * independent observations and each review's proposal re-derive, and each transfer's edges are their review's
 * strongest. Throws DossierError invalid ("render: <what> <id>: <rule>") on the first mismatch.
 */
export function checkRender(dossier: DossierV2): void {
  const x = indexOf(dossier)
  const byReview = new Map<string, Edge[]>()
  for (const e of dossier.edges) byReview.set(e.review_id, [...(byReview.get(e.review_id) ?? []), e])
  for (const own of byReview.values()) own.sort((a, b) => a.ordinal - b.ordinal)
  const edgesOf = new Map([...byReview].map(([id, own]) => [id, own.map((e) => e.edge)]))
  checkEdges(x)
  checkReviews(x, edgesOf)
  checkSupport(dossier, edgesOf)
  checkEntries(dossier, x)
  checkTransfers(x, byReview)
  checkPassages(dossier)
}
