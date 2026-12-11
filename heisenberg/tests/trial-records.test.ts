// 010a, the record (lib/trial-records.ts): what buildTrialSearch keeps from the recorded registry, the science rules
// (a stopped trial is not an efficacy finding; timeout is not zero), dropped data, refusals, storage through PGlite
// and the neon-http stand-in, and each read-side assert tripped alone by editing only the stored side (tigerstyle
// §4.5). Written from the slice contract and the binding interface by an independent author: expected values are
// read here from the raw registry files with this file's own walker. The global fetch throws for the whole file.

import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import type { CapturedRequest, TrialCapture } from "../lib/ctgov"
import { exportDossier } from "../lib/dossier-export"
import {
  STOPPED_STATUSES,
  TRIAL_SEARCHES_PER_CANDIDATE_MAX,
  TRIAL_SEARCH_BYTES_MAX,
  TrialRecordError,
  buildTrialSearch,
  getTrialSearches,
  saveTrialSearch,
} from "../lib/trial-records"
import {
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
  assertNoEfficacy,
  bytesOf,
  checkLocated,
  counts,
  craftCapture,
  editSearch,
  listedIds,
  loadFixture,
  locatedIn,
  pageUrl,
  API,
  requestOf,
  seedTrialRun,
  storedArtifacts,
  storedRow,
  study,
  studyOf,
  studyUrl,
  utf8,
  values,
  walk,
  type TrialRun,
} from "./_trials"

const AZA = loadFixture("azathioprine")
const TERI = loadFixture("teriflunomide")
const IDS = listedIds("azathioprine")
const build = (c: TrialCapture, terms = AZA.terms) => buildTrialSearch(c, terms) as Obj
const AZA_RECORD = build(AZA.capture)
const TERI_RECORD = build(TERI.capture, TERI.terms)
const RAW = new Map(IDS.map((id) => [id, study(id)]))
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

const fails = (kind: string, ...mentions: string[]) => (e: unknown) => {
  assert.ok(e instanceof TrialRecordError, `TrialRecordError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, e.message)
  assert.equal(e.name, "TrialRecordError")
  assert.ok(e.message.startsWith(`${kind}: `), e.message)
  for (const m of mentions) assert.ok(e.message.includes(m), `message names "${m}": ${e.message}`)
  return true
}
const trips = (check: string) => (e: unknown) => {
  assert.ok(e instanceof AssertionError && !(e instanceof TrialRecordError), `AssertionError "${check}", got ${String(e)}`)
  assert.ok(e.message.includes(check), `message contains "${check}": ${e.message}`)
  return true
}

let net: NetworkBlock
before(() => void (net = blockNetwork()))
after(() => {
  assert.equal(net.calls(), 0, "build, save and read never call fetch")
  net.restore()
})

// ---------- independent derivations from the raw record ----------

const norm = (s: unknown) => String(s).trim().toLowerCase()
const proto = (id: string) => RAW.get(id)!.protocolSection as Obj
const interventions = (id: string): Obj[] => proto(id).armsInterventionsModule?.interventions ?? []
const matchesDrug = (i: Obj, drug: string) => norm(i.name) === norm(drug) || (i.otherNames ?? []).some((n: string) => norm(n) === norm(drug))
const posted = (id: string) => RAW.get(id)!.hasResults === true && RAW.get(id)!.resultsSection !== undefined

describe("the azathioprine fixture, built", () => {
  it("has the schema's keys, options, calls_max, terms and registry_at_start", () => {
    assert.deepEqual(Object.keys(AZA_RECORD).sort(), [
      "calls_max",
      "dropped",
      "options",
      "outcome",
      "registry",
      "registry_at_start",
      "requests",
      "schema_version",
      "studies",
      "terms",
    ])
    assert.deepEqual([AZA_RECORD.schema_version, AZA_RECORD.registry, AZA_RECORD.calls_max], [1, "clinicaltrials.gov/api/v2", 69])
    assert.deepEqual(AZA_RECORD.options, AZA.file.options)
    assert.deepEqual(AZA_RECORD.terms, AZA.file.terms)
    assert.deepEqual(AZA_RECORD.registry_at_start, { api_version: "2.0.5", data_timestamp: "2026-12-10T10:00:05" })
  })
  it("keeps every request with its metadata and an artifact pointer, never the bytes", () => {
    assert.equal(AZA_RECORD.requests.length, AZA.file.requests.length)
    for (const [i, r] of (AZA.file.requests as Obj[]).entries()) {
      const q = AZA_RECORD.requests[i]
      assert.deepEqual(Object.keys(q).sort(), ["artifact", "attempts", "http_status", "kind", "nct_id", "reason", "retrieved_at", "state", "url"])
      assert.deepEqual(
        [q.kind, q.url, q.nct_id, q.state, q.reason, q.attempts, q.http_status, q.retrieved_at, q.artifact],
        [r.kind, r.url, r.nct_id, "fetched", null, 1, 200, r.retrieved_at, { sha256: r.sha256, bytes: r.bytes }]
      )
    }
  })
  it("matches: total 14, all 14 listed and fetched, nothing dropped, studies by NCT id", () => {
    assert.deepEqual(AZA_RECORD.outcome, { state: "matches", total_count: 14, ids_listed: 14, ids_fetched: 14 })
    assert.deepEqual(AZA_RECORD.dropped, [])
    assert.deepEqual(values(AZA_RECORD.studies.map((s: Obj) => s.nct_id)), [...IDS].sort())
    for (const s of AZA_RECORD.studies) assert.deepEqual(Object.keys(s).sort(), ["intervention", "nct_id", "registration", "reported_outcome", "status", "stopping_reason"])
  })
  it("every Located value equals the raw file's value at its path (I1)", () => {
    assert.ok(checkLocated(AZA_RECORD, bytesOf(AZA.capture)) > 14 * 5, "the sweep saw located fields")
  })
  it("interventions: 5 matched, 9 unmatched with every name verbatim (4)", () => {
    const matched = ["NCT01941095", "NCT02281799", "NCT03414502", "NCT03449758", "NCT07138898"]
    assert.deepEqual(IDS.filter((id) => interventions(id).some((i) => matchesDrug(i, "Azathioprine"))).sort(), matched, "the raw files agree")
    for (const id of IDS) {
      const iv = studyOf(AZA_RECORD, id).intervention
      if (!matched.includes(id)) {
        assert.equal(iv.state, "unmatched", id)
        assert.deepEqual(Object.keys(iv).sort(), ["names", "state"])
        for (const i of interventions(id)) assert.ok(values(iv.names).includes(i.name), `${id} keeps ${i.name}`)
        continue
      }
      assert.equal(iv.state, "matched", id)
      const hits = interventions(id).filter((i) => matchesDrug(i, "Azathioprine"))
      assert.equal(iv.matches.length, hits.length, id)
      const groups: Obj[] = proto(id).armsInterventionsModule.armGroups ?? []
      for (const [k, m] of (iv.matches as Obj[]).entries()) {
        assert.deepEqual(Object.keys(m).sort(), ["arms", "matched_on", "name", "type"])
        assert.equal(m.matched_on, norm(hits[k].name) === "azathioprine" ? "name" : "other_name")
        assert.equal(m.type.value, hits[k].type)
        // An arm's type is the arm's, not the drug's role (NCT01941095, NCT03449758: azathioprine in an EXPERIMENTAL arm).
        const labels: string[] = hits[k].armGroupLabels ?? []
        const want = groups.filter((g) => labels.includes(g.label)).map((g) => [g.label, g.type ?? null])
        assert.deepEqual(m.arms.map((a: Obj) => [a.label.value, a.type === null ? null : a.type.value]), want, `${id} arms, in armGroups order`)
        for (const a of m.arms) assert.deepEqual(Object.keys(a).sort(), ["label", "type"])
      }
    }
    assert.deepEqual(values(studyOf(AZA_RECORD, "NCT04066803").intervention.names), ["MTX", "Folic Acid", "DMARDs"])
    assert.equal(AZA_RECORD.studies.filter((s: Obj) => s.intervention.state === "unmatched").length, 9)
  })
  it("conditions: 10 exact, 4 none, the 4 named by the contract", () => {
    const none = AZA_RECORD.studies.filter((s: Obj) => s.registration.condition_match === "none").map((s: Obj) => s.nct_id.value)
    assert.deepEqual(none, ["NCT01033656", "NCT02281799", "NCT07138898", "NCT07843381"])
    for (const id of IDS) {
      const r = studyOf(AZA_RECORD, id).registration
      const conds: string[] = proto(id).conditionsModule.conditions
      assert.deepEqual(values(r.conditions), conds, `${id} conditions verbatim`)
      assert.equal(r.condition_match, conds.some((c) => norm(c) === "rheumatoid arthritis") ? "exact" : "none", id)
    }
  })
  it("registration, status, stopping reason and reported outcome, each from its own field", () => {
    const cutoff = AZA.capture.options.cutoff
    for (const id of IDS) {
      const p = proto(id)
      const s = studyOf(AZA_RECORD, id)
      const st = p.statusModule
      assert.deepEqual(
        [s.registration.brief_title.value, s.registration.first_submitted.value, s.registration.first_posted.value, s.registration.first_posted_type.value, s.registration.last_update_posted.value],
        [p.identificationModule.briefTitle, st.studyFirstSubmitDate, st.studyFirstPostDateStruct.date, st.studyFirstPostDateStruct.type, st.lastUpdatePostDateStruct.date],
        id
      )
      assert.deepEqual(values(s.registration.phases), p.designModule?.phases ?? [], `${id} phases`)
      assert.equal(s.registration.updated_after_cutoff, st.lastUpdatePostDateStruct.date > cutoff, id)
      assert.deepEqual([s.status.overall_status.value, s.status.status_verified.value], [st.overallStatus, st.statusVerifiedDate], id)
      if (st.whyStopped !== undefined) assert.deepEqual([s.stopping_reason.state, s.stopping_reason.value.value], ["pinned", st.whyStopped], id)
      else assert.equal(s.stopping_reason.state, (STOPPED_STATUSES as readonly string[]).includes(st.overallStatus) ? "not_reported" : "not_applicable", id)
      assert.equal(s.reported_outcome.state, posted(id) ? "posted" : "not_posted", id)
      if (!posted(id)) continue
      assert.equal(s.reported_outcome.results_first_posted.value, st.resultsFirstPostDateStruct.date)
      const primary = (RAW.get(id)!.resultsSection.outcomeMeasuresModule.outcomeMeasures as Obj[]).filter((m) => m.type === "PRIMARY")
      assert.deepEqual(s.reported_outcome.primary_outcomes.map((o: Obj) => [o.title.value, o.type.value]), primary.map((m) => [m.title, m.type]), id)
      for (const o of s.reported_outcome.primary_outcomes) assert.deepEqual(Object.keys(o).sort(), ["title", "type"], "titles and types only, never numbers")
    }
    assert.deepEqual(
      AZA_RECORD.studies.filter((s: Obj) => s.reported_outcome.state === "posted").map((s: Obj) => s.nct_id.value),
      ["NCT00531817", "NCT00720798", "NCT01646385", "NCT01941095", "NCT03449758"]
    )
  })
  it("is deterministic", () => assert.equal(canonical(build(AZA.capture)), canonical(AZA_RECORD)))
})

describe("(1) a stopped trial with a recruitment reason is not an efficacy finding", () => {
  it("NCT02281799 keeps WITHDRAWN and 'No Participants Enrolled' verbatim, not_posted, condition none", () => {
    const s = studyOf(AZA_RECORD, "NCT02281799")
    assert.deepEqual(s.status.overall_status.value, "WITHDRAWN")
    assert.deepEqual(s.stopping_reason, { state: "pinned", value: s.stopping_reason.value })
    assert.equal(s.stopping_reason.value.value, "No Participants Enrolled")
    assert.equal(s.reported_outcome.state, "not_posted")
    assert.equal(s.registration.condition_match, "none")
    assert.deepEqual(values(s.registration.conditions), ["Pancreatitis", "Inflammatory Bowel Diseases"])
    assert.equal(s.intervention.state, "matched")
    assertNoEfficacy(s, "NCT02281799")
  })
  it("a crafted TERMINATED 'Slow enrollment' record with posted results keeps both, separately", () => {
    const body = study("NCT01941095")
    body.protocolSection.statusModule.overallStatus = "TERMINATED"
    body.protocolSection.statusModule.whyStopped = "Slow enrollment"
    const rec = build(craftCapture([{ id: "NCT01941095", body }]))
    const s = studyOf(rec, "NCT01941095")
    assert.equal(s.status.overall_status.value, "TERMINATED")
    assert.deepEqual([s.stopping_reason.state, s.stopping_reason.value.value], ["pinned", "Slow enrollment"])
    assert.equal(s.reported_outcome.state, "posted")
    assert.ok(s.reported_outcome.primary_outcomes.length > 0)
    assert.ok(checkLocated(rec, bytesOf(craftCapture([{ id: "NCT01941095", body }]))) > 0)
    assertNoEfficacy(rec, "crafted TERMINATED")
  })
  it("no record built from the fixtures carries a result, direction or efficacy word", () => {
    assertNoEfficacy(AZA_RECORD, "azathioprine")
    assertNoEfficacy(TERI_RECORD, "teriflunomide")
  })
  it("a stopped status without whyStopped is not_reported; a running one not_applicable; code never classifies", () => {
    const studies = (["SUSPENDED", "TERMINATED", "RECRUITING"] as const).map((status, i) => {
      const id = ["NCT01033656", "NCT02281799", "NCT07843381"][i]
      const body = study(id)
      body.protocolSection.statusModule.overallStatus = status
      delete body.protocolSection.statusModule.whyStopped
      return { id, body }
    })
    const rec = build(craftCapture(studies))
    assert.deepEqual(
      studies.map((s) => studyOf(rec, s.id).stopping_reason.state),
      ["not_reported", "not_reported", "not_applicable"]
    )
    for (const s of studies) assert.deepEqual(Object.keys(studyOf(rec, s.id).stopping_reason).sort(), ["reason", "state"])
    assertNoEfficacy(rec, "stopped without a reason")
  })
})

describe("(2) the zero-match search", () => {
  it("teriflunomide is zero_matches with total_count 0 and no study", () => {
    assert.deepEqual(TERI_RECORD.outcome, { state: "zero_matches", total_count: 0, ids_listed: 0, ids_fetched: 0 })
    assert.deepEqual([TERI_RECORD.studies, TERI_RECORD.dropped, TERI_RECORD.calls_max], [[], [], 69])
  })
  it("(T5, F5) totalCount 0 on a page that lists an id is incomplete, not zero_matches", () => {
    const id = "NCT03414502"
    const rec = build(craftCapture([{ id, body: study(id) }], { totalCount: 0 }))
    assert.deepEqual([rec.outcome.state, rec.outcome.total_count, rec.outcome.ids_listed], ["incomplete", 0, 1])
  })
})

describe("(4) intervention matching", () => {
  it("an otherNames match (trimmed, any case) gives matched_on other_name", () => {
    const body = study("NCT04066803")
    body.protocolSection.armsInterventionsModule.interventions[1].otherNames = [" AZATHIOPRINE "]
    const capture = craftCapture([{ id: "NCT04066803", body }])
    const iv = studyOf(build(capture), "NCT04066803").intervention
    assert.equal(iv.state, "matched")
    assert.deepEqual(iv.matches.map((m: Obj) => m.matched_on), ["other_name"])
    assert.ok(checkLocated(build(capture), bytesOf(capture)) > 0)
  })
  it("no fuzzy match: a near name stays unmatched", () => {
    const body = study("NCT04066803")
    body.protocolSection.armsInterventionsModule.interventions[0].name = "Azathioprine tablets"
    const iv = studyOf(build(craftCapture([{ id: "NCT04066803", body }])), "NCT04066803").intervention
    assert.equal(iv.state, "unmatched")
    assert.ok(values(iv.names).includes("Azathioprine tablets"))
  })
  it("(T3, F3) arms carry each arm's label and type; an arm without a type gives type null", () => {
    const arms = (rec: Obj, id: string) =>
      studyOf(rec, id).intervention.matches.map((m: Obj) => m.arms.map((a: Obj) => [a.label.value, a.type === null ? null : a.type.value]))
    assert.deepEqual(arms(AZA_RECORD, "NCT01941095"), [[["Tocilizumab", "EXPERIMENTAL"]]])
    assert.deepEqual(arms(AZA_RECORD, "NCT03449758"), [[["Sarilumab", "EXPERIMENTAL"]]])
    const body = study("NCT01941095")
    delete body.protocolSection.armsInterventionsModule.armGroups[0].type
    const capture = craftCapture([{ id: "NCT01941095", body }])
    const rec = build(capture)
    assert.deepEqual(arms(rec, "NCT01941095"), [[["Tocilizumab", null]]])
    assert.ok(checkLocated(rec, bytesOf(capture)) > 0)
  })
})

describe("(5) malformed ids and dates become recorded states", () => {
  const good = "NCT03414502"
  it("a listed NCT123 is never used as an id", () => {
    const rec = build(craftCapture([{ id: good, body: study(good) }], { listed: ["NCT123", good] }))
    assert.ok(!JSON.stringify(rec.studies).includes("NCT123"))
    assert.ok(!(rec.requests as Obj[]).some((q) => q.nct_id === "NCT123"))
    const d = (rec.dropped as Obj[]).filter((x) => x.reason === "invalid_id" || x.reason === "invalid_record")
    assert.equal(d.length, 1)
    assert.equal(d[0].nct_id, null)
    assert.equal(rec.outcome.ids_listed, 1)
    assert.notEqual(rec.outcome.state, "matches")
  })
  const invalidRecord = (name: string, id: string, edit: (body: Obj) => void, longValue?: string) =>
    it(name, () => {
      const body = study(id === "NCT01033656" ? "NCT02281799" : id)
      edit(body)
      const capture = craftCapture([{ id, body }, { id: good, body: study(good) }])
      const rec = build(capture)
      const q = requestOf(rec, id)
      assert.equal(q.state, "invalid_record")
      assert.ok(q.reason && q.reason.length > 0)
      if (longValue) assert.ok(!q.reason.includes(longValue.slice(0, 161)), "a long raw value is never echoed")
      const bytes = capture.requests.find((r) => r.nct_id === id)!.bytes!
      assert.deepEqual(q.artifact, { sha256: sha256(bytes), bytes: bytes.length }, "its bytes are stored")
      assert.ok(!(rec.studies as Obj[]).some((s) => s.nct_id.value === id || s.nct_id.value === "NCT02281799"), "no study built from it")
      assert.ok((rec.dropped as Obj[]).some((d) => d.reason === "invalid_record" && d.nct_id === id))
      assert.ok(studyOf(rec, good))
      assert.equal(rec.outcome.state, "incomplete")
    })
  invalidRecord("a record id differing from its URL's is invalid_record", "NCT01033656", () => {})
  invalidRecord("first_posted 2014-02-30 is invalid_record", "NCT02281799", (b) => void (b.protocolSection.statusModule.studyFirstPostDateStruct.date = "2014-02-30"))
  invalidRecord("first_posted 2014-11 is invalid_record", "NCT02281799", (b) => void (b.protocolSection.statusModule.studyFirstPostDateStruct.date = "2014-11"))
  const junk = "9".repeat(400)
  invalidRecord("a 400-character first_submitted is invalid_record and not echoed", "NCT02281799", (b) => void (b.protocolSection.statusModule.studyFirstSubmitDate = junk), junk)
  // T15: the study rejections that survived F14's deletions.
  invalidRecord("(T15) a malformed status_verified is invalid_record", "NCT02281799", (b) => void (b.protocolSection.statusModule.statusVerifiedDate = "2017-13"))
  invalidRecord("(T15) results_first_posted missing on posted results is invalid_record", "NCT01941095", (b) => void delete b.protocolSection.statusModule.resultsFirstPostDateStruct)
  invalidRecord("(T15) a malformed results_first_posted is invalid_record", "NCT01941095", (b) => void (b.protocolSection.statusModule.resultsFirstPostDateStruct.date = "2018-11-31"))
  invalidRecord("(T15) a malformed last_update_posted is invalid_record", "NCT02281799", (b) => void (b.protocolSection.statusModule.lastUpdatePostDateStruct.date = "2021-02-29"))
  it("(T15) a study first posted after its retrieval is invalid_record", () => {
    const capture = craftCapture([{ id: "NCT02281799", body: study("NCT02281799") }])
    const base = Date.parse("2014-06-01T00:00:00.000Z") // NCT02281799 was first posted 2014-11-04
    for (const [i, r] of capture.requests.entries()) r.retrieved_at = new Date(base + i * 1000).toISOString()
    const rec = build(capture)
    assert.equal(requestOf(rec, "NCT02281799").state, "invalid_record")
    assert.deepEqual(rec.studies, [])
    assert.ok((rec.dropped as Obj[]).some((d) => d.reason === "invalid_record" && d.nct_id === "NCT02281799"))
  })
})

describe("(3) a study whose bytes cannot be read", () => {
  for (const [name, bytes] of [
    ["not JSON", utf8("<html>maintenance</html>")],
    ["not UTF-8", new Uint8Array([0xff, 0xfe, 0x7b, 0x7d])],
    ["failing the study schema", utf8("[]")],
  ] as const) {
    it(`a study ${name} is inaccessible bad_response, its artifact kept, the others kept`, () => {
      const good = "NCT03414502"
      const rec = build(craftCapture([{ id: "NCT02281799", body: bytes }, { id: good, body: study(good) }]))
      const q = requestOf(rec, "NCT02281799")
      assert.equal(q.state, "inaccessible")
      assert.ok(q.reason.startsWith("bad_response: "), q.reason)
      assert.equal(q.http_status, 200)
      assert.deepEqual(q.artifact, { sha256: sha256(bytes), bytes: bytes.length })
      assert.deepEqual(values(rec.studies.map((s: Obj) => s.nct_id)), [good])
      assert.equal(rec.outcome.state, "incomplete")
    })
  }
})

describe("(9) cutoff", () => {
  it("a study first posted after the cutoff is dropped after_cutoff and does not by itself make it incomplete", () => {
    const late = study("NCT02281799")
    late.protocolSection.statusModule.studyFirstPostDateStruct.date = "2026-12-10"
    const rec = build(craftCapture([{ id: "NCT02281799", body: late }, { id: "NCT03414502", body: study("NCT03414502") }]))
    assert.deepEqual(
      (rec.dropped as Obj[]).map((d) => [d.nct_id, d.reason]),
      [["NCT02281799", "after_cutoff"]]
    )
    assert.deepEqual(values(rec.studies.map((s: Obj) => s.nct_id)), ["NCT03414502"])
    assert.equal(rec.outcome.state, "matches")
  })
  it("a study first posted on the cutoff is kept; one updated after it is flagged", () => {
    const onDay = study("NCT02281799")
    onDay.protocolSection.statusModule.studyFirstPostDateStruct.date = "2026-12-09"
    onDay.protocolSection.statusModule.lastUpdatePostDateStruct.date = "2026-12-10"
    const sameDay = study("NCT03414502")
    sameDay.protocolSection.statusModule.lastUpdatePostDateStruct.date = "2026-12-09"
    const rec = build(craftCapture([{ id: "NCT02281799", body: onDay }, { id: "NCT03414502", body: sameDay }]))
    assert.equal(studyOf(rec, "NCT02281799").registration.updated_after_cutoff, true)
    assert.equal(studyOf(rec, "NCT03414502").registration.updated_after_cutoff, false)
  })
  it("an id listed twice is dropped once as duplicate_id", () => {
    const id = "NCT03414502"
    const rec = build(craftCapture([{ id, body: study(id) }], { listed: [id, id] }))
    assert.deepEqual((rec.dropped as Obj[]).map((d) => [d.nct_id, d.reason]), [[id, "duplicate_id"]])
    assert.equal(rec.studies.length, 1)
  })
})

describe("build refusals (caller input)", () => {
  it("a licence off the allowlist is restricted", () => {
    assert.throws(() => build(AZA.capture, { ...AZA.terms, licence: "CC-BY-4.0" }), fails("restricted"))
  })
  it("options failing checkTrialOptions, bytes on a non-fetched request, a malformed retrieved_at are invalid", () => {
    const bad = (edit: (c: TrialCapture) => void) => {
      const c = { options: structuredClone(TERI.capture.options), requests: TERI.capture.requests.map((r) => ({ ...r })) }
      edit(c)
      return () => build(c, TERI.terms)
    }
    assert.throws(bad((c) => void (c.options.cutoff = "2026-02-30")), fails("invalid"))
    assert.throws(bad((c) => void Object.assign(c.requests[1], { state: "timeout", reason: "attempt_timeout" })), fails("invalid"))
    assert.throws(bad((c) => void (c.requests[1].retrieved_at = "2026-12-10 17:17:10")), fails("invalid"))
  })
  it(`a record over ${TRIAL_SEARCH_BYTES_MAX} canonical bytes is over_cap`, () => {
    const body = study("NCT04066803")
    body.protocolSection.armsInterventionsModule.interventions = Array.from({ length: 3000 }, (_, i) => ({ type: "DRUG", name: `Drug ${"x".repeat(90)} ${i}` }))
    assert.throws(() => build(craftCapture([{ id: "NCT04066803", body }])), fails("over_cap"))
  })
  // T13 (C6) and T6 (F7): each case edits one field of the azathioprine capture, which builds as it is.
  const none = { http_status: null, retrieved_at: null, bytes: null }
  const notRequested = (reason: string) => ({ state: "not_requested" as const, reason, attempts: 0, ...none })
  const captureCases: [string, (rq: CapturedRequest[]) => void][] = [
    ["bytes on a timeout request", (rq) => void Object.assign(rq[2], { state: "timeout", reason: "attempt_timeout" })],
    ["a fetched request without bytes", (rq) => void (rq[2].bytes = null)],
    ["a fetched request with a reason", (rq) => void (rq[2].reason = "server: HTTP 500")],
    ["retrieved_at on an inaccessible request", (rq) => void Object.assign(rq[2], { state: "inaccessible", reason: "server: HTTP 500", http_status: 500, bytes: null })],
    ["a fetched request without retrieved_at", (rq) => void (rq[2].retrieved_at = null)],
    ["a fetched request with no attempt", (rq) => void (rq[2].attempts = 0)],
    ["attempts over attempts_max", (rq) => void (rq[2].attempts = 4)],
    ["not_requested deadline with an attempt", (rq) => void Object.assign(rq.at(-1)!, { ...notRequested("deadline"), attempts: 1 })],
    ["a timeout with an unknown reason", (rq) => void Object.assign(rq.at(-1)!, { state: "timeout", reason: "slow", attempts: 3, ...none })],
    ["an unknown state", (rq) => void (rq[2].state = "partial" as CapturedRequest["state"])],
    ["a page request with an nct_id", (rq) => void (rq[1].nct_id = IDS[0])],
    ["a study request without an nct_id", (rq) => void (rq[2].nct_id = null)],
    ["a study URL asking for another id", (rq) => void (rq[2].url = studyUrl(rq[3].nct_id!))],
    ["a page URL with another cutoff", (rq) => void (rq[1].url = rq[1].url.replace("2026-12-09", "2026-12-08"))],
    ["a version URL elsewhere", (rq) => void (rq[0].url = `${API}/versions`)],
    ["the version request not first", (rq) => void ([rq[0], rq[1]] = [rq[1], rq[0]])],
    ["a page 2 with no token from page 1", (rq) => void rq.splice(2, 0, { ...rq[1], url: `${rq[1].url}&pageToken=tok` })],
    ["a page_cap page with no next page", (rq) => void rq.splice(2, 0, { kind: "page", url: `${rq[1].url}&pageToken=tok`, nct_id: null, ...notRequested("page_cap") })],
    ["study requests out of listed order", (rq) => void ([rq[2], rq[3]] = [rq[3], rq[2]])],
    ["a listed study with no request", (rq) => void rq.pop()],
    ["a study_cap marking under studies_max", (rq) => void Object.assign(rq.at(-1)!, notRequested("study_cap"))],
    ["a bytes_cap marking with room left", (rq) => void Object.assign(rq.at(-1)!, notRequested("bytes_cap"))],
    ["(T6) a fetched request after a stopped: cancelled one", (rq) => void Object.assign(rq[2], notRequested("stopped: cancelled"))],
    ["(T6) a fetched request after a not_requested deadline one", (rq) => void Object.assign(rq[2], notRequested("deadline"))],
    ["(T6) a fetched request after a timeout deadline one", (rq) => void Object.assign(rq[2], { state: "timeout", reason: "deadline", attempts: 1, ...none })],
    ["(T6) retrieved_at spread over deadline_ms", (rq) => void (rq.at(-1)!.retrieved_at = new Date(Date.parse(rq[0].retrieved_at!) + 60_001).toISOString())],
  ]
  for (const [name, edit] of captureCases) {
    it(`(T13) ${name} is refused invalid`, () => {
      const c: TrialCapture = { options: structuredClone(AZA.capture.options), requests: AZA.capture.requests.map((r) => ({ ...r })) }
      edit(c.requests)
      assert.throws(() => build(c), fails("invalid"))
    })
  }
  it("(T6) a stopped request last, after every fetched one, builds", () => {
    const c: TrialCapture = { options: structuredClone(AZA.capture.options), requests: AZA.capture.requests.map((r) => ({ ...r })) }
    Object.assign(c.requests.at(-1)!, notRequested("stopped: cancelled"))
    assert.equal(build(c).outcome.state, "incomplete")
  })
})

// ---------- storage ----------

/** The teriflunomide capture with page 1 timed out: no total, nothing listed. */
const timedOut = (): TrialCapture => ({
  options: structuredClone(TERI.capture.options),
  requests: TERI.capture.requests.map((r): CapturedRequest =>
    r.kind === "page" ? { ...r, state: "timeout", reason: "attempt_timeout", attempts: 3, http_status: null, retrieved_at: null, bytes: null } : { ...r }
  ),
})
/** A distinct teriflunomide capture (its version retrieved a millisecond later), for the per-candidate cap. */
const variant = (n: number): TrialCapture => ({
  options: structuredClone(TERI.capture.options),
  requests: TERI.capture.requests.map((r) =>
    r.kind === "version" ? { ...r, retrieved_at: new Date(Date.parse(r.retrieved_at!) + n).toISOString() } : { ...r }
  ),
})
const withCondition = (condition: string): TrialCapture => {
  const o = { ...structuredClone(AZA.capture.options), query: { ...AZA.capture.options.query, condition } }
  return { options: o, requests: AZA.capture.requests.map((r) => (r.kind === "page" ? { ...r, url: pageUrl(o) } : { ...r })) }
}

for (const [driver, open] of STORES) {
  describe(`(10) storage through ${driver}`, () => {
    let s: Store
    let t: TrialRun
    let azaSearch: string
    before(async () => {
      s = await open()
      t = await seedTrialRun(s.db)
    })
    after(async () => s.close())

    const save = (candidateId: string, capture: TrialCapture, terms = AZA.terms, owner = OWNER, runId = t.runId) =>
      saveTrialSearch(s.db, owner, runId, { candidateId, capture, terms })

    it("saves the azathioprine search in one statement and reads it back in one, every check passing", async () => {
      const calls = s.counter?.calls ?? 0
      const saved = await save(t.azaId, AZA.capture)
      assert.ok(saved)
      azaSearch = saved.searchId
      if (s.counter) assert.equal(s.counter.calls - calls, 1, "one statement saves")
      const before = s.counter?.calls ?? 0
      const read = await getTrialSearches(s.db, OWNER, t.runId, t.azaId)
      if (s.counter) assert.equal(s.counter.calls - before, 1, "one statement reads")
      assert.ok(read)
      assert.equal(read.length, 1)
      const r = read[0]
      assert.deepEqual([r.searchId, r.runId, r.candidateId], [azaSearch, t.runId, t.azaId])
      assert.match(r.createdAt, ISO)
      assert.equal(canonical(r.search), canonical(AZA_RECORD))
      assert.equal(r.searchSha256, sha256(canonical(AZA_RECORD)))
      const row = await storedRow(s.pg, azaSearch)
      assert.equal(row.search_sha256, sha256(canonical(row.search)))
      const artifacts = await storedArtifacts(s.pg)
      for (const q of AZA.capture.requests) assert.deepEqual(Buffer.from(artifacts.get(sha256(q.bytes!))!), Buffer.from(q.bytes!), `${q.url} stored byte for byte`)
      assert.ok(checkLocated(r.search, artifacts) > 0, "located values re-read from the stored artifacts")
    })
    it("a replayed save returns the same id and adds nothing", async () => {
      const before = await counts(s.pg)
      assert.deepEqual(await save(t.azaId, AZA.capture), { searchId: azaSearch })
      assert.deepEqual(await counts(s.pg), before)
    })
    it("(2) timeout and zero matches are saved and reread as different outcomes, in created order", async () => {
      const zero = await save(t.teriId, TERI.capture, TERI.terms)
      const late = await save(t.teriId, timedOut(), TERI.terms)
      assert.ok(zero && late)
      const read = (await getTrialSearches(s.db, OWNER, t.runId, t.teriId))!
      assert.deepEqual(read.map((r) => r.searchId), [zero.searchId, late.searchId])
      assert.deepEqual(read.map((r) => [r.search.outcome.state, r.search.outcome.total_count]), [["zero_matches", 0], ["timeout", null]])
      const page = (read[1].search.requests as Obj[]).find((q) => q.kind === "page")!
      assert.deepEqual([page.state, page.artifact], ["timeout", null])
    })
    it("UPDATE and a direct DELETE are refused; a run delete cascades", async () => {
      await assert.rejects(s.pg.query(`UPDATE trial_searches SET created_at = now() WHERE id = $1`, [azaSearch]))
      await assert.rejects(s.pg.query(`DELETE FROM trial_searches WHERE id = $1`, [azaSearch]))
      assert.ok(await storedRow(s.pg, azaSearch))
      const other = await seedTrialRun(s.db)
      const id = (await save(other.azaId, AZA.capture, AZA.terms, OWNER, other.runId))!.searchId
      await s.pg.query(`DELETE FROM runs WHERE id = $1`, [other.runId])
      assert.equal(await storedRow(s.pg, id), undefined)
    })
    it(`a ${TRIAL_SEARCHES_PER_CANDIDATE_MAX + 1}th search for one candidate is over_cap, nothing written`, async () => {
      const own = await seedTrialRun(s.db)
      for (let n = 1; n <= TRIAL_SEARCHES_PER_CANDIDATE_MAX; n++) assert.ok(await saveTrialSearch(s.db, OWNER, own.runId, { candidateId: own.teriId, capture: variant(n), terms: TERI.terms }))
      const before = await counts(s.pg)
      // New page bytes, so the refused save also has an artifact no earlier save stored (T12).
      const sixth: TrialCapture = {
        options: structuredClone(TERI.capture.options),
        requests: TERI.capture.requests.map((r) => (r.kind === "page" ? { ...r, bytes: utf8(`{"totalCount":0,"studies":[ ]}`) } : { ...r })),
      }
      await assert.rejects(saveTrialSearch(s.db, OWNER, own.runId, { candidateId: own.teriId, capture: sixth, terms: TERI.terms }), fails("over_cap"))
      assert.deepEqual(await counts(s.pg), before)
    })
    it("another owner's run, a candidate not in the run, or a non-uuid id is null, nothing written", async () => {
      const before = await counts(s.pg)
      const other = await seedTrialRun(s.db, OTHER)
      const mid = await counts(s.pg)
      assert.equal(await save(t.azaId, AZA.capture, AZA.terms, OTHER), null)
      assert.equal(await save(other.azaId, AZA.capture), null, "candidate of another run")
      assert.equal(await save("not-a-uuid", AZA.capture), null)
      assert.equal(await save(t.azaId, AZA.capture, AZA.terms, OWNER, "not-a-uuid"), null)
      assert.equal(await getTrialSearches(s.db, OTHER, t.runId, t.azaId), null)
      assert.equal(await getTrialSearches(s.db, OWNER, t.runId, other.azaId), null)
      assert.equal(await getTrialSearches(s.db, OWNER, t.runId, "not-a-uuid"), null)
      assert.deepEqual(await getTrialSearches(s.db, OTHER, other.runId, other.azaId), [])
      assert.deepEqual(await counts(s.pg), mid)
      assert.deepEqual(before, mid)
    })
    it("a query naming another drug or disease is refused invalid, nothing written", async () => {
      const before = await counts(s.pg)
      await assert.rejects(save(t.teriId, AZA.capture), fails("invalid", "query does not name the candidate"))
      await assert.rejects(save(t.azaId, TERI.capture, TERI.terms), fails("invalid", "query does not name the candidate"))
      await assert.rejects(save(t.azaId, withCondition("Lupus")), fails("invalid", "query does not name the candidate"))
      await assert.rejects(save(t.azaId, withCondition("rheumatoid arthritis")), fails("invalid", "query does not name the candidate"), "exact strings")
      assert.deepEqual(await counts(s.pg), before)
    })
    it("(T12) a refused save of a capture whose artifacts are new writes no artifact", async () => {
      const body = study("NCT03414502")
      body.protocolSection.identificationModule.briefTitle = "T12: bytes no save has stored"
      const capture = craftCapture([{ id: "NCT03414502", body }])
      const before = await counts(s.pg)
      await assert.rejects(save(t.teriId, capture), fails("invalid", "query does not name the candidate"))
      assert.deepEqual(await counts(s.pg), before)
      const stored = await storedArtifacts(s.pg)
      assert.ok(capture.requests.filter((r) => !stored.has(sha256(r.bytes!))).length >= 2, "the new page and study were not stored")
    })
    it("(T7, F8) a retrieved_at 2 s ahead of the database clock saves and reads; 10 minutes ahead is refused", async () => {
      const ahead = (ms: number): TrialCapture => ({
        options: structuredClone(TERI.capture.options),
        requests: TERI.capture.requests.map((r, i) => ({ ...r, retrieved_at: new Date(Date.now() + ms + i).toISOString() })),
      })
      const saved = await save(t.teriId, ahead(2000), TERI.terms)
      assert.ok(saved)
      assert.ok((await getTrialSearches(s.db, OWNER, t.runId, t.teriId))!.some((r) => r.searchId === saved.searchId))
      const before = await counts(s.pg)
      await assert.rejects(save(t.teriId, ahead(10 * 60_000), TERI.terms), fails("invalid", "retrieved_at"))
      assert.deepEqual(await counts(s.pg), before)
    })
    if (driver === "neon-http") {
      it("(T14) a trial search landing between the export's load and its insert: unsupported_version, no export row", async () => {
        const run = await seedRun(s.db)
        let fired = false
        s.hook!.before = async (sql) => {
          if (fired || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
          fired = true
          assert.ok(await saveTrialSearch(s.db, OWNER, run.runId, { candidateId: run.controlId, capture: AZA.capture, terms: AZA.terms }))
        }
        const before = await exportCount(s.pg)
        try {
          await assert.rejects(exportDossier(s.db, OWNER, run.runId, exportOptions({ asOfSeq: 0 })), (e: unknown) => {
            isKind("unsupported_version")(e)
            assert.ok((e as Error).message.includes("trial_searches"), (e as Error).message)
            return true
          })
        } finally {
          s.hook!.before = null
        }
        assert.ok(fired, "the trial search landed before the guarded insert")
        assert.equal(await exportCount(s.pg), before)
      })
    }
    it("a licence off the allowlist is restricted, nothing written", async () => {
      const before = await counts(s.pg)
      await assert.rejects(save(t.teriId, variant(7), { ...TERI.terms, licence: "CC-BY-4.0" }), fails("restricted"))
      assert.deepEqual(await counts(s.pg), before)
    })
    it("exporting a run holding a trial search is refused unsupported_version, nothing written", async () => {
      const before = await exportCount(s.pg)
      await assert.rejects(exportDossier(s.db, OWNER, t.runId, exportOptions({ asOfSeq: 0 })), (e: unknown) => {
        isKind("unsupported_version")(e)
        assert.ok((e as Error).message.includes("trial_searches"), (e as Error).message)
        return true
      })
      assert.equal(await exportCount(s.pg), before)
    })
  })

  describe(`read-side asserts through ${driver}, each tripped alone`, () => {
    let s: Store
    before(async () => void (s = await open()))
    after(async () => s.close())

    /** A fresh run with the azathioprine search saved; returns the read of it after `edit` ran on the stored side. */
    const readAfter = async (edit: (searchId: string, t: TrialRun) => Promise<void>) => {
      const t = await seedTrialRun(s.db)
      const saved = await saveTrialSearch(s.db, OWNER, t.runId, { candidateId: t.azaId, capture: AZA.capture, terms: AZA.terms })
      assert.ok(saved)
      assert.equal((await getTrialSearches(s.db, OWNER, t.runId, t.azaId))!.length, 1, "reads clean before the edit")
      await edit(saved.searchId, t)
      return () => getTrialSearches(s.db, OWNER, t.runId, t.azaId)
    }
    const editing = (edit: (search: Obj) => void, hash?: string) => (id: string) =>
      editSearch(s.pg, id, (x) => {
        edit(x)
        return x
      }, hash)
    const stud = (x: Obj, id = "NCT02281799") => (x.studies as Obj[]).find((y) => y.nct_id.value === id)!
    const req = (x: Obj, id = "NCT02281799") => (x.requests as Obj[]).find((y) => y.nct_id === id)!

    const cases: [string, string, (id: string, t: TrialRun) => Promise<void>][] = [
      [
        "1",
        "run or candidate id disagrees",
        async (id) => {
          const other = await seedTrialRun(s.db)
          await s.pg.exec(`SET session_replication_role = replica`)
          try {
            await s.pg.query(`UPDATE trial_searches SET run_id = $1 WHERE id = $2`, [other.runId, id])
          } finally {
            await s.pg.exec(`SET session_replication_role = DEFAULT`)
          }
        },
      ],
      ["2", "search hash differs", editing((x) => void (x.calls_max = 69), "0".repeat(64))],
      ["3", "stored search does not parse", editing((x) => void delete x.outcome)],
      ["4 (drug)", "query does not name the candidate", editing((x) => void (x.options.query.intervention = "Teriflunomide"))],
      ["4 (disease)", "query does not name the candidate", editing((x) => void (x.options.query.condition = "Lupus"))],
      ["5", "licence not allowed for clinicaltrials_gov", editing((x) => void (x.terms.licence = "CC-BY-4.0"))],
      ["6 (study)", "invalid nct id", editing((x) => void (stud(x).nct_id.value = "NCT123"))],
      ["6 (request)", "invalid nct id", editing((x) => void (req(x).nct_id = "NCT0228179X"))],
      ["7 (2014-02-30)", "invalid date", editing((x) => void (stud(x).registration.first_posted.value = "2014-02-30"))],
      ["7 (2014-11)", "invalid date", editing((x) => void (stud(x).registration.first_posted.value = "2014-11"))],
      ["7 (after cutoff)", "invalid date", editing((x) => void (stud(x).registration.first_posted.value = "2026-12-10"))],
      ["7 (T15, cutoff)", "invalid date", editing((x) => void (x.options.cutoff = "2026-02-30"))],
      ["7 (T15, results_first_posted)", "invalid date", editing((x) => void (stud(x, "NCT01941095").reported_outcome.results_first_posted.value = "2018-11-31"))],
      ["8 (no offset)", "invalid retrieved_at", editing((x) => void (req(x).retrieved_at = "2026-12-10T17:16:47"))],
      ["8 (before first_posted)", "invalid retrieved_at", editing((x) => void (req(x).retrieved_at = "2014-01-01T00:00:00.000Z"))],
      ["8 (after created_at)", "invalid retrieved_at", editing((x) => void (req(x).retrieved_at = "2099-01-01T00:00:00.000Z"))],
      ["9", "attempts exceed calls_max", editing((x) => void (x.calls_max = 15))],
      ["10 (missing)", "artifact missing", editing((x) => void (req(x).artifact.sha256 = sha256("never stored")))],
      ["10 (byte count)", "artifact byte count differs", editing((x) => void (req(x).artifact.bytes += 1))],
      ["11 (status)", "rebuild differs", editing((x) => void (stud(x).status.overall_status.value = "COMPLETED"))],
      ["11 (stopping reason)", "rebuild differs", editing((x) => void (stud(x).stopping_reason.value.value = "Lack of efficacy"))],
      ["11 (outcome)", "rebuild differs", editing((x) => void (x.outcome.total_count = 0))],
      ["11 (dropped study)", "rebuild differs", editing((x) => void (x.studies = (x.studies as Obj[]).filter((y) => y.nct_id.value !== "NCT02281799")))],
    ]
    for (const [n, check, edit] of cases) {
      it(`(${n}) ${check}`, async () => {
        const read = await readAfter(edit)
        await assert.rejects(read(), trips(check))
      })
    }
    it("(10) artifact hash differs: stored content edited under its key", async () => {
      const target = AZA.capture.requests.find((r) => r.nct_id === "NCT02281799")!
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
        edited[edited.length - 1] = 0x20 // same length, different bytes
        await tamper(edited)
      })
      try {
        await assert.rejects(read(), trips("artifact hash differs"))
      } finally {
        await tamper(target.bytes!)
      }
    })
    it("a stored schema_version other than 1 is unsupported_version", async () => {
      const read = await readAfter(editing((x) => void (x.schema_version = 2)))
      await assert.rejects(read(), fails("unsupported_version"))
    })
    it("an edited Located path trips the read (I1)", async () => {
      const read = await readAfter(editing((x) => void (stud(x).status.overall_status.path = ["protocolSection", "statusModule", "whyStopped"])))
      await assert.rejects(read(), (e: unknown) => e instanceof AssertionError)
    })
  })
}

describe("(7) replay with no network, through a new connection", () => {
  const dir = mkdtempSync(join(tmpdir(), "trial-replay-"))
  after(() => rmSync(dir, { recursive: true, force: true }))
  it("getTrialSearches over a reopened store and buildTrialSearch over the fixture give identical bytes", async () => {
    let t: TrialRun
    const first = await pgliteStore(dir)
    try {
      t = await seedTrialRun(first.db)
      assert.ok(await saveTrialSearch(first.db, OWNER, t.runId, { candidateId: t.azaId, capture: AZA.capture, terms: AZA.terms }))
      assert.ok(await saveTrialSearch(first.db, OWNER, t.runId, { candidateId: t.teriId, capture: TERI.capture, terms: TERI.terms }))
    } finally {
      await first.close()
    }
    const calls = net.calls()
    const again = await pgliteStore(dir)
    try {
      const [aza] = (await getTrialSearches(again.db, OWNER, t.runId, t.azaId))!
      const [teri] = (await getTrialSearches(again.db, OWNER, t.runId, t.teriId))!
      assert.equal(canonical(aza.search), canonical(build(AZA.capture)))
      assert.equal(canonical(teri.search), canonical(build(TERI.capture, TERI.terms)))
      const raw = (await again.pg.query<Obj>(`SELECT search_sha256 FROM trial_searches ORDER BY created_at, id`)).rows.map((r) => r.search_sha256)
      assert.deepEqual(raw, [aza.searchSha256, teri.searchSha256])
      // The stored located fields still read from the stored bytes, by our own walker.
      const stored = await storedArtifacts(again.pg)
      const s = studyOf(aza.search, "NCT02281799")
      for (const l of locatedIn(s)) assert.deepEqual(walk(JSON.parse(Buffer.from(stored.get(requestOf(aza.search, "NCT02281799").artifact.sha256)!).toString("utf8")), l.path), l.value)
    } finally {
      await again.close()
    }
    assert.equal(net.calls(), calls, "0 fetch calls")
  })
})
