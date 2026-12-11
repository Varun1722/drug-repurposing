// 010b, the pure build, the save and the read (lib/literature-records.ts): the three recorded claims, crafted lineage
// and studies, resolution, rights, cutoff and identifier checks at build (failure cases 1-6, 9, 11, 13), storage and
// its refusals through PGlite and the neon-http stand-in (case 12), the read-side asserts each tripped alone (cases 9
// and 16), replay through a new connection with no network (case 8), Gate B's held-out data (case 14), and
// invariants I1-I3, I6, I7. The global fetch throws and is counted; no judge is reachable from the build, the save or
// the read (their signatures take none, and every model call would go through the throwing fetch). Written from the
// slice contract by an independent author: expected texts and hashes come from this file's own reading of the
// recorded bytes.

import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { exportDossier } from "../lib/dossier-export"
import { REDISTRIBUTABLE_LICENCES } from "../lib/evidence-records"
import { judgeConfig, proposeEntailment } from "../lib/literature-judge"
import { LIT_JUDGE_REPLY_CHARS_MAX, LIT_LINKS_PER_RECORD_MAX, LIT_MARKUP_SPANS_PER_RECORD_MAX, LIT_TRACE_BYTES_MAX, traceLiterature } from "../lib/pubmed"
import { LiteratureRecordError, buildLiteratureTrace, getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import {
  CANDIDATE_FIXTURE,
  OTHER,
  OWNER,
  STORES,
  blockNetwork,
  canonical,
  exportCount,
  exportOptions,
  isKind,
  pgliteStore,
  seedRun,
  sha256,
  withUserTriggersOff,
  type NetworkBlock,
  type Obj,
  type Store,
} from "./_dossier"
import {
  RA,
  abstractSections,
  asGap,
  addCites,
  addComment,
  addDatabank,
  addPublicationType,
  confirm,
  counts,
  duplicateCapture,
  editTrace,
  fixtureBytes,
  fixtureFiles,
  fixtureJson,
  input,
  judgeStub,
  keysIn,
  loadFixture,
  passageIndex,
  recordOf,
  recordedXml,
  recordedDiscovery,
  reviewAll,
  seedLitRun,
  service,
  setEntrez,
  setSection,
  storedArtifacts,
  storedRow,
  text,
  titleText,
  utf8,
  withMeta,
  withOptions,
  withXml,
  type Capture,
  type Fixture,
  type LitRun,
} from "./_literature-010b"

const A = loadFixture("a")
const B = loadFixture("b")
const C = loadFixture("c")
type In = Partial<{ claim: Obj; judge: Obj; proposals: Obj[]; confirmations: Obj[]; terms: Obj[] }>
const build = (capture: Capture, f: Fixture = A, over: In = {}) => buildLiteratureTrace(capture, input(f, over)) as unknown as Obj
const A_PLAIN = build(A.capture)
const C_PLAIN = build(C.capture, C)
const RESULTS = passageIndex(A_PLAIN, "28724365", "RESULTS")
const BACKGROUND = passageIndex(A_PLAIN, "28724365", "BACKGROUND")
// Amendment 1: a passage entails when it states the claim's finding; claim A's design and population sit in
// BACKGROUND, its finding in RESULTS, so RESULTS entails and BACKGROUND does not.
const A_CONFIRMED = [confirm("28724365", BACKGROUND, "does_not_entail", "design and population only; no finding"), confirm("28724365", RESULTS)]
const NEGATED =
  "With leflunomide, significant reduction in memory B cells (p\u00a0<\u00a00.01) and pneumococcal antibody levels (p\u00a0<\u00a00.01) occurred without significant changes in B cells (P\u00a0>\u00a00.05), T cells (P\u00a0>\u00a00.05) or tetanus antibody levels (P\u00a0>\u00a00.05)."
const JUDGE = judgeConfig({ LITERATURE_JUDGE_MODEL: "openai:gpt-6.2-sol" })

const fails = (kind: string, ...mentions: string[]) => (e: unknown) => {
  assert.ok(e instanceof LiteratureRecordError, `LiteratureRecordError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, e.message)
  assert.equal(e.name, "LiteratureRecordError")
  assert.ok(e.message.startsWith(`${kind}: `), e.message)
  for (const m of mentions) assert.ok(e.message.includes(m), `message names "${m}": ${e.message}`)
  return true
}
const trips = (re?: RegExp) => (e: unknown) => {
  assert.ok(e instanceof AssertionError && !(e instanceof LiteratureRecordError), `AssertionError ${re ?? ""}, got ${String(e)}`)
  if (re) assert.match(e.message, re)
  return true
}
const cites = (t: Obj) => (t.resolution.cites as Obj[]).map((c) => `${c.pmid}/${c.passage_index}`).sort()
const holds = (v: unknown, pmid: string) => JSON.stringify(v ?? null).includes(pmid)
const firstIndex = (t: Obj, pmid: string) => passageIndex(t, pmid, "title") + 1

let net: NetworkBlock
before(() => void (net = blockNetwork()))
after(() => {
  assert.equal(net.calls(), 0, "build, save and read never call fetch or the judge")
  net.restore()
})

// ---------- the recorded claims ----------

describe("claim A, built (failure case 1, I1)", () => {
  it("has the schema's keys, options, calls_max, terms, claim and search", () => {
    const t = A_PLAIN
    assert.deepEqual([t.schema_version, t.sources, t.calls_max], [1, "pubmed+pmc_cloud", 135])
    assert.equal(canonical(t.options), canonical(A.capture.options))
    assert.equal(canonical(t.terms), canonical(A.terms))
    assert.equal(canonical(t.claim), canonical(A.claim))
    assert.deepEqual([t.search.state, t.search.count, t.search.ids_listed], ["matches", 1, 1])
    assert.equal(t.discovery.state, "not_needed")
    assert.equal(canonical(t.judge), canonical({ state: "not_configured", provider: null, model: null, family: null, effort: null, prompt_sha256: null }))
    assert.deepEqual(t.proposals, [])
  })
  it("28724365 is available under PMC CC BY, with its identifiers, entrez date and artifact", () => {
    const r = recordOf(A_PLAIN, "28724365")
    const xml = fixtureBytes("pubmed.28724365.xml")
    assert.deepEqual([r.state, r.reason], ["available", null])
    assert.deepEqual(r.licence, { code: "CC BY", allowlisted: true })
    assert.deepEqual([r.ids.pmcid, r.ids.pmc_version, r.ids.doi], ["PMC5518147", 1, "10.1186/s12891-017-1673-3"])
    assert.deepEqual(r.artifact, { sha256: sha256(xml), bytes: xml.length })
    assert.equal(r.first_available, "2017-07-21")
    assert.deepEqual(r.found_by, ["search"])
    assert.equal(r.lineage.retracted, null)
    assert.equal(r.lineage.notice, false)
    assert.deepEqual(r.lineage.registry_ids, [])
  })
  it("passages: title then 5 labelled sections, each sha256 over the text re-read from the recorded bytes (I1)", () => {
    const r = recordOf(A_PLAIN, "28724365")
    const xml = recordedXml("28724365")
    const texts = [titleText(xml), ...abstractSections(xml).map((s) => s.text)]
    assert.deepEqual(
      (r.passages as Obj[]).map((p) => [p.index, p.kind, p.label, p.nlm_category, p.sha256, p.chars]),
      texts.map((tx, i) => {
        const s = abstractSections(xml)[i - 1]
        return [i, i === 0 ? "title" : "abstract", s?.label ?? null, s?.nlm_category ?? null, sha256(utf8(tx)), tx.length]
      })
    )
    assert.equal((r.passages as Obj[])[5].label, "TRIAL REGISTRATION")
    assert.equal((r.passages as Obj[])[5].nlm_category, "BACKGROUND")
    assert.ok(abstractSections(xml)[2].text.includes(NEGATED))
  })
  it("the passage text is not copied into the trace; the only text key is the claim's", () => {
    assert.deepEqual(keysIn(A_PLAIN).filter((k) => /\.text$/.test(k)), ["$.claim.text"])
    assert.ok(A_PLAIN.claim.text.includes("no significant changes"), "claim A keeps its negation")
  })
  it("without confirmations it is pending_review with independent_observations null (a proposal decides nothing)", () => {
    assert.deepEqual([A_PLAIN.resolution.state, A_PLAIN.resolution.independent_observations, A_PLAIN.resolution.cites], ["pending_review", null, []])
  })
  it("RESULTS entails, BACKGROUND does not (Amendment 1): linked, citing RESULTS only, one study", () => {
    const t = build(A.capture, A, { confirmations: A_CONFIRMED })
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["linked", null, 1])
    assert.deepEqual(cites(t), [`28724365/${RESULTS}`])
    assert.deepEqual(t.studies, [{ study_key: "pmid:28724365", pmids: ["28724365"], joined_by: [] }])
    assert.equal(canonical(t.confirmations), canonical(A_CONFIRMED))
  })
  it("every passage confirmed and none entails: unresolved no_entailing_passage, 0 observations", () => {
    const all = (recordOf(A_PLAIN, "28724365").passages as Obj[]).map((p) => confirm("28724365", p.index, "does_not_entail", "not the claim"))
    const t = build(A.capture, A, { confirmations: all })
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "no_entailing_passage", 0])
  })
  it("one passage confirmed does_not_entail, the rest unconfirmed: still pending_review", () => {
    const t = build(A.capture, A, { confirmations: [confirm("28724365", RESULTS, "does_not_entail")] })
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["pending_review", null])
  })
  it("is deterministic", () => assert.equal(canonical(build(A.capture)), canonical(A_PLAIN)))
})

describe("claim B, built (failure cases 5, 11)", () => {
  const t = build(B.capture, B)
  it("unresolved: no_available_record, with no judge call and no stored XML", () => {
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "no_available_record", 0])
    assert.equal(t.judge.state, "not_configured")
    assert.equal((t.requests as Obj[]).filter((r) => r.kind === "efetch").length, 0)
    assert.ok((t.records as Obj[]).every((r) => r.state === "unavailable" && r.artifact === null && r.passages.length === 0))
  })
  it("the search's record is CC BY-NC: licence_not_allowlisted with the code", () => {
    const r = recordOf(t, "31621054")
    assert.deepEqual([r.reason, r.licence], ["licence_not_allowlisted", { code: "CC BY-NC", allowlisted: false }])
    assert.deepEqual(r.found_by, ["search"])
  })
  it("PMC1753377.1's metadata 404: licence_not_allowlisted, code null, detail pmc_metadata 404", () => {
    const r = recordOf(t, "11557646")
    assert.deepEqual([r.state, r.reason, r.detail, r.licence.code], ["unavailable", "licence_not_allowlisted", "pmc_metadata 404", null])
    assert.equal(r.ids.pmcid, "PMC1753377")
    assert.deepEqual(r.found_by, ["discovery"])
    assert.deepEqual(r.discovery_ranks, [7])
  })
  it("the PubMed URL's record outside PMC is not_in_pmc", () => {
    const r = recordOf(t, "10728741")
    assert.deepEqual([r.state, r.reason], ["unavailable", "not_in_pmc"])
    assert.deepEqual(r.discovery_ranks, [3])
  })
  it("discovery: used, the query, ranks, URLs and the response sha256 only; the truncated DOI kept as found", () => {
    const d = B.capture.discovery as Obj
    assert.deepEqual([t.discovery.state, t.discovery.query, t.discovery.response_sha256], ["used", d.query, d.response_sha256])
    assert.deepEqual((t.discovery.results as Obj[]).map((r) => [r.rank, r.url]), (d.results as Obj[]).map((r) => [r.rank, r.url]))
    assert.deepEqual(t.discovery.results[4].identifier, { kind: "doi", value: "10.1002/1529-0131(200109)44:9" })
    for (const k of keysIn(t.discovery)) assert.ok(!/\.(title|text|highlights?|snippet|summary)$/i.test(k), k)
  })
  it("no Exa byte is stored: the response's sha256 is no request's artifact", () => {
    const shas = (t.requests as Obj[]).map((r) => r.artifact?.sha256)
    assert.ok(!shas.includes(t.discovery.response_sha256))
  })
})

describe("claim C, built (failure case 3)", () => {
  it("9 records by PMID in numeric order: 5 CC BY available, 4 not allowlisted with their codes and no XML", () => {
    const recs = C_PLAIN.records as Obj[]
    assert.deepEqual(recs.map((r) => r.pmid), ["27428186", "28724365", "31621054", "31885755", "32664175", "34721377", "36226244", "39117445", "41037123"])
    const avail = recs.filter((r) => r.state === "available").map((r) => r.pmid)
    assert.deepEqual(avail, ["28724365", "31885755", "34721377", "36226244", "41037123"])
    const codes = Object.fromEntries(recs.filter((r) => r.state !== "available").map((r) => [r.pmid, [r.reason, r.licence.code, r.artifact]]))
    assert.deepEqual(codes, {
      "27428186": ["licence_not_allowlisted", "CC BY-ND", null],
      "31621054": ["licence_not_allowlisted", "CC BY-NC", null],
      "32664175": ["licence_not_allowlisted", "CC BY-NC", null],
      "39117445": ["licence_not_allowlisted", "CC BY-NC", null],
    })
    const efetched = (C_PLAIN.requests as Obj[]).filter((r) => r.kind === "efetch").map((r) => r.ids[0]).sort()
    assert.deepEqual(efetched, avail, "no XML requested for a record off the allowlist")
  })
  it("36226244 is retracted by all three sources; nothing is silent", () => {
    const r = recordOf(C_PLAIN, "36226244")
    assert.deepEqual([...r.lineage.retracted.by].sort(), ["pmc_is_retracted", "pubmed_publication_type", "pubmed_retraction_in"])
    assert.deepEqual(r.lineage.retracted.silent, [])
    assert.ok(holds(r.lineage.links, "38077894"), "the RetractionIn link kept verbatim")
    assert.equal(r.state, "available", "retraction excludes it from substantiating, not from availability")
  })
  it("(Amendment 2) only 36226244 confirmed entails, the four clean records unreviewed: pending_review", () => {
    const t = build(C.capture, C, { confirmations: [confirm("36226244", firstIndex(C_PLAIN, "36226244"))] })
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations, t.resolution.cites], ["pending_review", null, []])
  })
  it("(Amendment 2) all 5 reviewed, only 36226244 entails: unresolved entailing_records_excluded, 0 observations, no cite", () => {
    const t = build(C.capture, C, { confirmations: reviewAll(C_PLAIN, ["36226244"]) })
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations, t.resolution.cites], ["unresolved", "entailing_records_excluded", 0, []])
  })
  it("(Amendment 2) every clean passage does_not_entail, the retracted record unreviewed: no_entailing_passage", () => {
    const t = build(C.capture, C, { confirmations: reviewAll(C_PLAIN, [], ["36226244"]) })
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "no_entailing_passage", 0])
  })
  it("(Amendment 2) one clean record left unreviewed keeps it pending_review", () => {
    const t = build(C.capture, C, { confirmations: reviewAll(C_PLAIN, ["36226244"], ["41037123"]) })
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["pending_review", null])
  })
})

// ---------- crafted lineage (each crafted from a recorded record) ----------

describe("(3, 4) crafted lineage", () => {
  const confirmed = (capture: Capture) => build(capture, A, { confirmations: A_CONFIRMED })
  it("PMC retracted while PubMed is silent: still retracted, silent listing PubMed, claim excluded", () => {
    const t = confirmed(withMeta(A.capture, "PMC5518147.1", (m) => ({ ...m, is_retracted: true })))
    const r = recordOf(t, "28724365")
    assert.deepEqual(r.lineage.retracted.by, ["pmc_is_retracted"])
    assert.deepEqual([...r.lineage.retracted.silent].sort(), ["pubmed_publication_type", "pubmed_retraction_in"])
    assert.deepEqual([t.resolution.state, t.resolution.reason], ["unresolved", "entailing_records_excluded"])
  })
  it("a RetractionIn alone retracts (pubmed_retraction_in)", () => {
    const t = confirmed(withXml(A.capture, "28724365", (x) => addComment(x, "RetractionIn", "39000009")))
    assert.deepEqual(recordOf(t, "28724365").lineage.retracted.by, ["pubmed_retraction_in"])
    assert.equal(t.resolution.reason, "entailing_records_excluded")
  })
  it("ErratumIn: corrected_by, still substantiating: linked", () => {
    const t = confirmed(withXml(A.capture, "28724365", (x) => addComment(x, "ErratumIn", "39000001")))
    const l = recordOf(t, "28724365").lineage
    assert.ok(holds(l.corrected_by, "39000001"))
    assert.equal(l.retracted, null)
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["linked", 1])
  })
  it("ExpressionOfConcernIn: concern, excluded", () => {
    const t = confirmed(withXml(A.capture, "28724365", (x) => addComment(x, "ExpressionOfConcernIn", "39000002")))
    assert.ok(holds(recordOf(t, "28724365").lineage.concern, "39000002"))
    assert.deepEqual([t.resolution.state, t.resolution.reason], ["unresolved", "entailing_records_excluded"])
  })
  it("UpdateIn: superseded_by, excluded; its only entailing passage leaves the claim unresolved", () => {
    const t = confirmed(withXml(A.capture, "28724365", (x) => addComment(x, "UpdateIn", "39000003")))
    assert.ok(holds(recordOf(t, "28724365").lineage.superseded_by, "39000003"))
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "entailing_records_excluded", 0])
  })
  it("the unedited record has none of these", () => {
    const l = recordOf(A_PLAIN, "28724365").lineage
    for (const pmid of ["39000001", "39000002", "39000003"]) assert.ok(!holds(l, pmid))
  })
  it("a notice (Retraction of Publication) is never an observation", () => {
    const capture = withXml(C.capture, "34721377", (x) => addPublicationType(x, "Retraction of Publication"))
    const t = build(capture, C, { confirmations: reviewAll(C_PLAIN, ["34721377"]) })
    assert.equal(recordOf(t, "34721377").lineage.notice, true)
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "entailing_records_excluded", 0])
  })
  for (const type of ["Published Erratum", "Expression of Concern"]) {
    it(`a notice (${type}) is never an observation, even confirmed entails`, () => {
      const capture = withXml(C.capture, "34721377", (x) => addPublicationType(x, type))
      const t = build(capture, C, { confirmations: reviewAll(C_PLAIN, ["34721377"]) })
      assert.equal(recordOf(t, "34721377").lineage.notice, true)
      assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "entailing_records_excluded", 0])
    })
  }
  for (const refType of ["RepublishedIn", "CorrectedandRepublishedIn", "RetractedandRepublishedIn"]) {
    it(`${refType}: superseded_by, excluded${refType.startsWith("Retracted") ? ", and retracted (pubmed_retraction_in)" : ""}`, () => {
      const t = confirmed(withXml(A.capture, "28724365", (x) => addComment(x, refType, "39000004")))
      const l = recordOf(t, "28724365").lineage
      assert.ok(holds(l.superseded_by, "39000004"), JSON.stringify(l))
      if (refType.startsWith("Retracted")) assert.ok((l.retracted?.by ?? []).includes("pubmed_retraction_in"), JSON.stringify(l.retracted))
      else assert.equal(l.retracted, null)
      assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "entailing_records_excluded", 0])
    })
  }
  it("a licence_not_allowlisted record keeps pmc_is_retracted in its lineage", () => {
    const t = build(withMeta(C.capture, "PMC11409310.1", (m) => ({ ...m, is_retracted: true })), C)
    const r = recordOf(t, "39117445")
    assert.deepEqual([r.state, r.reason], ["unavailable", "licence_not_allowlisted"])
    assert.ok((r.lineage.retracted?.by ?? []).includes("pmc_is_retracted"), JSON.stringify(r.lineage))
  })
  it("a retracted record next to a clean one: linked on the clean one only, 1 observation", () => {
    const t = build(C.capture, C, { confirmations: [confirm("36226244", firstIndex(C_PLAIN, "36226244")), confirm("34721377", firstIndex(C_PLAIN, "34721377"))] })
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["linked", 1])
    assert.deepEqual(cites(t), [`34721377/${firstIndex(C_PLAIN, "34721377")}`])
  })
})

// ---------- studies (failure case 2) ----------

describe("(2) studies and independent observations", () => {
  it("two discovery links to one study (the hand-entered list): one record, both ranks, 1 observation", () => {
    const t = build(duplicateCapture(), A, { confirmations: [confirm("28724365", RESULTS)] })
    assert.deepEqual((t.records as Obj[]).map((r) => r.pmid), ["28724365"])
    const r = recordOf(t, "28724365")
    assert.deepEqual([...r.discovery_ranks].sort(), [1, 2])
    assert.deepEqual(r.found_by, ["discovery"])
    assert.deepEqual([t.search.state, t.search.count], ["zero_matches", 0])
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["linked", 1])
    assert.equal((t.studies as Obj[]).length, 1)
  })
  const two = [confirm("34721377", firstIndex(C_PLAIN, "34721377")), confirm("31885755", firstIndex(C_PLAIN, "31885755"))]
  it("two unrelated studies count 2", () => {
    const t = build(C.capture, C, { confirmations: two })
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["linked", 2])
  })
  it("crafted: two PMIDs sharing an NCT id in DataBankList are one study, keyed nct:", () => {
    let capture = withXml(C.capture, "34721377", (x) => addDatabank(x, "NCT01234567"))
    capture = withXml(capture, "31885755", (x) => addDatabank(x, "NCT01234567"))
    const t = build(capture, C, { confirmations: two })
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["linked", 1])
    const s = (t.studies as Obj[]).find((x) => x.study_key === "nct:NCT01234567")
    assert.ok(s, "a study nct:NCT01234567")
    assert.deepEqual([...s.pmids].sort(), ["31885755", "34721377"])
    assert.ok((s.joined_by as Obj[]).some((j) => j.kind === "nct" && j.value === "NCT01234567"))
    assert.deepEqual(recordOf(t, "34721377").lineage.registry_ids, ["NCT01234567"])
  })
  it("crafted: a RepublishedFrom pair between two records of the trace is one study, keyed by the lowest PMID", () => {
    const capture = withXml(C.capture, "41037123", (x) => addComment(x, "RepublishedFrom", "34721377"))
    const t = build(capture, C, { confirmations: [confirm("34721377", firstIndex(C_PLAIN, "34721377")), confirm("41037123", firstIndex(C_PLAIN, "41037123"))] })
    assert.equal(t.resolution.independent_observations, 1)
    const s = (t.studies as Obj[]).find((x) => x.study_key === "pmid:34721377")
    assert.ok(s)
    assert.deepEqual([...s.pmids].sort(), ["34721377", "41037123"])
    assert.ok((s.joined_by as Obj[]).some((j) => j.kind === "lineage"))
  })
  it("a registration number in free text is never parsed (28724365's SLCTR id)", () => {
    assert.deepEqual(recordOf(A_PLAIN, "28724365").lineage.registry_ids, [])
  })
})

// ---------- unresolved, malformed, caps, cutoff, identifiers (build side) ----------

const zeroSearch = utf8(JSON.stringify({ header: { type: "esearch", version: "0.3" }, esearchresult: { count: "0", retmax: "0", retstart: "0", idlist: [] } }))

describe("(5) unresolved claims", () => {
  it("zero matches and no usable discovery identifier: no_record_found, the URLs kept as no_identifier", () => {
    const capture = {
      options: { ...structuredClone(B.capture.options) },
      requests: [{ ...B.capture.requests[0], bytes: zeroSearch }],
      discovery: {
        ...structuredClone(B.capture.discovery as Obj),
        results: [{ rank: 1, url: "https://www.sciencedirect.com/science/article/pii/S0140673698094033" }],
      },
    } as unknown as Capture
    const t = build(capture, B)
    assert.deepEqual([t.search.state, t.search.count], ["zero_matches", 0])
    assert.deepEqual([t.resolution.state, t.resolution.reason], ["unresolved", "no_record_found"])
    assert.equal(t.discovery.results[0].identifier, null)
    assert.equal(t.discovery.results[0].reason, "no_identifier")
    assert.deepEqual(t.records, [])
  })
  it("only a record outside PMC (35998916), traced through the library: no_available_record", async () => {
    const s = service({
      over: (url) => {
        if (url.includes("/esearch.fcgi")) return new Response(JSON.stringify({ esearchresult: { count: "1", retmax: "1", retstart: "0", idlist: ["35998916"] } }), { status: 200 })
        if (url.includes("/idconv/")) return new Response(JSON.stringify({ status: "ok", records: [{ pmid: 35998916, "requested-id": "35998916", status: "error", errmsg: "Identifier not found in PMC" }] }), { status: 200 })
        return undefined
      },
      discover: null,
    })
    const capture = (await traceLiterature(A.capture.options as never, s.deps)) as Capture
    const t = build(capture, A)
    assert.deepEqual([recordOf(t, "35998916").state, recordOf(t, "35998916").reason], ["unavailable", "not_in_pmc"])
    assert.deepEqual([t.resolution.state, t.resolution.reason], ["unresolved", "no_available_record"])
    assert.equal(capture.requests.filter((r) => r.kind === "efetch" || r.kind === "pmc_metadata").length, 0)
  })

  // Amendment 3: a search or discovery that did not complete has its own reason; no_record_found means both answered.
  const zero = () => new Response(new Uint8Array(zeroSearch), { status: 200 })
  const traceB = async (o: Parameters<typeof service>[0]) => {
    const s = service(o)
    const capture = (await traceLiterature(B.capture.options as never, s.deps)) as Capture
    return { s, t: build(capture, B) }
  }
  it("a search timeout: search_not_completed, search timeout beside it, no discovery", async () => {
    const { s, t } = await traceB({
      over: (url) => {
        if (url.includes("/esearch.fcgi")) throw new DOMException("the attempt timed out", "TimeoutError")
        return undefined
      },
      discover: recordedDiscovery,
    })
    assert.deepEqual([t.resolution.state, t.resolution.reason, t.resolution.independent_observations], ["unresolved", "search_not_completed", 0])
    assert.deepEqual([t.search.state, t.search.count], ["timeout", null])
    assert.equal(s.discovers.length, 0)
  })
  it("a search answering 500 after retries: search_not_completed, search inaccessible", async () => {
    const { t } = await traceB({ over: (url) => (url.includes("/esearch.fcgi") ? new Response("busy", { status: 500 }) : undefined), discover: recordedDiscovery })
    assert.deepEqual([t.resolution.reason, t.search.state], ["search_not_completed", "inaccessible"])
  })
  it("zero matches and no discover injected (discovery not_run): discovery_not_completed", async () => {
    const { t } = await traceB({ over: (url) => (url.includes("/esearch.fcgi") ? zero() : undefined), discover: null })
    assert.deepEqual([t.search.state, t.discovery.state], ["zero_matches", "not_run"])
    assert.deepEqual([t.resolution.state, t.resolution.reason], ["unresolved", "discovery_not_completed"])
  })
  it("zero matches and discovery failing: discovery_not_completed", async () => {
    const { s, t } = await traceB({
      over: (url) => (url.includes("/esearch.fcgi") ? zero() : undefined),
      discover: async () => {
        throw new Error("discovery is down")
      },
    })
    assert.equal(s.discovers.length, 1)
    assert.deepEqual([t.discovery.state, t.resolution.reason], ["failed", "discovery_not_completed"])
  })
  it("zero matches and discovery answering with no identifier: both answered and nothing, no_record_found", async () => {
    const { t } = await traceB({
      over: (url) => (url.includes("/esearch.fcgi") ? zero() : undefined),
      discover: async () => ({ ...(await recordedDiscovery()), results: [{ rank: 1, url: "https://www.sciencedirect.com/science/article/pii/S0140673698094033" }] }),
    })
    assert.deepEqual([t.discovery.state, t.resolution.reason], ["used", "no_record_found"])
  })
})

describe("(6) malformed XML in a trace: that record malformed_xml with its rule, the others kept", () => {
  const xml = recordedXml("34721377")
  const variants: [string, () => string | Uint8Array][] = [
    ["truncated", () => xml.slice(0, 4000)],
    ["another root", () => xml.replaceAll("PubmedArticleSet>", "Other>")],
    ["two articles", () => xml.replace(/(<PubmedArticle>[\s\S]*<\/PubmedArticle>)/, "$1$1")],
    ["invalid UTF-8", () => Uint8Array.from([...utf8(xml.slice(0, 500)), 0xff, ...utf8(xml.slice(500))])],
    ["a byte-order mark", () => Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8(xml)])],
    ["depth 65", () => xml.replace(/<AbstractText>/, `<AbstractText>${"<b>".repeat(59)}`).replace(/<\/AbstractText>/, `${"</b>".repeat(59)}</AbstractText>`)],
    ["a processing instruction", () => xml.replace("<PubmedArticleSet>", "<PubmedArticleSet><?pi x?>")],
    ["a History date 2014-02-30", () => xml.replace(/<PubMedPubDate PubStatus="received"><Year>\d+<\/Year><Month>\d+<\/Month><Day>\d+<\/Day>/, `<PubMedPubDate PubStatus="received"><Year>2014</Year><Month>2</Month><Day>30</Day>`)],
    ["an internal subset", () => xml.replace(/(<!DOCTYPE[^>]*)>/, '$1 [<!ENTITY x "y">]>')],
  ]
  for (const [name, edit] of variants) {
    it(name, () => {
      const t = build(withXml(C.capture, "34721377", edit), C)
      const r = recordOf(t, "34721377")
      assert.deepEqual([r.state, r.reason, r.passages], ["unavailable", "malformed_xml", []])
      assert.ok(typeof r.detail === "string" && r.detail.length > 0, "the rule is kept")
      assert.deepEqual((t.records as Obj[]).filter((x) => x.state === "available").map((x) => x.pmid), ["28724365", "31885755", "36226244", "41037123"])
    })
  }
})

describe("(10) passage caps at build", () => {
  for (const [name, over] of [
    ["more passages than passages_per_record_max", { passages_per_record_max: 3 }],
    ["a passage over passage_chars_max", { passage_chars_max: 100 }],
  ] as const) {
    it(`${name}: passage_cap, nothing truncated`, () => {
      const r = recordOf(build(asGap(withOptions(A.capture, over))), "28724365")
      assert.deepEqual([r.state, r.reason, r.passages], ["unavailable", "passage_cap", []])
    })
  }
})

describe("(security 1) source content never throws at build: span, link and reply caps", () => {
  const spans = (n: number) => (x: string) => setSection(x, "RESULTS", "<i>a</i>".repeat(n))
  it(`LIT_MARKUP_SPANS_PER_RECORD_MAX spans (${LIT_MARKUP_SPANS_PER_RECORD_MAX}) are kept; one more is passage_cap`, () => {
    assert.ok(Number.isInteger(LIT_MARKUP_SPANS_PER_RECORD_MAX) && LIT_MARKUP_SPANS_PER_RECORD_MAX > 0 && LIT_MARKUP_SPANS_PER_RECORD_MAX <= 10_000)
    const at = recordOf(build(withXml(A.capture, "28724365", spans(LIT_MARKUP_SPANS_PER_RECORD_MAX))), "28724365")
    assert.equal(at.state, "available")
    assert.equal((at.passages as Obj[]).reduce((n, p) => n + p.markup.length, 0), LIT_MARKUP_SPANS_PER_RECORD_MAX)
    const over = recordOf(build(asGap(withXml(A.capture, "28724365", spans(LIT_MARKUP_SPANS_PER_RECORD_MAX + 1)))), "28724365")
    assert.deepEqual([over.state, over.reason, over.passages], ["unavailable", "passage_cap", []])
  })
  it("the review's case: RESULTS of 9,000 <i>a</i> spans (a 72 KB efetch) builds; the record is passage_cap when over the cap", () => {
    const capture = withXml(A.capture, "28724365", spans(9_000))
    const t = build(9_000 > LIT_MARKUP_SPANS_PER_RECORD_MAX ? asGap(capture) : capture)
    const r = recordOf(t, "28724365")
    assert.equal(r.state === "available", 9_000 <= LIT_MARKUP_SPANS_PER_RECORD_MAX)
    if (r.state !== "available") assert.equal(r.reason, "passage_cap")
  })
  it(`LIT_LINKS_PER_RECORD_MAX links (${LIT_LINKS_PER_RECORD_MAX}) are kept; one more is lineage_cap, retraction flags still kept`, () => {
    assert.ok(Number.isInteger(LIT_LINKS_PER_RECORD_MAX) && LIT_LINKS_PER_RECORD_MAX > 0)
    // 36226244 already holds one link (RetractionIn 38077894).
    const at = recordOf(build(withXml(C.capture, "36226244", (x) => addCites(x, LIT_LINKS_PER_RECORD_MAX - 1)), C), "36226244")
    assert.equal(at.state, "available")
    const t = build(withXml(C.capture, "36226244", (x) => addCites(x, LIT_LINKS_PER_RECORD_MAX)), C)
    const over = recordOf(t, "36226244")
    assert.deepEqual([over.state, over.reason, over.passages], ["unavailable", "lineage_cap", []])
    assert.deepEqual([...over.lineage.retracted.by].sort(), ["pmc_is_retracted", "pubmed_publication_type", "pubmed_retraction_in"])
    assert.equal((t.records as Obj[]).filter((r) => r.state === "available").length, 4, "the others kept")
  })
  it("the review's case: 4,000 RefType=Cites links on 28724365 builds, lineage_cap", () => {
    const capture = withXml(A.capture, "28724365", (x) => addCites(x, 4_000))
    const r = recordOf(build(4_000 > LIT_LINKS_PER_RECORD_MAX ? asGap(capture) : capture), "28724365")
    assert.equal(r.state === "available", 4_000 <= LIT_LINKS_PER_RECORD_MAX)
    if (r.state !== "available") assert.equal(r.reason, "lineage_cap")
  })
  it("a trace with every available record at the span and link caps, and every reply at its cap, builds within LIT_TRACE_BYTES_MAX", async () => {
    let capture = C.capture
    for (const pmid of ["28724365", "31885755", "34721377", "41037123"]) capture = withXml(capture, pmid, atCaps)
    capture = withXml(capture, "36226244", (x) => addCites(x, LIT_LINKS_PER_RECORD_MAX - 1))
    const plain = build(capture, C)
    checkTraceCap(plain)
    // A valid reply padded with trailing whitespace (JSON allows it) to exactly LIT_JUDGE_REPLY_CHARS_MAX characters.
    const pad = (pmid: string, indices: number[]) => {
      const json = JSON.stringify({ verdicts: indices.map((i) => ({ passage_index: i, verdict: "does_not_entail", reason: `stub reason ${pmid}/${i}` })) })
      return json.padEnd(LIT_JUDGE_REPLY_CHARS_MAX, " ")
    }
    const stub = judgeStub(capture, plain, { reply: pad })
    const p = (await proposeEntailment(capture, C.claim.text, JUDGE, stub.deps)) as unknown as Obj
    const t = build(capture, C, { judge: p.judge, proposals: p.proposals, confirmations: reviewAll(plain) })
    checkTraceCap(t)
    for (const x of t.proposals as Obj[]) assert.ok(x.failure === null || /^reply_too_large/.test(x.failure), `${x.pmid}: ${x.failure}`)
  })
  it("(trace budget) 20 records near the per-record caps: the higher PMIDs become trace_cap; build, save and read agree", async () => {
    const { capture, pmids } = await twentyAtCaps()
    const t = build(capture, A)
    checkTraceCap(t)
    const capped = (t.records as Obj[]).filter((r) => r.reason === "trace_cap")
    assert.ok(capped.length > 0, "at least one record over the trace budget")
    assert.ok(capped.length < pmids.length, "the lower PMIDs are kept whole")
    // The 20 records are the same size, so the layout in ascending PMID order keeps the lowest and reduces the rest.
    const kept = (t.records as Obj[]).filter((r) => r.state === "available").map((r) => Number(r.pmid))
    assert.ok(Math.min(...capped.map((r) => Number(r.pmid))) > Math.max(...kept), "trace_cap records are the higher PMIDs")
    for (const r of capped) {
      assert.deepEqual([r.state, r.passages], ["unavailable", []])
      assert.match(r.ids.pmcid, /^PMC9\d+$/, "ids kept")
      assert.deepEqual(r.licence, { code: "CC BY", allowlisted: true }, "licence kept")
      assert.ok(Array.isArray(r.lineage.links) && r.lineage.links.length === 0, "links dropped")
    }
    const s = await pgliteStore()
    try {
      const run = await seedLitRun(s.db)
      const i = input(A) as unknown as Obj
      const saved = await saveLiteratureTrace(s.db, OWNER, run.runId, { candidateId: run.teriId, capture, claim: i.claim, judge: i.judge, proposals: [], confirmations: [] } as never)
      assert.ok(saved)
      const [read] = (await getLiteratureTraces(s.db, OWNER, run.runId, run.teriId))! as unknown as Obj[]
      assert.equal(canonical(read.trace), canonical(t), "the read (every check re-run, the record rebuilt) equals the build")
      assert.equal(canonical(build(capture, A)), canonical(t), "re-derivation gives the same result")
    } finally {
      await s.close()
    }
  })
})

/** crafted: a record at the span cap (all in its title) and the link cap, each RefSource at 1,000 characters. */
const atCaps = (x: string) =>
  addCites(x.replace(/(<ArticleTitle>)[\s\S]*?(<\/ArticleTitle>)/, `$1${"<i>a</i>".repeat(LIT_MARKUP_SPANS_PER_RECORD_MAX)}$2`), LIT_LINKS_PER_RECORD_MAX, 1_000)
/** The trace budget: canonical bytes within LIT_TRACE_BYTES_MAX; a trace_cap record keeps no passage. */
function checkTraceCap(t: Obj) {
  assert.ok(utf8(canonical(t)).length <= LIT_TRACE_BYTES_MAX, `${utf8(canonical(t)).length} ≤ ${LIT_TRACE_BYTES_MAX}`)
  for (const r of (t.records as Obj[]).filter((x) => x.reason === "trace_cap")) assert.deepEqual([r.state, r.passages], ["unavailable", []])
}
/**
 * crafted: 20 CC BY records traced through the library, each derived from 28724365 (own PMID 40000001+, PMCID
 * PMC9000001+, DOI 10.9999/crafted.N) and at the span and link caps.
 */
async function twentyAtCaps() {
  const pmids = Array.from({ length: 20 }, (_, i) => String(40_000_001 + i))
  const n = (pmid: string) => Number(pmid) - 40_000_000
  const pmcid = (pmid: string) => `PMC${9_000_000 + n(pmid)}`
  const doi = (pmid: string) => `10.9999/crafted.${n(pmid)}`
  const xml = recordedXml("28724365")
  const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })
  const s = service({
    over: (url) => {
      if (url.includes("/esearch.fcgi")) return json({ esearchresult: { count: "20", retmax: "20", retstart: "0", idlist: pmids } })
      if (url.includes("/idconv/")) {
        const ids = decodeURIComponent(new URL(url).searchParams.get("ids") ?? "").split(",")
        return json({ status: "ok", records: ids.map((p) => ({ doi: doi(p), pmcid: pmcid(p), pmid: Number(p), versions: [{ pmcid: `${pmcid(p)}.1`, doi: doi(p), current: true }], "requested-id": p })) })
      }
      const meta = /\/metadata\/(PMC\d+)\.1\.json$/.exec(url)
      if (meta) {
        const p = pmids.find((x) => pmcid(x) === meta[1])!
        return json({ pmcid: meta[1], version: 1, pmid: Number(p), doi: doi(p), is_retracted: false, license_code: "CC BY" })
      }
      const efetch = /efetch\.fcgi\?.*id=(\d+)/.exec(url)
      if (efetch) {
        const p = efetch[1]
        return new Response(atCaps(xml.replaceAll("28724365", p).replaceAll("PMC5518147", pmcid(p)).replaceAll("10.1186/s12891-017-1673-3", doi(p))), { status: 200 })
      }
      return undefined
    },
    discover: null,
  })
  const capture = (await traceLiterature(A.capture.options as never, s.deps)) as Capture
  assert.equal(capture.requests.filter((r) => r.kind === "efetch" && r.state === "fetched").length, 20, "all 20 records fetched within the artifact budget")
  return { capture, pmids }
}

describe("(security 1) caps: the span, link and reply caps are explicit", () => {
  it("are positive integers", () => {
    for (const v of [LIT_MARKUP_SPANS_PER_RECORD_MAX, LIT_LINKS_PER_RECORD_MAX, LIT_JUDGE_REPLY_CHARS_MAX, LIT_TRACE_BYTES_MAX]) assert.ok(Number.isInteger(v) && v > 0, String(v))
  })
})

describe("(13) cutoff", () => {
  it("a record first available (entrez) after the cutoff is unavailable after_cutoff", () => {
    const r = recordOf(build(asGap(withXml(A.capture, "28724365", (x) => setEntrez(x, "2026", "12", "10")))), "28724365")
    assert.deepEqual([r.state, r.reason, r.first_available], ["unavailable", "after_cutoff", "2026-12-10"])
  })
  it("a record first available on the cutoff is available", () => {
    assert.equal(recordOf(build(withXml(A.capture, "28724365", (x) => setEntrez(x, "2026", "12", "9"))), "28724365").state, "available")
  })
  it("the fixture's cutoff is Gate B v3's", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../services/stage1/gate_b/protocol_manifest.v3.json", import.meta.url), "utf8")) as Obj
    for (const f of [A, B, C]) assert.equal((f.capture.options as Obj).cutoff, manifest.rules.cutoff)
  })
})

describe("(9) identifier pair checks at build", () => {
  const editRequest = (capture: Capture, kind: string, edit: (body: string) => string): Capture => ({
    ...capture,
    requests: capture.requests.map((r) => (r.kind === kind && r.bytes ? { ...r, bytes: utf8(edit(text(r.bytes))) } : { ...r })),
  })
  it("a record whose PMID differs from the one asked for: identifier_conflict", () => {
    const capture = withXml(A.capture, "28724365", (x) => x.replace('<PMID Version="1">28724365</PMID>', '<PMID Version="1">28724366</PMID>'))
    const r = (build(asGap(capture)).records as Obj[]).find((x) => x.pmid === "28724365")!
    assert.deepEqual([r.state, r.reason], ["unavailable", "identifier_conflict"])
    assert.ok(holds(r.ids.stated, "28724366"), "each value and its source kept")
  })
  it("an idconv DOI differing from the record's: identifier_conflict", () => {
    const r = recordOf(build(asGap(editRequest(A.capture, "idconv", (b) => b.replaceAll("10.1186/s12891-017-1673-3", "10.1186/s12891-017-9999-9")), true)), "28724365")
    assert.deepEqual([r.state, r.reason], ["unavailable", "identifier_conflict"])
  })
  it("a case-only DOI difference passes through doiKey", () => {
    const r = recordOf(build(editRequest(A.capture, "idconv", (b) => b.replaceAll("10.1186/s12891-017-1673-3", "10.1186/S12891-017-1673-3"))), "28724365")
    assert.equal(r.state, "available")
  })
  it("PMC metadata naming another PMID: identifier_conflict", () => {
    const r = recordOf(build(asGap(withMeta(A.capture, "PMC5518147.1", (m) => ({ ...m, pmid: 28724366 })), true)), "28724365")
    assert.deepEqual([r.state, r.reason], ["unavailable", "identifier_conflict"])
  })
  it("a record's ArticleIdList naming another PMCID: identifier_conflict", () => {
    const capture = withXml(A.capture, "28724365", (x) => x.replace('<ArticleId IdType="pmc">PMC5518147</ArticleId>', '<ArticleId IdType="pmc">PMC5518148</ArticleId>'))
    assert.equal(recordOf(build(asGap(capture)), "28724365").reason, "identifier_conflict")
  })
  it("(security 7) MedlineCitation/PMID 28724365 with ArticleId pubmed 99999999: identifier_conflict, not available", () => {
    const capture = withXml(A.capture, "28724365", (x) => x.replace('<ArticleId IdType="pubmed">28724365</ArticleId>', '<ArticleId IdType="pubmed">99999999</ArticleId>'))
    const r = recordOf(build(asGap(capture)), "28724365")
    assert.deepEqual([r.state, r.reason], ["unavailable", "identifier_conflict"])
  })
  it("(security 7) PMC metadata stating version 2 for the idconv current version 1: identifier_conflict", () => {
    const r = recordOf(build(asGap(withMeta(A.capture, "PMC5518147.1", (m) => ({ ...m, version: 2 })), true)), "28724365")
    assert.deepEqual([r.state, r.reason], ["unavailable", "identifier_conflict"])
  })
})

describe("build refusals (caller input)", () => {
  it("terms with a licence off the allowlist are restricted", () => {
    const terms = A.terms.map((t) => (t.source === "ncbi_eutils" ? { ...t, licence: "CC-BY-4.0" } : t))
    assert.throws(() => build(A.capture, A, { terms }), fails("restricted"))
  })
  it("a claim over 1,000 characters is invalid", () => {
    assert.throws(() => build(A.capture, A, { claim: { ...A.claim, text: "x".repeat(1001) } }), fails("invalid"))
  })
  it("a confirmation on a missing passage or record is invalid", () => {
    assert.throws(() => build(A.capture, A, { confirmations: [confirm("28724365", 99)] }), fails("invalid"))
    assert.throws(() => build(A.capture, A, { confirmations: [confirm("31621054", 0)] }), fails("invalid"), "a record with no passage")
    assert.throws(() => build(A.capture, A, { confirmations: [confirm("99999999", 1)] }), fails("invalid"))
  })
  it("the allowlist names the contract's licences", () => {
    for (const l of ["PMC:CC BY", "PMC:CC0", "NLM-terms-2019-05-21"]) assert.ok(REDISTRIBUTABLE_LICENCES.includes(l), l)
    assert.ok(!REDISTRIBUTABLE_LICENCES.includes("PMC:CC BY-NC"))
  })
  it("an analogue subject with no basis (null or empty) is invalid (Amendment: analogue basis)", () => {
    for (const basis of [null, ""]) assert.throws(() => build(A.capture, A, { claim: { ...A.claim, subject: { ...A.claim.subject, basis } } }), fails("invalid"))
  })
})

describe("(security 6, I5) a hand-made capture breaking the trace's own limits is refused", () => {
  it("an attempt after a stop", () => {
    const requests = C.capture.requests.map((r, i) =>
      i === 3 ? { ...r, state: "not_requested", reason: "stopped: cancelled", attempts: 0, http_status: null, retrieved_at: null, bytes: null } : { ...r }
    )
    assert.equal(C.capture.requests[3].kind, "efetch")
    assert.ok(requests.slice(4).some((r) => r.state === "fetched" && r.attempts > 0), "later requests were attempted")
    assert.throws(() => build({ ...C.capture, requests } as unknown as Capture, C), fails("invalid"))
  })
  it("5 efetch bodies of ~1 MiB each (over the 4 MiB trace budget)", () => {
    let capture = C.capture
    for (const pmid of ["28724365", "31885755", "34721377", "36226244", "41037123"]) {
      capture = withXml(capture, pmid, (x) => {
        const padded = x.replace("</PubmedArticleSet>", `</PubmedArticleSet>${"\n".repeat(1_040_000 - utf8(x).length)}`)
        assert.equal(utf8(padded).length, 1_040_000)
        return padded
      })
    }
    assert.throws(() => build(capture, C), (e: unknown) => e instanceof LiteratureRecordError && ["invalid", "over_cap"].includes(e.kind))
  })
  it("a 500 KB discovery URL never yields a trace over LIT_TRACE_BYTES_MAX nor a raw error", () => {
    const capture = {
      options: { ...structuredClone(B.capture.options) },
      requests: [{ ...B.capture.requests[0], bytes: zeroSearch }],
      discovery: { ...structuredClone(B.capture.discovery as Obj), results: [{ rank: 1, url: `https://example.org/${"a".repeat(500_000)}` }] },
    } as unknown as Capture
    let t: Obj | null = null
    try {
      t = build(capture, B)
    } catch (e) {
      assert.ok(e instanceof LiteratureRecordError && ["invalid", "over_cap"].includes(e.kind), `a LiteratureRecordError, got ${String(e)}`)
    }
    if (t) assert.ok(utf8(canonical(t)).length <= LIT_TRACE_BYTES_MAX, `${utf8(canonical(t)).length} bytes`)
  })
})

// ---------- the judge's proposals in the build (I6) ----------

describe("(I6) proposals never decide", () => {
  it("proposals all does_not_entail with no confirmation: pending_review, independent_observations null", async () => {
    const stub = judgeStub(A.capture, A_PLAIN, { verdict: () => "does_not_entail" })
    const p = (await proposeEntailment(A.capture, A.claim.text, JUDGE, stub.deps)) as unknown as Obj
    const t = build(A.capture, A, { judge: p.judge, proposals: p.proposals })
    assert.equal(t.judge.state, "used")
    assert.deepEqual([t.resolution.state, t.resolution.independent_observations], ["pending_review", null])
  })
  it("proposals all entails with no confirmation: still pending_review; with confirmations the same resolution as without proposals", async () => {
    const stub = judgeStub(A.capture, A_PLAIN, { verdict: () => "entails" })
    const p = (await proposeEntailment(A.capture, A.claim.text, JUDGE, stub.deps)) as unknown as Obj
    assert.equal(build(A.capture, A, { judge: p.judge, proposals: p.proposals }).resolution.state, "pending_review")
    const withP = build(A.capture, A, { judge: p.judge, proposals: p.proposals, confirmations: A_CONFIRMED })
    const without = build(A.capture, A, { confirmations: A_CONFIRMED })
    assert.equal(canonical(withP.resolution), canonical(without.resolution))
  })
  it("a confirmation overriding a proposal wins, and both are kept", async () => {
    const stub = judgeStub(A.capture, A_PLAIN, { verdict: () => "does_not_entail" })
    const p = (await proposeEntailment(A.capture, A.claim.text, JUDGE, stub.deps)) as unknown as Obj
    const t = build(A.capture, A, { judge: p.judge, proposals: p.proposals, confirmations: [confirm("28724365", RESULTS, "entails", "the user disagrees")] })
    assert.equal(t.resolution.state, "linked")
    const v = (t.proposals[0].verdicts as Obj[]).find((x) => x.passage_index === RESULTS)!
    assert.equal(v.verdict, "does_not_entail", "the proposal is kept as proposed")
    assert.equal(t.confirmations[0].verdict, "entails")
  })
})

// ---------- storage ----------

const save = (s: Store, t: LitRun, f: Fixture, over: Partial<{ candidateId: string; capture: Capture; claim: Obj; judge: Obj; proposals: Obj[]; confirmations: Obj[]; owner: string; runId: string }> = {}) =>
  saveLiteratureTrace(s.db, over.owner ?? OWNER, over.runId ?? t.runId, {
    candidateId: over.candidateId ?? t.teriId,
    capture: over.capture ?? f.capture,
    claim: over.claim ?? structuredClone(f.claim),
    judge: over.judge ?? input(f).judge,
    proposals: over.proposals ?? [],
    confirmations: over.confirmations ?? [],
  } as never)

for (const [driver, open] of STORES) {
  describe(`(12) storage through ${driver}`, () => {
    let s: Store
    let t: LitRun
    let aId: string
    before(async () => {
      s = await open()
      t = await seedLitRun(s.db)
    })
    after(async () => s.close())

    it("saves claim A in one statement and reads it back in one, with passages and their texts", async () => {
      const calls = s.counter?.calls ?? 0
      const saved = await save(s, t, A, { confirmations: A_CONFIRMED })
      assert.ok(saved)
      aId = saved.traceId
      if (s.counter) assert.equal(s.counter.calls - calls, 1, "one statement saves")
      const mid = s.counter?.calls ?? 0
      const read = await getLiteratureTraces(s.db, OWNER, t.runId, t.teriId)
      if (s.counter) assert.equal(s.counter.calls - mid, 1, "one statement reads")
      assert.ok(read)
      assert.equal(read.length, 1)
      const r = read[0] as unknown as Obj
      assert.deepEqual([r.traceId, r.runId, r.candidateId], [aId, t.runId, t.teriId])
      const expected = build(A.capture, A, { confirmations: A_CONFIRMED })
      assert.equal(canonical(r.trace), canonical(expected))
      assert.equal(r.traceSha256, sha256(canonical(expected)))
      const xml = recordedXml("28724365")
      const texts = [titleText(xml), ...abstractSections(xml).map((x) => x.text)]
      assert.deepEqual(r.passages, texts.map((tx, i) => ({ pmid: "28724365", passage_index: i, text: tx })))
      assert.ok(r.passages[RESULTS].text.includes(NEGATED), "the negated sentence survives save and read")
      const stored = await storedArtifacts(s.pg)
      for (const q of A.capture.requests) assert.deepEqual(Buffer.from(stored.get(sha256(q.bytes!))!), Buffer.from(q.bytes!), `${q.url} stored byte for byte`)
    })
    it("a replayed save returns the same id and adds nothing", async () => {
      const before = await counts(s.pg)
      assert.deepEqual(await save(s, t, A, { confirmations: A_CONFIRMED }), { traceId: aId })
      assert.deepEqual(await counts(s.pg), before)
    })
    it("claim B saves no XML and no Exa byte; its read is unresolved no_available_record", async () => {
      const saved = await save(s, t, B)
      assert.ok(saved)
      const stored = await storedArtifacts(s.pg)
      assert.ok(!stored.has((B.capture.discovery as Obj).response_sha256))
      const read = (await getLiteratureTraces(s.db, OWNER, t.runId, t.teriId))! as unknown as Obj[]
      const b = read.find((x) => x.traceId === saved.traceId)!
      assert.deepEqual([b.trace.resolution.state, b.trace.resolution.reason, b.passages], ["unresolved", "no_available_record", []])
      assert.deepEqual(read.map((x) => x.traceId), [aId, saved.traceId], "created order")
    })
    it("UPDATE and a direct DELETE are refused; a run delete cascades", async () => {
      await assert.rejects(s.pg.query(`UPDATE literature_traces SET created_at = now() WHERE id = $1`, [aId]))
      await assert.rejects(s.pg.query(`DELETE FROM literature_traces WHERE id = $1`, [aId]))
      assert.ok(await storedRow(s.pg, aId))
      const other = await seedLitRun(s.db)
      const id = (await save(s, other, A, { runId: other.runId }))!.traceId
      await s.pg.query(`DELETE FROM runs WHERE id = $1`, [other.runId])
      assert.equal(await storedRow(s.pg, id), undefined)
    })
    it("a 9th trace for one candidate is over_cap, nothing written (8 per candidate)", async () => {
      const own = await seedLitRun(s.db)
      for (let n = 1; n <= 8; n++) assert.ok(await save(s, own, A, { runId: own.runId, confirmations: [confirm("28724365", RESULTS, "entails", `variant ${n}`)] }))
      const before = await counts(s.pg)
      await assert.rejects(save(s, own, A, { runId: own.runId, confirmations: [confirm("28724365", RESULTS, "entails", "variant 9")] }), fails("over_cap"))
      assert.deepEqual(await counts(s.pg), before)
    })
    it("another owner's run, a candidate not in the run, or a non-uuid id is null, nothing written", async () => {
      const other = await seedLitRun(s.db, OTHER)
      const before = await counts(s.pg)
      assert.equal(await save(s, t, A, { owner: OTHER }), null)
      assert.equal(await save(s, t, A, { candidateId: other.teriId }), null)
      assert.equal(await save(s, t, A, { candidateId: "not-a-uuid" }), null)
      assert.equal(await save(s, t, A, { runId: "not-a-uuid" }), null)
      assert.equal(await getLiteratureTraces(s.db, OTHER, t.runId, t.teriId), null)
      assert.equal(await getLiteratureTraces(s.db, OWNER, t.runId, other.teriId), null)
      assert.equal(await getLiteratureTraces(s.db, OWNER, t.runId, "not-a-uuid"), null)
      assert.deepEqual(await getLiteratureTraces(s.db, OTHER, other.runId, other.teriId), [])
      assert.deepEqual(await counts(s.pg), before)
    })
    it("(I7) a claim disease other than the run's, or a candidate subject naming another drug, is refused invalid, nothing written", async () => {
      const own = await seedLitRun(s.db)
      const before = await counts(s.pg)
      const t2d = { mondo_id: "MONDO:0005148", name: "Type 2 diabetes mellitus" }
      await assert.rejects(save(s, own, A, { runId: own.runId, claim: { ...A.claim, disease: t2d } }), fails("invalid"))
      await assert.rejects(save(s, own, A, { runId: own.runId, claim: { ...A.claim, disease: { ...RA, name: "rheumatoid arthritis" } } }), fails("invalid"), "exact strings")
      await assert.rejects(save(s, own, B, { runId: own.runId, claim: { ...B.claim, subject: { ...B.claim.subject, drug_name: "Azathioprine" } } }), fails("invalid"))
      await assert.rejects(save(s, own, B, { runId: own.runId, candidateId: own.azaId }), fails("invalid"), "Teriflunomide named as the candidate of the Azathioprine row")
      assert.deepEqual(await counts(s.pg), before)
      assert.ok(await save(s, own, A, { runId: own.runId, candidateId: own.azaId }), "an analogue subject may name another drug")
    })
    it("a confirmation on a missing passage is refused, nothing written", async () => {
      const own = await seedLitRun(s.db)
      const before = await counts(s.pg)
      await assert.rejects(save(s, own, A, { runId: own.runId, confirmations: [confirm("28724365", 99)] }), fails("invalid"))
      assert.deepEqual(await counts(s.pg), before)
    })
    it("a refused save of a capture with new artifacts writes no artifact", async () => {
      const own = await seedLitRun(s.db)
      const capture = withXml(A.capture, "28724365", (x) => setSection(x, "CONCLUSIONS", "crafted bytes no save has stored"))
      const before = await counts(s.pg)
      await assert.rejects(save(s, own, A, { runId: own.runId, capture, claim: { ...A.claim, disease: { mondo_id: "MONDO:0005148", name: "Type 2 diabetes mellitus" } } }))
      assert.deepEqual(await counts(s.pg), before)
    })
    it("(security 8) a capture whose retrieved_at is 10 minutes ahead of the database clock is refused, nothing written", async () => {
      const own = await seedLitRun(s.db)
      const start = Date.now() + 10 * 60_000
      const capture = { ...A.capture, requests: A.capture.requests.map((r, i) => ({ ...r, retrieved_at: new Date(start + i * 500).toISOString() })) } as Capture
      const before = await counts(s.pg)
      await assert.rejects(save(s, own, A, { runId: own.runId, capture }), fails("invalid", "retrieved_at"))
      assert.deepEqual(await counts(s.pg), before)
    })
    it("exporting a run holding a literature trace is refused unsupported_version, nothing written", async () => {
      const before = await exportCount(s.pg)
      await assert.rejects(exportDossier(s.db, OWNER, t.runId, exportOptions({ asOfSeq: 0 })), (e: unknown) => {
        isKind("unsupported_version")(e)
        assert.ok((e as Error).message.includes("literature_traces"), (e as Error).message)
        return true
      })
      assert.equal(await exportCount(s.pg), before)
    })
    if (driver === "neon-http") {
      it("a literature trace landing between the export's load and its insert: unsupported_version, no export row", async () => {
        const run = await seedRun(s.db)
        let fired = false
        s.hook!.before = async (sql) => {
          if (fired || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
          fired = true
          assert.ok(await save(s, { runId: run.runId, teriId: run.candidateId, azaId: run.controlId }, A, { runId: run.runId, candidateId: run.candidateId }))
        }
        const before = await exportCount(s.pg)
        try {
          await assert.rejects(exportDossier(s.db, OWNER, run.runId, exportOptions({ asOfSeq: 0 })), (e: unknown) => {
            isKind("unsupported_version")(e)
            assert.ok((e as Error).message.includes("literature_traces"), (e as Error).message)
            return true
          })
        } finally {
          s.hook!.before = null
        }
        assert.ok(fired, "the trace landed before the guarded insert")
        assert.equal(await exportCount(s.pg), before)
      })
    }
  })

  describe(`(9, 16) read-side asserts through ${driver}, each tripped alone`, () => {
    let s: Store
    let proposals: Obj
    before(async () => {
      s = await open()
      const stub = judgeStub(A.capture, A_PLAIN, { verdict: (_p, i) => (i === RESULTS ? "entails" : "does_not_entail") })
      proposals = (await proposeEntailment(A.capture, A.claim.text, JUDGE, stub.deps)) as unknown as Obj
    })
    after(async () => s.close())

    /** A fresh run with claim A saved (judge proposals and confirmations); returns the read after `edit` on the stored side. */
    const readAfter = async (edit: (traceId: string, t: LitRun) => Promise<void>, f: Fixture = A) => {
      const t = await seedLitRun(s.db)
      const saved = await save(s, t, f, f === A ? { judge: proposals.judge, proposals: proposals.proposals, confirmations: A_CONFIRMED } : {})
      assert.ok(saved)
      assert.equal((await getLiteratureTraces(s.db, OWNER, t.runId, t.teriId))!.length, 1, "reads clean before the edit")
      await edit(saved.traceId, t)
      return () => getLiteratureTraces(s.db, OWNER, t.runId, t.teriId)
    }
    const editing = (edit: (x: Obj) => void, hash?: string) => (id: string) => editTrace(s.pg, id, edit, hash)
    const rec = (x: Obj, pmid = "28724365") => (x.records as Obj[]).find((r) => r.pmid === pmid)!

    const cases: [string, RegExp | undefined, (id: string, t: LitRun) => Promise<void>, Fixture?][] = [
      ["another PMID", /pmid/i, editing((x) => void (rec(x).pmid = "28724366"))],
      ["another DOI", /doi/i, editing((x) => void (rec(x).ids.doi = "10.1186/s12891-017-9999-9"))],
      ["a malformed DOI", /doi/i, editing((x) => void (rec(x).ids.doi = "doi:not-a-doi"))],
      ["another PMCID", /pmcid/i, editing((x) => void (rec(x).ids.pmcid = "PMC5518148"))],
      ["a malformed PMCID", /pmcid/i, editing((x) => void (rec(x).ids.pmcid = "PMC0"))],
      ["a passage sha256", /sha256|passage/i, editing((x) => void (rec(x).passages[RESULTS].sha256 = "0".repeat(64)))],
      [
        "another record's artifact",
        undefined,
        editing((x) => {
          const esearch = (x.requests as Obj[]).find((r) => r.kind === "esearch")!
          rec(x).artifact = { ...esearch.artifact }
        }),
      ],
      [
        "a judge reply edited to another verdict",
        /verdict|reply|proposal/i,
        editing((x) => {
          const reply = JSON.parse(x.proposals[0].reply)
          const v = (reply.verdicts as Obj[]).find((y) => y.passage_index === RESULTS)!
          v.verdict = "does_not_entail"
          x.proposals[0].reply = JSON.stringify(reply)
        }),
      ],
      ["the trace hash", /hash|sha256/i, editing((x) => void (x.calls_max = 135), "0".repeat(64))],
      ["the claim's disease", /disease/i, editing((x) => void (x.claim.disease = { mondo_id: "MONDO:0005148", name: "Type 2 diabetes mellitus" }))],
      ["a candidate subject naming another drug", /drug|subject|candidate/i, editing((x) => void (x.claim.subject.drug_name = "Azathioprine")), B],
      ["the resolution", undefined, editing((x) => void (x.resolution = { state: "pending_review", reason: null, cites: [], independent_observations: null }))],
      ["independent_observations", undefined, editing((x) => void (x.resolution.independent_observations = 2))],
      ["a retraction cleared (C)", undefined, editing((x) => void (rec(x, "36226244").lineage.retracted = null)), C],
      ["an available record made unavailable", undefined, editing((x) => void Object.assign(rec(x), { state: "unavailable", reason: "not_in_pmc", passages: [] }))],
    ]
    for (const [name, re, edit, f] of cases) {
      it(name, async () => {
        const read = await readAfter(edit, f ?? A)
        await assert.rejects(read(), trips(re))
      })
    }
    it("artifact content edited under its key: artifact hash differs", async () => {
      const target = A.capture.requests.find((r) => r.kind === "efetch")!
      const key = sha256(target.bytes!)
      const tamper = async (content: Uint8Array) => {
        const checks = (await s.pg.query<{ conname: string; def: string }>(
          `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'evidence_artifacts'::regclass AND contype = 'c'`
        )).rows
        for (const c of checks) await s.pg.exec(`ALTER TABLE evidence_artifacts DROP CONSTRAINT "${c.conname}"`)
        try {
          await withUserTriggersOff(s.pg, "evidence_artifacts", `UPDATE evidence_artifacts SET content = $1 WHERE sha256 = $2`, [content, key])
        } finally {
          for (const c of checks) await s.pg.exec(`ALTER TABLE evidence_artifacts ADD CONSTRAINT "${c.conname}" ${c.def} NOT VALID`)
        }
      }
      const read = await readAfter(async () => {
        const edited = new Uint8Array(target.bytes!)
        edited[edited.length - 2] = 0x20
        await tamper(edited)
      })
      try {
        await assert.rejects(read(), trips(/artifact|hash|sha256/i))
      } finally {
        await tamper(target.bytes!)
      }
    })
    it("a stored schema_version other than 1 is unsupported_version", async () => {
      const read = await readAfter(editing((x) => void (x.schema_version = 2)))
      await assert.rejects(read(), fails("unsupported_version"))
    })
  })
}

// ---------- replay ----------

describe("(8) replay with no network and no judge, through a new connection", () => {
  const dir = mkdtempSync(join(tmpdir(), "literature-replay-"))
  after(() => rmSync(dir, { recursive: true, force: true }))
  it("getLiteratureTraces over a reopened store and buildLiteratureTrace over the fixture give identical bytes and passages", async () => {
    let t: LitRun
    const cConf = reviewAll(C_PLAIN, ["36226244"])
    const first = await pgliteStore(dir)
    try {
      t = await seedLitRun(first.db)
      assert.ok(await save(first, t, A, { confirmations: A_CONFIRMED }))
      assert.ok(await save(first, t, B))
      assert.ok(await save(first, t, C, { confirmations: cConf }))
    } finally {
      await first.close()
    }
    const calls = net.calls()
    const again = await pgliteStore(dir)
    try {
      const read = (await getLiteratureTraces(again.db, OWNER, t.runId, t.teriId))! as unknown as Obj[]
      assert.equal(read.length, 3)
      const want = [build(A.capture, A, { confirmations: A_CONFIRMED }), build(B.capture, B), build(C.capture, C, { confirmations: cConf })]
      assert.deepEqual(read.map((r) => canonical(r.trace)), want.map((w) => canonical(w)))
      assert.deepEqual(read.map((r) => [r.trace.resolution.state, r.trace.resolution.reason]), [["linked", null], ["unresolved", "no_available_record"], ["unresolved", "entailing_records_excluded"]])
      const stored = await storedArtifacts(again.pg)
      // Every passage text of C re-derived here from the stored bytes, by our own decoder, and matched by sha256.
      for (const p of read[2].passages as Obj[]) {
        const r = recordOf(read[2].trace, p.pmid)
        const xml = text(stored.get(r.artifact.sha256)!)
        const texts = [titleText(xml), ...abstractSections(xml).map((x) => x.text)]
        assert.equal(p.text, texts[p.passage_index], `${p.pmid}/${p.passage_index}`)
        assert.equal(sha256(utf8(p.text)), r.passages[p.passage_index].sha256)
      }
    } finally {
      await again.close()
    }
    assert.equal(net.calls(), calls, "0 fetch calls")
  })
})

// ---------- Gate B held-out data (failure case 14) ----------

describe("(14) Gate B held-out data (013p)", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../services/stage1/gate_b/protocol_manifest.v3.json", import.meta.url), "utf8")) as Obj
  const spec = JSON.parse(readFileSync(new URL("../../services/stage1/gate_b/protocol_spec.v3.json", import.meta.url), "utf8")) as Obj
  const dossier = (manifest.cases as Obj[]).filter((c) => c.track === "dossier")
  it("the fixture's disease is the saved run's, and a development demonstration case in the frozen v3 manifest", () => {
    for (const f of [A, B, C]) assert.deepEqual(f.claim.disease, RA)
    assert.equal(CANDIDATE_FIXTURE.result.disease.mondo_id, RA.mondo_id)
    assert.ok(dossier.some((c) => c.partition === "calibration") && dossier.some((c) => c.partition === "held_out"), "the manifest has both partitions")
    const cases = dossier.filter((c) => c.case_id === RA.mondo_id)
    assert.equal(cases.length, 1)
    assert.deepEqual([cases[0].partition, cases[0].demonstration], ["development", true])
    assert.ok((spec.demonstration_cases as Obj[]).some((c) => c.case_id === RA.mondo_id))
  })
  it("no calibration or held-out case id appears in any fixture file, query or claim", () => {
    const blocked = dossier.filter((c) => c.partition !== "development").map((c) => c.case_id as string)
    assert.ok(blocked.length >= 45)
    for (const file of fixtureFiles()) {
      const body = Buffer.from(fixtureBytes(file)).toString("latin1")
      for (const id of blocked) assert.ok(!body.includes(id) && !body.includes(id.replace(":", "_")), `${file} names ${id}`)
    }
  })
  it("the only disease the queries and claims name is rheumatoid arthritis", () => {
    for (const f of [A, B, C]) {
      const q = (f.capture.options as Obj).query
      assert.deepEqual([...q.pubmed.matchAll(/"([^"]+)"\[mh\]/g)].map((m) => m[1]), ["arthritis, rheumatoid"])
      if (q.discovery) assert.match(q.discovery, /rheumatoid arthritis/)
      assert.match(f.claim.text, /rheumatoid arthritis/)
    }
    assert.equal(fixtureJson("capture.extra.json").dup[0].ids[0], "PMC5518147")
  })
})
