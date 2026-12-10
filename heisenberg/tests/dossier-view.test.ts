// 009: the readable view (components/dossier-view.tsx), rendered with react-dom/server from a revision's stored
// bytes as readDossierExport parses them. Written from the slice contract (the readable view, D1), the shared
// interface and Amendment 3 (C4, C5) by an independent author, without reading the component. It shows the lead
// line, every evidence link (pinned to the revision), each claim with its own state word, each evidence item's
// class, validator, reviewer state and pins, the uncited claims of the locked candidate, each outcome's rows and
// timing words, correction chains beside what they correct (the original unchanged), the omitted and
// not_exported lists, and no text that is not in the export except fixed labels. Report mode: no fetch.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { DossierView } from "../components/dossier-view"
import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import { type DossierV1, exportDossier, readDossierExport } from "../lib/dossier-export"
import {
  CANDIDATE_FIXTURE,
  CLAIMS,
  DECISION,
  NOT_EXPORTED,
  OUTCOME,
  OWNER,
  type NetworkBlock,
  type Obj,
  type Seeded,
  type Store,
  blockNetwork,
  correction,
  correctionEntry,
  decisionEntry,
  elements,
  esc,
  exportOptions,
  lock,
  outcome,
  outcomeEntry,
  pgliteStore,
  rowIn,
  saveOk,
  seedRun,
  smallest,
  textOf,
  unesc,
  unverifiedClaim,
  withUserTriggersOff,
} from "./_dossier"

const ELIGIBILITY_REASON = "not eligible: the drug id was deleted from the drug list"
const RESTRICTED_REASON = "source licence CC-BY-NC-4.0 is not redistributable"
const BEFORE_WORDS = "available before the prediction was locked: not a test of it"
const UNKNOWN_WORDS = "first availability unknown"
const OMITTED_REASON = "licence_not_in_rights_policy: CC0-1.0"
const UNCITED_TEXT = "Teriflunomide appears in a second candidate table for rheumatoid arthritis."
const UNCITED_REASON = "not searched: no second table was opened"
const REGISTRATION = {
  statement: "A registry record lists a study of teriflunomide in rheumatoid arthritis; its content cannot be redistributed.",
  source_status: { state: "pinned", value: "Terminated (recruitment)" },
  population: { state: "pinned", value: "adults with active rheumatoid arthritis" },
  comparator: { state: "not_reported", reason: "the registry record names no comparator" },
}
const EARLY_STATEMENT = "A review published before the lock mentions teriflunomide and rheumatoid arthritis together."
const CHAIN_TEXT = "The order 'claim 1', 'claim 2' follows cites.claim_ids as stored, which is the order given at lock."
const OUTCOME_CORRECTION = "the outcome's statement paraphrases the exposure passage; the passage itself is the record"

const render = (dossier: Obj, runId: string) => renderToStaticMarkup(createElement(DossierView, { dossier: dossier as DossierV1, runId }))
const reEsc = (text: string) => esc(text).replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
/** The state word in its own element directly beside the claim text (either side, only tags or spaces between). */
const labelBeside = (html: string, label: string, text: string) =>
  new RegExp(`>\\s*${label}\\s*</\\w+>(?:\\s|<[^>]+>)*${reEsc(text)}|${reEsc(text)}(?:\\s|<[^>]+>)*<\\w+[^>]*>\\s*${label}\\s*<`).test(html)
const pinText = (p: Obj) => (p.state === "pinned" ? [p.value] : [p.state, p.reason])

let s: Store
let seeded: Seeded
let full: Obj
let restricted: Obj
let fullHtml: string
let restrictedHtml: string
let ids: Record<"decision" | "afterOutcome" | "registration" | "early" | "c1" | "c2" | "c3" | "uncited" | "restrictedClaim" | "earlyClaim", string>
let network: NetworkBlock

before(async () => {
  network = blockNetwork()
  s = await pgliteStore()
  // An excluded row whose eligibility reason differs from its excluded reason, so each is checked by its own label.
  const result = structuredClone(CANDIDATE_FIXTURE.result)
  result.excluded[0].eligibility_reason = ELIGIBILITY_REASON
  seeded = await seedRun(s.db, OWNER, { result })
  const uncited = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, UNCITED_TEXT, UNCITED_REASON))
  const r = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "A trial registry record under a non-commercial licence.", RESTRICTED_REASON))
  const early = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "A review article mentions both.", "not opened: the review is not stored"))
  const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
  // The lock moved to 2026-01-01 by hand, so the AUBAGIO record (2026-02-25) is after it.
  await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET recorded_at = '2026-01-01 08:00:00.000001+00' WHERE id = $1`, [d!.entryId])
  const o1 = await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
  const o2 = await outcome(s.db, OWNER, seeded.runId, d!.entryId, {
    ...outcomeEntry(seeded),
    ...REGISTRATION,
    observation_kind: "trial_registration",
    addresses: "registration",
    result: "registration_only",
    cites: { claim_ids: [r.claimId] },
    first_available: { state: "not_reported", reason: "the record's first posting date was not checked" },
  })
  const o3 = await outcome(s.db, OWNER, seeded.runId, d!.entryId, {
    ...outcomeEntry(seeded),
    observation_kind: "publication",
    addresses: "efficacy",
    statement: EARLY_STATEMENT,
    cites: { claim_ids: [early.claimId] },
    first_available: { state: "pinned", value: "2025-12-01" },
  })
  const c1 = await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
  const c2 = await correction(s.db, OWNER, seeded.runId, c1!.entryId, { ...correctionEntry(), corrects: "the correction's text", text: CHAIN_TEXT })
  const c3 = await correction(s.db, OWNER, seeded.runId, o1!.entryId, { ...correctionEntry(), corrects: "statement", text: OUTCOME_CORRECTION })
  ids = {
    decision: d!.entryId,
    afterOutcome: o1!.entryId,
    registration: o2!.entryId,
    early: o3!.entryId,
    c1: c1!.entryId,
    c2: c2!.entryId,
    c3: c3!.entryId,
    uncited: uncited.claimId,
    restrictedClaim: r.claimId,
    earlyClaim: early.claimId,
  }
  const a = await exportDossier(s.db, OWNER, seeded.runId, exportOptions({ asOfSeq: 7 }))
  const b = await exportDossier(s.db, OWNER, seeded.runId, exportOptions({ asOfSeq: 7, rights: { licences: [] } }))
  assert.deepEqual([a!.revision, b!.revision], [1, 2])
  full = (await readDossierExport(s.db, OWNER, seeded.runId, 1))!.dossier as Obj
  restricted = (await readDossierExport(s.db, OWNER, seeded.runId, 2))!.dossier as Obj
  fullHtml = render(full, seeded.runId)
  restrictedHtml = render(restricted, seeded.runId)
})
after(async () => {
  await s.close()
  network.restore()
})

const allEvidence = (d: Obj): Obj[] => d.candidates.flatMap((c: Obj) => c.claims.flatMap((cl: Obj) => cl.evidence))
const href = (evidenceId: string, revision: number) => `href="/research-center/runs/${seeded.runId}/evidence/${evidenceId}?revision=${revision}"`

describe("DossierView", () => {
  it("(C4.5) links every evidence item to its pointer page, pinned to the revision", () => {
    for (const [d, html, revision] of [[full, fullHtml, 1], [restricted, restrictedHtml, 2]] as const) {
      const evidence = allEvidence(d)
      assert.equal(evidence.length, 5)
      for (const e of evidence) assert.ok(html.includes(href(e.evidence_id, revision)), `evidence ${e.evidence_id}, revision ${revision}`)
    }
  })

  it("(Amendment 4b) renders every claim id and every evidence id, cited and uncited", () => {
    for (const [d, html] of [[full, fullHtml], [restricted, restrictedHtml]] as const) {
      const claims = d.candidates.flatMap((c: Obj) => c.claims)
      assert.equal(claims.length, 6, "3 from the seeded run, then the uncited, restricted and early claims")
      for (const cl of claims) assert.ok(html.includes(cl.claim_id), `claim ${cl.claim_id}`)
      for (const e of allEvidence(d)) assert.ok(textOf(html).includes(e.evidence_id), `evidence ${e.evidence_id} as text`)
    }
  })

  it("(C4.1) lists the uncited claim of the locked candidate with its id, state word, text and reason, as its own item", () => {
    assert.ok(fullHtml.includes("Other claims about this candidate"))
    const item = smallest(fullHtml, [ids.uncited, esc(UNCITED_TEXT)])
    assert.ok(item, "the uncited claim's id and text in one element")
    assert.ok(item.html.includes(esc(UNCITED_REASON)))
    assert.ok(labelBeside(item.html, "unverified", UNCITED_TEXT), "labelled unverified")
    assert.ok(!item.html.includes(esc(DECISION.entry.statement)) && !item.html.includes(esc(CLAIMS.claims[0].text)), "its own item")
  })

  it("(C4.3) labels each claim with its own state word, never an evidence class", () => {
    const cases: [string, string][] = [
      [CLAIMS.claims[0].text, "linked"],
      [CLAIMS.claims[1].text, "unverified"],
      [OUTCOME.claim.text, "linked"],
      ["A trial registry record under a non-commercial licence.", "unverified"],
    ]
    for (const [text, word] of cases) {
      assert.ok(labelBeside(fullHtml, word, text), `${word} beside: ${text.slice(0, 40)}…`)
      assert.ok(!labelBeside(fullHtml, "curated", text), `no evidence class as the claim's label: ${text.slice(0, 40)}…`)
    }
    assert.ok(fullHtml.includes(esc(CLAIMS.claims[1].unverified_reason)), "the unverified claim's reason")
    assert.ok(fullHtml.includes(esc(RESTRICTED_REASON)), "the restricted source's reason")
  })

  it("(C4.3, C4.4) each evidence item shows its class, validator, reviewer state and every pin", () => {
    const items: [Obj, Obj, Obj][] = [
      ...CLAIMS.claims[0].evidence.map((e: Obj) => [e, CLAIMS, e] as [Obj, Obj, Obj]),
      ...OUTCOME.claim.evidence.map((e: Obj) => [e, OUTCOME, e] as [Obj, Obj, Obj]),
    ]
    const byPassage = new Map(allEvidence(full).map((e) => [e.record.passage, e.evidence_id]))
    for (const [e, fixture] of items) {
      const id = byPassage.get(e.passage)
      assert.ok(id)
      const item = smallest(fullHtml, [href(id, 1), esc(e.passage)])
      assert.ok(item, `one element holds the link and the passage of ${id}`)
      assert.equal(elements(item.html).filter((x) => x.tag === "a" && x.html.includes("/evidence/")).length, 1, "only this item's link")
      const text = textOf(item.html)
      for (const word of ["curated", "passage_found", "unreviewed"]) assert.ok(text.includes(word), `${word} in ${id}`)
      for (const pin of [e.conditions, e.direction, e.units, fixture.dates.release, fixture.dates.first_available, fixture.normalizer]) {
        for (const part of pinText(pin)) assert.ok(text.includes(part), `${part.slice(0, 50)} in ${id}`)
      }
    }
  })

  it("(C4.6) shows the excluded candidate's reason and the control's known basis", () => {
    const excluded = CANDIDATE_FIXTURE.result.excluded[0]
    assert.ok(smallest(fullHtml, [excluded.drug_ec_id, esc(excluded.excluded_reason)]), "excluded_reason beside its drug")
    const control = CANDIDATE_FIXTURE.result.known_controls[0]
    for (const basis of control.known_basis) assert.ok(smallest(fullHtml, [control.drug_ec_id, esc(basis)]), basis)
  })

  it("(Amendment 5e) the excluded candidate's excluded reason and eligibility reason, each by its own label", () => {
    const drug = CANDIDATE_FIXTURE.result.excluded[0].drug_ec_id
    const excluded = rowIn(fullHtml, drug, /^excluded reason$/i)
    const eligibility = rowIn(fullHtml, drug, /^eligibility reason$/i)
    assert.ok(excluded.includes(CANDIDATE_FIXTURE.result.excluded[0].excluded_reason), excluded)
    assert.ok(!excluded.includes(ELIGIBILITY_REASON))
    assert.ok(eligibility.includes(ELIGIBILITY_REASON), eligibility)
    assert.ok(!eligibility.includes(CANDIDATE_FIXTURE.result.excluded[0].excluded_reason))
  })

  it("(Amendment 5e) each correction shows Refers to: entry N, the seq it corrects", () => {
    const cases: [string, number][] = [
      [OUTCOME.correction.entry.text, 1],
      [CHAIN_TEXT, 5],
      [OUTCOME_CORRECTION, 2],
    ]
    for (const [text, seq] of cases) {
      const row = rowIn(fullHtml, esc(text), /refers to/i)
      assert.match(row, new RegExp(`\\bentry ${seq}\\b`), `${text.slice(0, 30)}…: ${row}`)
    }
  })

  it("(T6) the lead line: candidate and list → disease → proposed effect → endpoint", () => {
    const lead = /EC:01600[\s\S]*candidates[\s\S]*→[\s\S]*Rheumatoid arthritis[\s\S]*→\s*unknown\s*→[\s\S]*the cited label passages state no endpoint/
    const line = elements(fullHtml)
      .filter((e) => lead.test(textOf(e.html)))
      .sort((a, b) => a.html.length - b.html.length)[0]
    assert.ok(line, "one element carries the lead line in order")
    assert.ok(!textOf(line.html).includes(DECISION.entry.statement), "a line, not the whole section")
  })

  it("(T6) the prediction's rows: verdict, statement, rationale, checks, decided by", () => {
    const e = full.entries[0].entry
    const within = esc(e.statement)
    assert.ok(rowIn(fullHtml, within, /decided by/i).includes(e.decided_by.value))
    assert.ok(rowIn(fullHtml, within, /verdict/i).includes(e.verdict))
    for (const text of [e.statement, e.rationale, e.disconfirming_check, e.decisive_unknown, e.effect_basis]) assert.ok(fullHtml.includes(esc(text)), text)
  })

  it("(T6) each outcome's labelled rows and its timing words", () => {
    assert.deepEqual(
      full.entries.map((x: Obj) => [x.entry_id, x.timing]),
      [
        [ids.decision, null],
        [ids.afterOutcome, "after_lock"],
        [ids.registration, "unknown"],
        [ids.early, "before_lock"],
        [ids.c1, null],
        [ids.c2, null],
        [ids.c3, null],
      ]
    )
    const o = OUTCOME.entry
    const after = esc(o.statement)
    assert.ok(rowIn(fullHtml, after, /first available/i).includes("2026-02-25"))
    const afterTiming = rowIn(fullHtml, after, /timing/i)
    assert.ok(/after/i.test(afterTiming) && !afterTiming.includes(BEFORE_WORDS) && !afterTiming.includes(UNKNOWN_WORDS), afterTiming)
    assert.ok(rowIn(fullHtml, after, /observation/i).includes("label_statement"))
    assert.ok(rowIn(fullHtml, after, /addresses/i).includes("exposure"))
    assert.ok(rowIn(fullHtml, after, /result/i).includes("inconclusive"))
    assert.ok(rowIn(fullHtml, after, /comparator/i).includes(o.comparator.value))
    for (const [label, pin] of [[/controls/i, o.controls], [/uncertainty/i, o.uncertainty], [/population/i, o.population], [/source status/i, o.source_status]] as const) {
      const row = rowIn(fullHtml, after, label)
      for (const part of pinText(pin)) assert.ok(row.includes(part), `${label}: ${part}`)
    }
    assert.ok(rowIn(fullHtml, after, /independence/i).includes(o.independence))

    const reg = esc(REGISTRATION.statement)
    assert.ok(rowIn(fullHtml, reg, /source status/i).includes("Terminated (recruitment)"), "the producer's status words verbatim")
    assert.ok(rowIn(fullHtml, reg, /population/i).includes(REGISTRATION.population.value))
    const comparator = rowIn(fullHtml, reg, /comparator/i)
    assert.ok(comparator.includes("not_reported") && comparator.includes(REGISTRATION.comparator.reason))
    assert.ok(rowIn(fullHtml, reg, /observation/i).includes("trial_registration"))
    assert.ok(rowIn(fullHtml, reg, /addresses/i).includes("registration"))
    assert.ok(rowIn(fullHtml, reg, /result/i).includes("registration_only"))
    assert.ok(rowIn(fullHtml, reg, /first available/i).includes("the record's first posting date was not checked"))
    assert.ok(rowIn(fullHtml, reg, /timing/i).includes(UNKNOWN_WORDS))
    assert.ok(rowIn(fullHtml, esc(EARLY_STATEMENT), /timing/i).includes(BEFORE_WORDS))
  })

  it("shows the correction beside the original, the original text unchanged", () => {
    const c = OUTCOME.correction.entry
    for (const text of [c.corrects, c.text, c.reason]) assert.ok(fullHtml.includes(esc(text)), text)
    assert.ok(fullHtml.includes(esc(full.entries[0].entry.rationale)), "the original rationale is shown unchanged")
    assert.ok(fullHtml.indexOf(esc(c.text)) > fullHtml.indexOf(esc(full.entries[0].entry.statement)), "the correction follows the prediction it corrects")
  })

  it("(C4.2) a correction of a correction appears with it, in seq order", () => {
    const c1 = esc(OUTCOME.correction.entry.text)
    const c2 = esc(CHAIN_TEXT)
    assert.ok(fullHtml.includes(c2))
    assert.ok(fullHtml.indexOf(c2) > fullHtml.indexOf(c1))
    const chain = smallest(fullHtml, [c1, c2])
    assert.ok(chain)
    for (const other of [OUTCOME.entry.statement, REGISTRATION.statement, EARLY_STATEMENT]) assert.ok(!chain.html.includes(esc(other)), "the chain stands beside the prediction, not among the outcomes")
  })

  it("(T6) a correction of an outcome appears beside that outcome", () => {
    const beside = smallest(fullHtml, [esc(OUTCOME.entry.statement), esc(OUTCOME_CORRECTION)])
    assert.ok(beside)
    for (const other of [REGISTRATION.statement, EARLY_STATEMENT]) assert.ok(!beside.html.includes(esc(other)), "not among the other outcomes")
  })

  it("shows the omitted list with each reason, and the not_exported list (C5)", () => {
    assert.equal(restricted.omitted.length, 5)
    for (const o of restricted.omitted) assert.equal(o.reason, OMITTED_REASON)
    for (const ev of [...CLAIMS.claims[0].evidence, ...OUTCOME.claim.evidence]) assert.ok(!restrictedHtml.includes(esc(ev.passage)), "no omitted passage text")
    assert.equal(NOT_EXPORTED.length, 8)
    for (const n of NOT_EXPORTED) {
      const item = smallest(restrictedHtml, [esc(n.records), esc(n.reason)])
      assert.ok(item, `${n.records} with its reason`)
    }
  })

  it("(T6) the omitted reason beside each evidence id, in the claim's evidence and in the omitted list", () => {
    const evidenceIds = allEvidence(restricted).map((e) => e.evidence_id)
    for (const id of evidenceIds) {
      const holders = elements(restrictedHtml).filter(
        (e) => e.html.includes(id) && e.html.includes(OMITTED_REASON) && evidenceIds.every((other) => other === id || !e.html.includes(other))
      )
      const innermost = holders.filter((h) => !holders.some((x) => x !== h && h.html.includes(x.html)))
      assert.ok(innermost.length >= 2, `${id}: the reason beside it in two places, got ${innermost.length}`)
    }
  })

  it("adds no text that is not in the export except fixed labels", () => {
    const strings = (value: unknown, out: string[] = []): string[] => {
      if (typeof value === "string") out.push(value)
      else if (value !== null && typeof value === "object") for (const v of Object.values(value)) strings(v, out)
      return out
    }
    /** The words left in the markup's text once every data string of length 4 or more is taken out. */
    const labels = (dossier: Obj) => {
      const data = [...new Set(strings(dossier).filter((x) => x.length >= 4))].sort((a, b) => b.length - a.length)
      let left = unesc(render(dossier, seeded.runId).replace(/<[^>]*>/g, "\n"))
      for (const d of data) left = left.split(d).join("\n")
      return new Set(left.split(/\s+/).filter((w) => w.length > 0))
    }
    // The same dossier with every prose string (any string with a space) replaced by a unique token: labels that
    // come from the component stay, anything the component composed from the data would change.
    let n = 0
    const swap = (value: unknown): unknown => {
      if (typeof value === "string") return value.includes(" ") ? `QX${n++}XQ` : value
      if (Array.isArray(value)) return value.map(swap)
      if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)]))
      return value
    }
    for (const dossier of [full, restricted]) {
      const a = labels(dossier)
      const b = labels(swap(dossier) as Obj)
      assert.deepEqual([...b].filter((w) => w.includes("QX")), [], "no swapped data is shown in another form")
      assert.deepEqual([...a].sort(), [...b].sort(), "the words outside the data are the same whatever the data says")
    }
  })

  it("(10) rendering made no fetch", () => {
    render(full, seeded.runId)
    render(restricted, seeded.runId)
    assert.equal(network.calls(), 0)
  })
})

