// 007c: reading a recorded profile comparison and turning a researcher's choice into a decision
// (lib/profile-comparison.ts). Written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 007-evidence-records.md, 007c) by an independent author, without reading the code under test.
// "Failure case N" is the contract's numbering.
//
// The hand-built wire file (tests/fixtures/profile-comparison.tiny.json) is the tiny world's
// expected.universe_full.json laid out as wire v1. Each refused file breaks one schema-valid field
// of it, so only the rule under test can catch the break.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import type { CandidatesRequest } from "../lib/candidate-service"
import {
  decide,
  nameRequest,
  parseProfileComparison,
  PROFILE_BORROWED_MAX,
  ProfileComparisonError,
  ProfileDecisionError,
} from "../lib/profile-comparison"

type Obj = Record<string, any>

const TINY_TEXT = readFileSync(new URL("./fixtures/profile-comparison.tiny.json", import.meta.url), "utf8")
const tiny = (): Obj => JSON.parse(TINY_TEXT) as Obj
/** Read when a test needs it, so a missing recording fails only the tests that use it. */
const recorded = (mode: "universe_full" | "family_withheld"): Obj =>
  JSON.parse(
    readFileSync(new URL(`../lib/recorded/profile-comparison.49cd7222fdb10536.${mode}.json`, import.meta.url), "utf8")
  ) as Obj

const PROFILE_ID = "0123456789abcdef"

function bad(value: Obj, rule: string) {
  assert.throws(
    () => parseProfileComparison(value),
    (error: unknown) => {
      assert.ok(error instanceof ProfileComparisonError, String(error))
      assert.ok(error.message.startsWith(`bad_fixture: ${rule}:`), error.message)
      return true
    }
  )
}

function refused(call: () => unknown, kind: string) {
  assert.throws(call, (error: unknown) => {
    assert.ok(error instanceof ProfileDecisionError, String(error))
    assert.equal(error.kind, kind)
    return true
  })
}

/** Set `excluded` on the profile finding at `index` and on every card Finding that points at it. */
function setExcluded(value: Obj, index: number, excluded: boolean) {
  const stack: unknown[] = [value]
  while (stack.length > 0) {
    const item = stack.pop()
    if (Array.isArray(item)) stack.push(...item)
    else if (item && typeof item === "object") {
      const obj = item as Obj
      if (obj.label === "observed" && obj.index === index) obj.excluded = excluded
      stack.push(...Object.values(obj))
    }
  }
}

describe("parseProfileComparison (failure case 12)", () => {
  it("parses the hand-built file unchanged", () => {
    const parsed = parseProfileComparison(tiny())
    assert.deepEqual(parsed, tiny())
  })

  for (const mode of ["universe_full", "family_withheld"] as const) {
    it(`parses the recorded ${mode} file`, () => {
      const parsed = parseProfileComparison(recorded(mode))
      assert.equal(parsed.mode, mode)
      assert.equal(parsed.profile.profile_id, "49cd7222fdb10536")
      assert.equal(parsed.outcome, "analogues")
    })
  }
})

describe("schema: strict, every key named", () => {
  for (const key of ["score", "rank", "percentile"]) {
    it(`refuses ${key} under a donor drug (failure case 5)`, () => {
      const value = tiny()
      value.cards[1].donor_drugs.drugs[0][key] = 1
      bad(value, "schema")
    })
  }

  it("refuses a score on donor_drugs itself", () => {
    const value = tiny()
    value.cards[1].donor_drugs.score = 0.5
    bad(value, "schema")
  })

  it("refuses an unknown top-level key", () => {
    const value = tiny()
    value.identity = "OMIM:100002"
    bad(value, "schema")
  })

  it("refuses another schema version or kind", () => {
    const version = tiny()
    version.schema_version = 2
    bad(version, "schema")
    const kind = tiny()
    kind.kind = "candidate_table"
    bad(kind, "schema")
  })

  const patterns: [string, (value: Obj) => void][] = [
    ["an OMIM id of 5 digits", (v) => (v.cards[3].disease.omim_id = "OMIM:10004")],
    ["an OMIM id without its prefix", (v) => (v.cards[3].disease.omim_id = "100004")],
    ["a MONDO id of 6 digits", (v) => (v.cards[0].mapping.mondo[0].mondo_id = "MONDO:010002")],
    ["a MONDO id without its prefix", (v) => (v.cards[0].mapping.mondo[0].mondo_id = "0100002")],
    ["an annotation HPO id of 6 digits", (v) => (v.cards[0].discriminator.annotation.hpo_id = "HP:010003")],
    ["a Finding HPO id in lower case", (v) => (v.profile.findings[0].hpo_id = "hp:0100002")],
    ["a MICA HPO id with a suffix", (v) => (v.cards[0].shared.mica.hpo_id = "HP:0100021x")],
    ["a profile id of 15 hex digits", (v) => (v.profile.profile_id = "0123456789abcde")],
    ["a profile id that is not hex", (v) => (v.profile.profile_id = "0123456789abcdeg")],
    ["genetics used in the rank", (v) => (v.reported_genetics.used_in_rank = true)],
    ["another partition", (v) => (v.profile.partition = "calibration")],
    ["an extra key on a card", (v) => (v.cards[0].note = "x")],
    ["an extra key on a resemblance", (v) => (v.cards[0].resemblance.percentile = 99)],
    ["an extra key on a Finding", (v) => (v.cards[0].shared.finding.diagnosis = "x")],
    ["an extra key on a profile Finding", (v) => (v.profile.findings[1].note = "x")],
    ["an extra key on an Annotation", (v) => (v.cards[0].shared.annotation.score = 1)],
  ]
  for (const [name, edit] of patterns) {
    it(`refuses ${name}`, () => {
      const value = tiny()
      edit(value)
      bad(value, "schema")
    })
  }
})

describe("re-check rules, each tripped alone", () => {
  it("rank_order: equal scores out of OMIM id order", () => {
    const value = tiny()
    const [second, third] = [value.cards[1], value.cards[2]]
    ;[second.rank, third.rank] = [third.rank, second.rank]
    value.cards[1] = third
    value.cards[2] = second
    bad(value, "rank_order")
  })

  it("rank_order: a rank that is not its position", () => {
    const value = tiny()
    value.cards.shift() // ranks 2, 3, 4 at positions 1, 2, 3; their spans 2-4 still hold
    bad(value, "rank_order")
  })

  it("rank_order: scores ascending", () => {
    const value = tiny()
    value.cards[0].resemblance.score = 0.3 // below the tie at 0.34657359; its span 1-1 holds
    bad(value, "rank_order")
  })

  it("rank_span: equal scores with different spans", () => {
    const value = tiny()
    value.cards[1].rank_hi = 3
    bad(value, "rank_span")
  })

  it("rank_span: rank_lo above the rank", () => {
    const value = tiny()
    value.cards[0].rank_lo = 2
    value.cards[0].rank_hi = 2
    bad(value, "rank_span")
  })

  it("finding_index: a card Finding differs from the profile finding at its index", () => {
    const value = tiny()
    value.cards[0].shared.finding.term = "Tiny head finding 2"
    bad(value, "finding_index")
  })

  it("finding_index: a card Finding with another HPO id", () => {
    const value = tiny()
    value.cards[0].shared.finding.hpo_id = "HP:0100012"
    bad(value, "finding_index")
  })

  it("finding_kind: a shared finding that is absent", () => {
    const value = tiny()
    setExcluded(value, 1, true)
    bad(value, "finding_kind")
  })

  it("finding_kind: a contradiction whose finding is present", () => {
    const value = tiny()
    setExcluded(value, 2, false)
    bad(value, "finding_kind")
  })

  it("annotation_disease: an annotation of another disease", () => {
    const value = tiny()
    value.cards[0].shared.annotation.database_id = "OMIM:100001"
    bad(value, "annotation_disease")
  })

  it("annotation_disease: a mismatch annotation of another disease", () => {
    const value = tiny()
    value.cards[0].mismatch.annotation.database_id = "OMIM:100003"
    bad(value, "annotation_disease")
  })

  it("annotation_disease: a discriminator annotation of another disease", () => {
    const value = tiny()
    value.cards[2].discriminator.annotation.database_id = "OMIM:100002"
    bad(value, "annotation_disease")
  })

  it("mapping_status: none with a MONDO id", () => {
    const value = tiny()
    value.cards[3].mapping.mondo = [{ mondo_id: "MONDO:0100004", name: "tiny disease four" }]
    bad(value, "mapping_status")
  })

  it("mapping_status: one with two MONDO ids", () => {
    const value = tiny()
    value.cards[0].mapping.mondo.push({ mondo_id: "MONDO:0100099", name: "another" })
    bad(value, "mapping_status")
  })

  it("donor_status: ambiguous_mapping on a card with no mapping", () => {
    const value = tiny()
    value.cards[3].donor_drugs.status = "ambiguous_mapping"
    bad(value, "donor_status")
  })

  it("donor_status: known with n_total 0", () => {
    const value = tiny()
    value.cards[0].donor_drugs.status = "known"
    bad(value, "donor_status")
  })

  it("donor_status: a group on a card with no mapping", () => {
    const value = tiny()
    value.cards[3].donor_drugs.group = { group_id: "MONDO:0100004", basis: "mondo_id", member_mondo_ids: ["MONDO:0100004"] }
    bad(value, "donor_status")
  })

  it("donor_status: more drugs than n_total", () => {
    const value = tiny()
    value.cards[1].donor_drugs.n_total = 1
    value.cards[1].donor_drugs.drugs = value.cards[1].donor_drugs.drugs.slice(0, 2)
    bad(value, "donor_status")
  })

  it("donor_status: a group without the card's mapped MONDO id", () => {
    const value = tiny()
    value.cards[1].donor_drugs.group.member_mondo_ids = ["MONDO:0100009"]
    bad(value, "donor_status")
  })

  it("outcome: abstain with cards", () => {
    const value = tiny()
    value.outcome = "abstain"
    value.abstain_reason = "no_matched_observed_finding"
    bad(value, "outcome")
  })

  it("outcome: analogues with an abstain reason", () => {
    const value = tiny()
    value.abstain_reason = "no_matched_observed_finding"
    bad(value, "outcome")
  })

  it("outcome: abstain without its reason", () => {
    const value = tiny()
    value.outcome = "abstain"
    value.cards = []
    bad(value, "outcome")
  })

  it("outcome: analogues with no cards", () => {
    const value = tiny()
    value.cards = []
    bad(value, "outcome")
  })

  it("settings: a value other than the contract's", () => {
    const value = tiny()
    value.settings.cards_max = 11
    bad(value, "settings")
    const borrowed = tiny()
    borrowed.settings.borrowed_max = 6
    bad(borrowed, "settings")
  })
})

describe("decide", () => {
  const comparison = () => parseProfileComparison(tiny())

  it("borrows at most 5 drugs, Gate B's slots", () => {
    assert.equal(PROFILE_BORROWED_MAX, 5)
  })

  it("confirms a card whose mapping is one", () => {
    assert.deepEqual(decide(comparison(), { kind: "confirm_identity", rank: 1 }), {
      kind: "confirm_identity",
      profile_id: PROFILE_ID,
      omim_id: "OMIM:100002",
      mondo_id: "MONDO:0100002",
    })
  })

  it("refuses to confirm an ambiguous or unmapped card (failure case 2)", () => {
    refused(() => decide(comparison(), { kind: "confirm_identity", rank: 3 }), "mapping_not_one")
    refused(() => decide(comparison(), { kind: "confirm_identity", rank: 4 }), "mapping_not_one")
  })

  it("refuses a rank with no card", () => {
    refused(() => decide(comparison(), { kind: "confirm_identity", rank: 5 }), "no_such_card")
    refused(() => decide(comparison(), { kind: "use_as_analogue", rank: 0, borrow: [] }), "no_such_card")
  })

  it("keeps the profile id and the donor id, and labels borrowed drugs (failure case 5)", () => {
    const decision = decide(comparison(), { kind: "use_as_analogue", rank: 2, borrow: ["EC:00001", "EC:00002"] })
    assert.deepEqual(decision, {
      kind: "use_as_analogue",
      profile_id: PROFILE_ID,
      donor: { omim_id: "OMIM:100001", mondo_id: "MONDO:0100001", group_id: "100001_100009" },
      borrowed: [
        {
          label: "borrowed",
          basis: "matrix_snapshot_known_positive",
          drug_ec_id: "EC:00001",
          drug_name: "Tinydrug 1",
          known_for_mondo_ids: ["MONDO:0100001"],
          donor_omim_id: "OMIM:100001",
        },
        {
          label: "borrowed",
          basis: "matrix_snapshot_known_positive",
          drug_ec_id: "EC:00002",
          drug_name: "Tinydrug 2",
          known_for_mondo_ids: ["MONDO:0100009"],
          donor_omim_id: "OMIM:100001",
        },
      ],
    })
  })

  it("gives an ambiguous donor no MONDO id and no group", () => {
    assert.deepEqual(decide(comparison(), { kind: "use_as_analogue", rank: 3, borrow: [] }), {
      kind: "use_as_analogue",
      profile_id: PROFILE_ID,
      donor: { omim_id: "OMIM:100003", mondo_id: null, group_id: null },
      borrowed: [],
    })
  })

  it("refuses a drug that is not on the card", () => {
    // EC:00021 is a known positive of the group but past the 20 the card lists; EC:00099 a scored row.
    for (const drug of ["EC:00021", "EC:00099"]) {
      refused(() => decide(comparison(), { kind: "use_as_analogue", rank: 2, borrow: [drug] }), "not_borrowable")
    }
    refused(() => decide(comparison(), { kind: "use_as_analogue", rank: 1, borrow: ["EC:00001"] }), "not_borrowable")
  })

  it("borrows five drugs and refuses a sixth", () => {
    const five = ["EC:00001", "EC:00002", "EC:00003", "EC:00004", "EC:00005"]
    const decision = decide(comparison(), { kind: "use_as_analogue", rank: 2, borrow: five })
    assert.equal(decision.kind === "use_as_analogue" && decision.borrowed.length, 5)
    refused(
      () => decide(comparison(), { kind: "use_as_analogue", rank: 2, borrow: [...five, "EC:00006"] }),
      "over_cap"
    )
  })

  it("refuses a duplicate", () => {
    refused(
      () => decide(comparison(), { kind: "use_as_analogue", rank: 2, borrow: ["EC:00001", "EC:00001"] }),
      "duplicate"
    )
  })

  it("none fits: keeps the profile id and borrows nothing", () => {
    assert.deepEqual(decide(comparison(), { kind: "none_fits" }), {
      kind: "none_fits",
      profile_id: PROFILE_ID,
      borrowed: [],
    })
    const withDrugs = { kind: "none_fits", borrow: ["EC:00001"] } as unknown as { kind: "none_fits" }
    refused(() => decide(comparison(), withDrugs), "not_borrowable")
  })

  it("an abstaining comparison has no card to choose", () => {
    const value = tiny()
    value.outcome = "abstain"
    value.abstain_reason = "no_matched_observed_finding"
    value.cards = []
    const abstained = parseProfileComparison(value)
    refused(() => decide(abstained, { kind: "confirm_identity", rank: 1 }), "no_such_card")
    assert.deepEqual(decide(abstained, { kind: "none_fits" }), { kind: "none_fits", profile_id: PROFILE_ID, borrowed: [] })
  })
})

describe("nameRequest (failure case 5)", () => {
  it("is exactly the request for typing the confirmed MONDO id", () => {
    const decision = decide(parseProfileComparison(tiny()), { kind: "confirm_identity", rank: 2 })
    assert.equal(decision.kind, "confirm_identity")
    if (decision.kind !== "confirm_identity") return
    const typed: CandidatesRequest = { query: "MONDO:0100001", variant: "transformed", top_k: 100, matrix_only: false }
    assert.deepEqual(nameRequest(decision, { variant: "transformed", topK: 100, matrixOnly: false }), typed)
    assert.deepEqual(nameRequest(decision, { variant: "raw", topK: 7, matrixOnly: true }), {
      query: "MONDO:0100001",
      variant: "raw",
      top_k: 7,
      matrix_only: true,
    })
  })
})
