// Shared setup for the 010c3 analogue-transfer tests, written from the slice contract (docs/rolling-wave/heisenberg/
// slices/010-evidence-and-counter-evidence-dossier.md, "010c": Analogue transfer, Edges, failure cases 5, 7, 9) and the
// 010c3 brief, by an independent author who never read the implementation. The exported surface of
// lib/analogue-transfer.ts came from its implementer. Not a test file.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import { saveRecordedCandidate } from "../lib/candidate-records"
import { CTGOV_TERMS } from "../lib/ctgov"
import type { Db } from "../lib/db"
import { getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import { createRun } from "../lib/runs"
import { saveTrialSearch } from "../lib/trial-records"
import { OWNER, canonical, sha256, type Obj } from "./_dossier"
import { availablePassages, confirmations, litCapture, pinnedClaims, pinnedQueries, recordedInput, renamedStudy } from "./_dossier-010c"
import { NOT_CONFIGURED, abstractSections, recordedXml, titleText } from "./_literature-010b"
import { craftCapture, options as trialOptions, study } from "./_trials"

export { OWNER }
export type { Obj }

const recorded = (name: string): Obj => JSON.parse(readFileSync(new URL(`../lib/recorded/${name}`, import.meta.url), "utf8"))
const fixture = (name: string): Obj => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"))

/** The three recorded family_withheld comparisons (the brief's "Inputs already recorded"). */
export const P932 = "932d7275f349f5ed" // PMID_30658709_patient: card 1 PFIC 10, Ursodeoxycholic acid
export const P9C24 = "9c24bd783935051a" // PMID_34612517_F2_II_2: card 4, Nitric oxide, unscored in its donor
export const P49CD = "49cd7222fdb10536" // PMID_27977582_male_child: every card no_known_drug
export const comparison = (profileId: string, mode: "family_withheld" | "universe_full" = "family_withheld"): Obj =>
  recorded(`profile-comparison.${profileId}.${mode}.json`)
export const comparisonSha = (c: Obj) => sha256(canonical(c))
/** The card at `rank` as jsonb stores it (a JSON round trip: the recorded `ic: -0` reads back 0). */
export const cardAt = (c: Obj, rank: number): Obj => JSON.parse(JSON.stringify((c.cards as Obj[]).find((x) => x.rank === rank)!))

export const DONOR_0030810 = fixture("candidate-donor-0030810-raw.recorded.json")
export const DONOR_0009934 = fixture("candidate-donor-0009934-raw.recorded.json")
export const UDCA = "EC:01711"
export const UDCA_NAME = "Ursodeoxycholic acid"
export const PFIC10 = { mondo_id: "MONDO:0030810", name: DONOR_0030810.result.disease.name as string, omim_id: "OMIM:619868" }
export const NO = "EC:01149" // Nitric oxide

export const NOT_SCORED = "007a gains an unscored_known candidate list"

/** A deep disease_dossier donor run for `mondoId`, created and approved; with `known` the donor fixture's known_controls row saved. */
export async function donorRun(db: Db, mondoId: string, o: { owner?: string; known?: { fixture: Obj; drugEcId: string }; plan?: "disease_dossier" | "docking_first" } = {}) {
  const owner = o.owner ?? OWNER
  const runId = await createRun(db, owner, mondoId, undefined, { mode: "deep", plan: o.plan ?? "disease_dossier", approve: true })
  if (!o.known) return { runId, candidateId: null as string | null }
  const saved = await saveRecordedCandidate(db, owner, runId, { ...recordedInput(o.known.fixture), pick: { list: "known_controls", drugEcId: o.known.drugEcId } } as never)
  assert.ok(saved, "the known_controls row saves")
  return { runId, candidateId: saved.candidateId as string }
}

/** The PFIC 10 donor run holding Ursodeoxycholic acid's known_controls row (scripts/donor-010c.ts's result). */
export const udcaRun = (db: Db, owner = OWNER) => donorRun(db, PFIC10.mondo_id, { owner, known: { fixture: DONOR_0030810, drugEcId: UDCA } })

// ---------- the donor candidate's evidence (crafted on the recorded 010b fixture C records) ----------

/** The text of a recorded record's passage as 010b numbers them: 0 the title, i the i-th abstract section. */
export function passageText(pmid: string, index: number): string {
  const xml = recordedXml(pmid)
  return index === 0 ? titleText(xml) : abstractSections(xml)[index - 1].text
}

/** Support: 28724365 RESULTS (passage 3); counter: 34721377's only section (passage 1). Plain-space substrings. */
export const SUPPORT = { pmid: "28724365", index: 3, population: "in rituximab and in leflunomide groups respectively", endpoint: "ACR20 was 85% vs 84%" }
export const COUNTER = { pmid: "34721377", index: 1, population: "22 RA patients", endpoint: "longitudinal changes in gut bacteria" }

export interface DonorTrace {
  /** PMIDs listed by the search (default fixture C's CC BY records). */
  pmids?: string[]
  /** Passage indices confirmed entails per PMID; everything else available is does_not_entail. */
  entail?: Record<string, number[]>
}

/** One trace of the donor candidate under the pinned claim and query for Ursodeoxycholic acid × PFIC 10. */
export async function donorTrace(db: Db, runId: string, candidateId: string, kind: "support" | "contrary", t: DonorTrace = {}, owner = OWNER): Promise<string> {
  const queries = pinnedQueries(UDCA_NAME, PFIC10.name)
  const texts = pinnedClaims(UDCA_NAME, PFIC10.name)
  const capture = await litCapture(queries[kind], `${UDCA_NAME} ${PFIC10.name} ${kind === "support" ? "trial" : "adverse effects"}`, { pmids: t.pmids })
  const passages = availablePassages(capture, texts[kind], UDCA_NAME)
  const out = await saveLiteratureTrace(db, owner, runId, {
    candidateId,
    capture,
    claim: { text: texts[kind], subject: { drug_name: UDCA_NAME, relation: "candidate", basis: null }, disease: { mondo_id: PFIC10.mondo_id, name: PFIC10.name } },
    judge: NOT_CONFIGURED as never,
    proposals: [],
    confirmations: confirmations(passages, [], [], t.entail ?? {}) as never,
  } as never)
  assert.ok(out, "the donor trace saves")
  return out.traceId
}

/** A matched trial search for Ursodeoxycholic acid × PFIC 10 (two recorded studies renamed, one unmatched). */
export async function donorTrials(db: Db, runId: string, candidateId: string, owner = OWNER): Promise<string> {
  const o = trialOptions({ deadline_ms: 45_000, query: { intervention: UDCA_NAME, condition: PFIC10.name } })
  const capture = craftCapture(
    [
      { id: "NCT01941095", body: renamedStudy("NCT01941095", UDCA_NAME) },
      { id: "NCT02281799", body: renamedStudy("NCT02281799", UDCA_NAME) },
      { id: "NCT04066803", body: study("NCT04066803") },
    ],
    { options: o }
  )
  const out = await saveTrialSearch(db, owner, runId, { candidateId, capture, terms: structuredClone(CTGOV_TERMS) })
  assert.ok(out, "the donor trial search saves")
  return out.searchId
}

/** The donor evidence the transfer path uses: matched trials, SUPPORT confirmed on support, COUNTER on contrary. */
export async function donorEvidence(db: Db, runId: string, candidateId: string, o: { support?: boolean; counter?: boolean } = {}, owner = OWNER) {
  const searchId = await donorTrials(db, runId, candidateId, owner)
  const support = await donorTrace(db, runId, candidateId, "support", { entail: o.support === false ? {} : { [SUPPORT.pmid]: [SUPPORT.index] } }, owner)
  const contrary = await donorTrace(db, runId, candidateId, "contrary", { entail: o.counter === false ? {} : { [COUNTER.pmid]: [COUNTER.index] } }, owner)
  return { searchId, traceIds: { support, contrary } }
}

// ---------- the human part of a transfer (TransferInput) ----------

export const pinned = (value: string) => ({ state: "pinned" as const, value })
export const DECIDED_BY = pinned("user_test")
export const context = (p: { population: string; endpoint: string }, design: string[]) => ({ population: p.population, design, endpoint: pinned(p.endpoint) })

/** A rejected input with no observation (contexts null), reason and rejection as given. */
export function rejectedInput(rejection: string, o: { whatWouldChange?: string } = {}): Obj {
  return {
    donor_endpoint: { kind: "unknown", basis: null, reason: "crafted: no confirmed donor passage names an endpoint" },
    support: { context: null, reason: "crafted: no supporting observation in the donor" },
    counter: { context: null, reason: "crafted: no counter-observation in the donor" },
    missing_link: { kind: "phenotype", text: "crafted: the profile's phenotype is not shown to match the donor's treated phenotype" },
    decision: { state: "rejected", reason: `crafted: ${rejection}`, rejection, what_would_change: o.whatWouldChange ?? "crafted: a confirmed donor observation" },
    decided_by: DECIDED_BY,
  }
}

/** A transfer_for_investigation input citing SUPPORT and COUNTER (design = each record's stored publication types). */
export function investigateInput(design: { support: string[]; counter: string[] }, basis: string | null = null): Obj {
  return {
    // a basis edge names the endpoint's kind; with none the kind is unknown (review F6)
    donor_endpoint: basis === null ? { kind: "unknown", basis: null, reason: "crafted: no basis edge chosen" } : { kind: "disease_modification", basis, reason: "crafted: the donor passage names a clinical endpoint" },
    support: { context: context(SUPPORT, design.support), reason: "crafted: the best supporting observation in the donor" },
    counter: { context: context(COUNTER, design.counter), reason: "crafted: the best counter-observation in the donor" },
    missing_link: { kind: "mechanism", text: "crafted: whether the drug acts on the profile's TJP2 defect (011)" },
    decision: { state: "transfer_for_investigation", reason: "crafted: one confirmed donor observation", rejection: null, what_would_change: "crafted: a counter-observation in the profile's population" },
    decided_by: DECIDED_BY,
  }
}

/** The 007c choice of `rank`, borrowing `borrow`. */
export const choiceOf = (rank: number, borrow: string[]) => ({ kind: "use_as_analogue" as const, rank, borrow })

/** The stored publication types of a record of a trace (010b's record status), the contract's context design. */
export async function designOf(db: Db, runId: string, candidateId: string, traceId: string, pmid: string, owner = OWNER): Promise<string[]> {
  const t = (await getLiteratureTraces(db, owner, runId, candidateId))!.find((x) => x.traceId === traceId)!
  const r = (t.trace.records as Obj[]).find((x) => x.pmid === pmid)!
  assert.ok(Array.isArray(r.status.publication_types) && r.status.publication_types.length > 0, "setup: the record stores its publication types")
  return r.status.publication_types
}

/** donorEvidence's two traces' designs, for investigateInput. */
export const donorDesign = async (db: Db, runId: string, candidateId: string, traceIds: { support: string; contrary: string }) => ({
  support: await designOf(db, runId, candidateId, traceIds.support, SUPPORT.pmid),
  counter: await designOf(db, runId, candidateId, traceIds.contrary, COUNTER.pmid),
})
