// 010c1, licences scoped by source kind (failure case 12, first half): LICENCES_BY_SOURCE, licenceAllowed, the
// redistributable list as their union, and saveClaim / saveTrialSearch refusing a licence the source kind does not
// allow (restricted, nothing written). Written from the slice contract by an independent author.

import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { EvidenceRecordError, LICENCES_BY_SOURCE, REDISTRIBUTABLE_LICENCES, getCandidateClaims, licenceAllowed, saveClaim } from "../lib/evidence-records"
import { LiteratureRecordError, buildLiteratureTrace, getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import { getTrialSearches, saveTrialSearch } from "../lib/trial-records"
import { CLAIMS, OWNER, aravaClaim, blockNetwork, canonical, pgliteStore, reset, saveCandidate, sha256, withUserTriggersOff, CANDIDATE_FIXTURE, type NetworkBlock, type Obj, type Store } from "./_dossier"
import { editTrace, fixtureJson as litJson, input as litInput, loadFixture as litFixture, seedLitRun } from "./_literature-010b"
import { editSearch, loadFixture as trialFixture, seedTrialRun } from "./_trials"
import { createRun } from "../lib/runs"

const CTGOV = "ClinicalTrials.gov-terms-2023-01-31"
const NLM = "NLM-terms-2019-05-21"
const LIT_TERMS = litJson("capture.a.json").terms as Obj[]
const litAttribution = (source: string) => LIT_TERMS.find((t) => t.source === source)!.attribution as string

const EXPECTED: Record<string, string[]> = {
  openfda_drug_label: ["CC0-1.0"],
  clinicaltrials_gov: [CTGOV],
  ncbi_eutils: [NLM],
  pmc_cloud: [NLM],
  pubmed_record: ["PMC:CC BY", "PMC:CC0"],
}

async function rowCounts(s: Store): Promise<number[]> {
  const n = async (t: string) => Number((await s.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n)
  return [await n("evidence_artifacts"), await n("claim_records"), await n("evidence_records"), await n("trial_searches")]
}

const restricted = (e: unknown) => {
  assert.ok(e instanceof EvidenceRecordError, `EvidenceRecordError, got ${String(e)}`)
  assert.equal(e.kind, "restricted", e.message)
  return true
}

describe("LICENCES_BY_SOURCE", () => {
  it("holds the contract's licences per source kind, exactly those five kinds", () => {
    assert.deepEqual(Object.keys(LICENCES_BY_SOURCE).sort(), Object.keys(EXPECTED).sort())
    for (const [k, v] of Object.entries(EXPECTED)) assert.deepEqual([...(LICENCES_BY_SOURCE as Obj)[k].licences].sort(), [...v].sort(), k)
  })
  it("each kind carries its attribution: openFDA's, and the CT.gov and NLM texts verbatim", () => {
    assert.equal(LICENCES_BY_SOURCE.openfda_drug_label.attribution, "Source: openFDA, U.S. Food and Drug Administration; CC0 1.0.")
    assert.equal(LICENCES_BY_SOURCE.clinicaltrials_gov.attribution, trialFixture("azathioprine").terms.attribution)
    assert.equal(LICENCES_BY_SOURCE.ncbi_eutils.attribution, litAttribution("ncbi_eutils"))
    assert.equal(LICENCES_BY_SOURCE.pmc_cloud.attribution, litAttribution("pmc_cloud"))
    assert.ok(LICENCES_BY_SOURCE.pubmed_record.attribution.length > 0)
    assert.ok(!("exa" in LICENCES_BY_SOURCE), "nothing of Exa is stored, so it has no licence entry")
  })
  it("REDISTRIBUTABLE_LICENCES is the sorted union of every kind's licences", () => {
    const union = [...new Set(Object.values(EXPECTED).flat())].sort()
    assert.deepEqual([...REDISTRIBUTABLE_LICENCES], union)
    assert.deepEqual([...REDISTRIBUTABLE_LICENCES], [...new Set(Object.values(LICENCES_BY_SOURCE).flatMap((v) => [...v.licences]))].sort())
  })
  it("licenceAllowed: each kind allows its own licences and refuses every other redistributable one", () => {
    for (const [k, allowed] of Object.entries(EXPECTED)) {
      for (const l of REDISTRIBUTABLE_LICENCES) assert.equal(licenceAllowed(k as keyof typeof LICENCES_BY_SOURCE, l), allowed.includes(l), `${k} ${l}`)
      for (const l of ["CC-BY-NC-4.0", "", "cc0-1.0", "Exa-terms-of-service"]) assert.equal(licenceAllowed(k as keyof typeof LICENCES_BY_SOURCE, l), false, `${k} ${l}`)
    }
  })
})

describe("saving under a licence its source kind does not allow", () => {
  let s: Store
  let net: NetworkBlock
  let runId: string
  let candidateId: string
  before(async () => {
    net = blockNetwork()
    s = await pgliteStore()
  })
  after(async () => {
    await s.close()
    assert.equal(net.calls(), 0)
    net.restore()
  })
  beforeEach(async () => {
    await reset(s.pg)
    runId = await createRun(s.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep" })
    candidateId = await saveCandidate(s.db, OWNER, runId, { list: "candidates", drugEcId: CANDIDATE_FIXTURE.result.candidates[0].drug_ec_id })
  })

  it("an openFDA passage labelled with the ClinicalTrials.gov terms is refused restricted and nothing is written", async () => {
    assert.equal(CLAIMS.source.kind, "openfda_drug_label")
    const i = aravaClaim(0, candidateId)
    for (const e of i.evidence) e.terms = { ...e.terms, licence: CTGOV, url: "https://clinicaltrials.gov/about-site/terms-conditions" }
    const before = await rowCounts(s)
    await assert.rejects(saveClaim(s.db, OWNER, runId, i), restricted)
    assert.deepEqual(await rowCounts(s), before)
  })
  it("an openFDA passage labelled NLM or PMC:CC BY is refused too", async () => {
    for (const licence of [NLM, "PMC:CC BY"]) {
      const i = aravaClaim(0, candidateId)
      for (const e of i.evidence) e.terms = { ...e.terms, licence }
      await assert.rejects(saveClaim(s.db, OWNER, runId, i), restricted, licence)
    }
    assert.deepEqual((await rowCounts(s)).slice(1, 3), [0, 0])
  })
  it("the same claim under CC0-1.0 (the recorded openFDA terms) still saves", async () => {
    const i = aravaClaim(0, candidateId)
    assert.equal(i.evidence[0].terms.licence, "CC0-1.0")
    const ids = await saveClaim(s.db, OWNER, runId, i)
    assert.ok(ids?.claimId)
    assert.equal((await rowCounts(s))[1], 1)
  })
  it("a trial search whose terms carry a licence ClinicalTrials.gov does not allow is refused and nothing is written", async () => {
    const t = await seedTrialRun(s.db)
    const aza = trialFixture("azathioprine")
    const before = await rowCounts(s)
    await assert.rejects(saveTrialSearch(s.db, OWNER, t.runId, { candidateId: t.azaId, capture: aza.capture, terms: { ...aza.terms, licence: "CC0-1.0" } }))
    assert.deepEqual(await rowCounts(s), before)
    assert.deepEqual(await getTrialSearches(s.db, OWNER, t.runId, t.azaId), [])
    // And under its own terms it saves.
    assert.ok(await saveTrialSearch(s.db, OWNER, t.runId, { candidateId: t.azaId, capture: aza.capture, terms: aza.terms }))
  })
})

// ---------- review additions: the read side re-checks every licence against its source kind ----------

const notAllowedFor = (source: string) => (e: unknown) => {
  assert.ok(e instanceof AssertionError, `AssertionError, got ${String(e)}`)
  assert.ok(e.message.includes(`licence not allowed for ${source}`), e.message)
  return true
}

describe("pubmed_record's attribution", () => {
  it("is its own: it names the article's authors and its PMC licence, and is not NCBI's or PMC Cloud's", () => {
    const a = LICENCES_BY_SOURCE.pubmed_record.attribution
    assert.match(a, /author/i)
    assert.match(a, /PMC/)
    assert.match(a, /licen[cs]e/i)
    assert.notEqual(a, LICENCES_BY_SOURCE.ncbi_eutils.attribution)
    assert.notEqual(a, LICENCES_BY_SOURCE.pmc_cloud.attribution)
  })
})

describe("stored rows edited to a licence their source kind does not allow (hashes recomputed)", () => {
  let s: Store
  let net: NetworkBlock
  before(async () => {
    net = blockNetwork()
    s = await pgliteStore()
  })
  after(async () => {
    await s.close()
    net.restore()
  })
  beforeEach(async () => reset(s.pg))

  it("an openFDA evidence record edited to the ClinicalTrials.gov terms: the read asserts, naming openfda_drug_label", async () => {
    const runId = await createRun(s.db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep" })
    const candidateId = await saveCandidate(s.db, OWNER, runId, { list: "candidates", drugEcId: CANDIDATE_FIXTURE.result.candidates[0].drug_ec_id })
    const ids = (await saveClaim(s.db, OWNER, runId, aravaClaim(0, candidateId)))!
    await getCandidateClaims(s.db, OWNER, runId, candidateId)
    const rows = (await s.pg.query<Obj>(`SELECT id, record FROM evidence_records WHERE claim_id = $1 ORDER BY ordinal`, [ids.claimId])).rows
    const records = rows.map((r, n) => (n === 0 ? { ...r.record, terms: { ...r.record.terms, licence: CTGOV } } : r.record))
    const claim = (await s.pg.query<Obj>(`SELECT claim FROM claim_records WHERE id = $1`, [ids.claimId])).rows[0].claim
    await withUserTriggersOff(s.pg, "evidence_records", `UPDATE evidence_records SET record = $1::jsonb, record_sha256 = $2 WHERE id = $3`, [
      JSON.stringify(records[0]),
      sha256(canonical(records[0])),
      rows[0].id,
    ])
    await withUserTriggersOff(s.pg, "claim_records", `UPDATE claim_records SET claim_sha256 = $1 WHERE id = $2`, [sha256(canonical({ claim, evidence: records })), ids.claimId])
    await assert.rejects(getCandidateClaims(s.db, OWNER, runId, candidateId), notAllowedFor("openfda_drug_label"))
  })
  it("a trial search edited to the openFDA licence: the read asserts, naming clinicaltrials_gov", async () => {
    const t = await seedTrialRun(s.db)
    const aza = trialFixture("azathioprine")
    assert.ok(await saveTrialSearch(s.db, OWNER, t.runId, { candidateId: t.azaId, capture: aza.capture, terms: aza.terms }))
    const [{ id }] = (await s.pg.query<{ id: string }>(`SELECT id FROM trial_searches WHERE run_id = $1`, [t.runId])).rows
    await editSearch(s.pg, id, (x) => ({ ...x, terms: { ...x.terms, licence: "CC0-1.0" } }))
    await assert.rejects(getTrialSearches(s.db, OWNER, t.runId, t.azaId), notAllowedFor("clinicaltrials_gov"))
  })
  it("a literature trace built with a terms licence its source does not allow is refused restricted", () => {
    const A = litFixture("a")
    for (const source of ["ncbi_eutils", "pmc_cloud"]) {
      const terms = structuredClone(A.terms).map((x) => (x.source === source ? { ...x, licence: "CC0-1.0" } : x))
      assert.throws(
        () => buildLiteratureTrace(A.capture, litInput(A, { terms })),
        (e: unknown) => {
          assert.ok(e instanceof LiteratureRecordError, `LiteratureRecordError, got ${String(e)}`)
          assert.equal(e.kind, "restricted")
          assert.ok(e.message.includes(`not allowed for ${source}`), e.message)
          return true
        },
        source
      )
    }
  })
  for (const [name, source, edit] of [
    ["its NCBI terms edited to CC0-1.0", "ncbi_eutils", (t: Obj) => void (t.terms.find((x: Obj) => x.source === "ncbi_eutils").licence = "CC0-1.0")],
    ["its PMC Cloud terms edited to the CT.gov terms", "pmc_cloud", (t: Obj) => void (t.terms.find((x: Obj) => x.source === "pmc_cloud").licence = CTGOV)],
    [
      "an available record's licence code edited to one PubMed records do not allow",
      "pubmed_record",
      (t: Obj) => void ((t.records as Obj[]).find((r) => r.state === "available")!.licence.code = "CC BY-NC"),
    ],
  ] as const) {
    it(`a literature trace with ${name}: the read asserts, naming ${source}`, async () => {
      const A = litFixture("a")
      const run = await seedLitRun(s.db)
      const i = litInput(A) as unknown as Obj
      assert.ok(await saveLiteratureTrace(s.db, OWNER, run.runId, { candidateId: run.teriId, capture: A.capture, claim: i.claim, judge: i.judge, proposals: [], confirmations: [] } as never))
      const [{ id }] = (await s.pg.query<{ id: string }>(`SELECT id FROM literature_traces WHERE run_id = $1`, [run.runId])).rows
      await editTrace(s.pg, id, edit)
      await assert.rejects(getLiteratureTraces(s.db, OWNER, run.runId, run.teriId), notAllowedFor(source))
    })
  }
})
