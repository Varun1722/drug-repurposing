// 007d: the adapter for the stage 1 known-treatment overlap job (lib/candidate-service.ts), against a
// scripted service. Written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 007-evidence-records.md, 007d) by an independent author, without reading the code under test.
//
// The wire results come from two places: the hand-built world (services/stage1/tests/fixtures/
// treatment_overlap_tiny.json, its hand-computed numbers laid out as wire v1 here) and the recorded
// rheumatoid arthritis job (tests/fixtures/treatment-overlap-ra.recorded.json). Each refused result
// breaks one field of an otherwise valid one.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, it } from "node:test"
import { count } from "drizzle-orm"

import { CandidateRecordError, saveRecordedCandidate } from "../lib/candidate-records"
import {
  parseTreatmentOverlapResult,
  pollCandidateJob,
  pollTreatmentOverlapJob,
  submitTreatmentOverlapJob,
} from "../lib/candidate-service"
import { candidateHypotheses, runManifests } from "../lib/db-schema"
import { ExternalCallError } from "../lib/retry"
import { createRun } from "../lib/runs"
import { newTestDb } from "./_db"
import { mockFetch, res } from "./_fetch"

type Obj = Record<string, any>

const BASE = "http://stage1.internal:8001"
const ROUTE = "/submit/treatment-overlap"
const TINY = JSON.parse(
  readFileSync(new URL("../../services/stage1/tests/fixtures/treatment_overlap_tiny.json", import.meta.url), "utf8")
) as Obj
const RA_URL = new URL("./fixtures/treatment-overlap-ra.recorded.json", import.meta.url)
/** Read when a test needs it, so a missing recording fails only the tests that use it. */
const recordedRa = (): Obj => JSON.parse(readFileSync(RA_URL, "utf8")) as Obj

const T = TINY.target_group as string
const DONOR_NAMES: Record<string, string | null> = {
  "MONDO:0000002": "donor A",
  "MONDO:0000003": null, // no PrimeKG node and no disease-list name: the service sends null
  "MONDO:0000004": "donor C",
  "MONDO:0000005": "donor E",
}

const drug = (ecId: string) => {
  const n = Number(ecId.slice(3))
  // Drug 7's list entry has no DrugBank id: the service sends null, never an empty string.
  return { drug_ec_id: ecId, drug_name: `drug ${n}`, drug_curie: `CHEBI:${n}`, drugbank_id: n === 7 ? null : `DB0000${n}` }
}

const SETTINGS = {
  top_k_max: 100,
  score_decimals: 9,
  similarity: "jaccard",
  donor_exclusions: ["self_group"],
  tie_break: "score_desc_then_drug_ec_id_asc",
  controls_basis: "matrix_snapshot_known_positives",
}
const SNAPSHOT = {
  matrix_revision: "d6b121bf38112cf28e7c813d0a062651757c52a1",
  matrix_last_modified: "2026-07-01T10:24:15+00:00",
  drug_list_revision: "drug-rev",
  disease_list_revision: "disease-rev",
  nodes_sha256: "ab".repeat(32),
}
const match = (mondoId: string, name: string) => ({
  mondo_id: mondoId,
  name,
  match_type: "name",
  matched_text: name,
  in_matrix_filter: true,
  prevalence_world: null,
})

type Group = { group_id: string; basis: string; member_mondo_ids: string[] }
const TINY_GROUP: Group = { group_id: T, basis: TINY.group_basis, member_mondo_ids: [T] }
/** A PrimeKG node with one member, shaped like rheumatoid arthritis's. */
const NODE_8383: Group = { group_id: "8383", basis: "primekg_node", member_mondo_ids: ["MONDO:0008383"] }

/**
 * The hand-built world's expected numbers as a wire v1 result, for one of the fixture's top_k cases.
 * The disease is the group's first member; every control is known for it, and D5 (returned at
 * top_k 10, past the cut at 2 and 0) was trained negative for it, so `n_trained_negative` is 1.
 */
function tinyWire(topK: "10" | "2" | "0" = "10", group: Group = TINY_GROUP): Obj {
  const exp = TINY.expected
  const cut = exp.by_top_k[topK]
  const self = group.member_mondo_ids[0]
  return {
    schema_version: 1,
    source: "treatment_overlap",
    query: "target disease",
    status: "ok",
    reason: null,
    disease: match(self, "target disease"),
    choices: [],
    group: structuredClone(group),
    snapshot: { ...SNAPSHOT },
    settings: { top_k: Number(topK), ...SETTINGS },
    knowledge: { n_pairs: TINY.knowledge.n_pairs, n_from_labels: TINY.knowledge.n_pairs, n_from_flags: 0, n_dropped_not_live: TINY.knowledge.n_dropped },
    population: { ...exp.population, n_returned: cut.n_returned, n_trained_negative: 1 },
    common_pool: { ...exp.common_pool },
    n_donors: exp.n_donors,
    donors: exp.donors
      .filter((d: Obj) => cut.donor_group_ids.includes(d.group_id))
      .map((d: Obj) => ({
        group_id: d.group_id,
        basis: "mondo_id",
        name: DONOR_NAMES[d.group_id],
        n_known: d.n_known,
        n_shared: d.n_shared,
        jaccard: d.jaccard,
      })),
    rows: cut.rows.map((r: Obj) => ({
      ...drug(r.drug_ec_id),
      score: r.score,
      rank: r.rank,
      rank_lo: r.rank_lo,
      rank_hi: r.rank_hi,
      tied: r.tied,
      in_common_pool: r.in_common_pool,
      trained_negative_for: r.drug_ec_id === "EC:00005" ? [self] : [],
      donor_group_ids: [...r.donor_group_ids],
    })),
    controls: exp.controls.map((id: string) => ({ ...drug(id), known_for_mondo_ids: [self] })),
  }
}

/**
 * The hand-built world on a merged PrimeKG node (MONDO:0000001 and its sibling MONDO:0000007), with a
 * donor of each basis: B is a UMLS target, E a PrimeKG node, A and C MONDO ids. D3 is known only for
 * the sibling; D2 for both; D5 was trained negative for both.
 */
function mergedWire(): Obj {
  const members = ["MONDO:0000001", "MONDO:0000007"]
  const w = tinyWire("10", { group_id: "1_7", basis: "primekg_node", member_mondo_ids: members })
  const renamed: Record<string, [string, string]> = { "MONDO:0000003": ["UMLS:C0000003", "other_vocabulary"], "MONDO:0000005": ["5", "primekg_node"] }
  for (const d of w.donors) {
    if (renamed[d.group_id]) [d.group_id, d.basis] = renamed[d.group_id]
  }
  // jaccard desc, then group_id in string order: E ("5") now sorts before C ("MONDO:0000004").
  w.donors.sort((a: Obj, b: Obj) => b.jaccard - a.jaccard || (a.group_id < b.group_id ? -1 : 1))
  for (const r of w.rows) r.donor_group_ids = r.donor_group_ids.map((g: string) => renamed[g]?.[0] ?? g)
  w.rows[3].trained_negative_for = [...members]
  w.controls[1].known_for_mondo_ids = [...members]
  w.controls[2].known_for_mondo_ids = ["MONDO:0000007"]
  return w
}

/** A disease the knowledge does not hold: no_evidence, counts set, nothing ranked. */
function noKnownWire(): Obj {
  const target = "MONDO:0000099"
  return {
    ...tinyWire(),
    query: "unknown to the snapshot",
    status: "no_evidence",
    reason: "no_known_drug_for_the_disease",
    disease: match(target, "unknown to the snapshot"),
    group: { group_id: target, basis: "mondo_id", member_mondo_ids: [target] },
    population: { n_live: 9, n_controls: 0, n_universe: 9, n_supported: 0, n_unsupported: 9, n_returned: 0, n_trained_negative: 0 },
    common_pool: { n_pool: 3, n_supported: 0, n_unsupported: 3, n_controls: 0 },
    n_donors: 0,
    donors: [],
    rows: [],
    controls: [],
  }
}

/** Donors that share only controls: no_evidence with every donor counted and none returned. */
function sharesOnlyControlsWire(): Obj {
  return {
    ...tinyWire("0"),
    status: "no_evidence",
    reason: "no_similar_disease_knows_another_drug",
    population: { n_live: 9, n_controls: 3, n_universe: 6, n_supported: 0, n_unsupported: 6, n_returned: 0, n_trained_negative: 1 },
    common_pool: { n_pool: 3, n_supported: 0, n_unsupported: 3, n_controls: 0 },
  }
}

/** A name the lookup cannot settle: no group, no counts, nothing ranked. */
function chooseWire(status: "choose" | "unresolved" = "choose"): Obj {
  return {
    ...tinyWire(),
    query: "ra",
    status,
    reason: null,
    disease: null,
    choices: status === "choose" ? [match("MONDO:0008383", "rheumatoid arthritis"), match("MONDO:0018881", "refractory anemia")] : [],
    group: null,
    population: null,
    common_pool: null,
    n_donors: null,
    donors: [],
    rows: [],
    controls: [],
  }
}

function refused(value: unknown, what: string) {
  let error: unknown
  try {
    parseTreatmentOverlapResult(value)
  } catch (e) {
    error = e
  }
  assert.ok(error instanceof ExternalCallError, `${what}: expected ExternalCallError, got ${String(error)}`)
  assert.equal(error.kind, "bad_response", what)
}

async function failure(promise: Promise<unknown>): Promise<ExternalCallError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e
  )
  assert.ok(error instanceof ExternalCallError, `expected ExternalCallError, got ${String(error)}`)
  return error
}

let mock: ReturnType<typeof mockFetch> | undefined
beforeEach(() => {
  process.env.STAGE1_API_URL = `${BASE}/`
})
afterEach(() => {
  mock?.restore()
  mock = undefined
  delete process.env.STAGE1_API_URL
})

const job = (state: string, extra: object = {}) => res(200, { job_id: "abc", state, ...extra })

// ---------- the result: accepted as sent ----------

describe("parseTreatmentOverlapResult accepts a valid result exactly as sent", () => {
  it("the recorded rheumatoid arthritis job", () => {
    const result = recordedRa().result
    assert.deepEqual(parseTreatmentOverlapResult(structuredClone(result)), result)
  })

  for (const topK of ["10", "2", "0"] as const) {
    it(`the hand-built world at top_k ${topK} (a cut inside a tie at 2; a trained negative past the cut at 2 and 0)`, () => {
      const wire = tinyWire(topK)
      assert.deepEqual(parseTreatmentOverlapResult(structuredClone(wire)), wire)
    })
  }

  it("the hand-built world on a one-member PrimeKG node", () => {
    const wire = tinyWire("10", NODE_8383)
    assert.deepEqual(parseTreatmentOverlapResult(structuredClone(wire)), wire)
  })

  it("a merged node: a sibling-only control, a trained negative for both members, donors of every basis", () => {
    const wire = mergedWire()
    assert.deepEqual(
      wire.donors.map((d: Obj) => [d.group_id, d.basis]),
      [
        ["MONDO:0000002", "mondo_id"],
        ["5", "primekg_node"],
        ["MONDO:0000004", "mondo_id"],
        ["UMLS:C0000003", "other_vocabulary"],
      ]
    )
    assert.deepEqual(parseTreatmentOverlapResult(structuredClone(wire)), wire)
  })

  it("no_evidence with its counts and no rows, choose with choices, unresolved with nothing", () => {
    for (const wire of [noKnownWire(), chooseWire("choose"), chooseWire("unresolved")]) {
      assert.deepEqual(parseTreatmentOverlapResult(structuredClone(wire)), wire)
    }
  })

  it("donors that share only controls: no_evidence with every donor counted and none returned", () => {
    const wire = sharesOnlyControlsWire()
    assert.deepEqual(parseTreatmentOverlapResult(structuredClone(wire)), wire)
  })
})

// ---------- the result: each single-field break is refused ----------

// Each case breaks one field of a result that passes unbroken (checked first), chosen so that, as far
// as the contract's checks go, only the check the case names can fire. The contract fixes no error
// wording, so the tests assert the kind (`bad_response`), not the message.
describe("parseTreatmentOverlapResult refuses a result that breaks one field", () => {
  const cases: [string, (w: Obj) => void, () => Obj][] = [
    ["an unknown key at the top level", (w) => void (w.fused_score = 1), tinyWire],
    ["an unknown key in a row", (w) => void (w.rows[0].phenotype_match = true), tinyWire],
    ["an unknown key in a donor", (w) => void (w.donors[0].weight = 1), tinyWire],
    ["an unknown key in a control", (w) => void (w.controls[0].score = 0), tinyWire],
    ["an unknown key in the population", (w) => void (w.population.n_other = 0), tinyWire],
    ["an unknown key in the settings", (w) => void (w.settings.threshold = 0), tinyWire],
    ["an unknown key in the snapshot", (w) => void (w.snapshot.extra = "x"), tinyWire],
    ["an unknown key in the group", (w) => void (w.group.extra = "x"), tinyWire],
    ["an unknown key in the disease", (w) => void (w.disease.extra = "x"), tinyWire],
    ["a schema_version other than 1", (w) => void (w.schema_version = 2), tinyWire],
    ["a source other than treatment_overlap", (w) => void (w.source = "matrix"), tinyWire],
    ["a score off by 1e-6", (w) => void (w.rows[0].score = 0.700001), tinyWire],
    ["a score of a tied row off by 1e-6", (w) => void (w.rows[2].score = 0.250001), tinyWire],
    ["a Jaccard that does not match its counts", (w) => void (w.donors[0].n_known = 4), tinyWire],
    ["a Jaccard above 1", (w) => void Object.assign(w.donors[0], { jaccard: 1.5 }), tinyWire],
    ["a donor sharing no drug", (w) => void (w.donors[3].n_shared = 0), tinyWire],
    ["donors out of order", (w) => void ([w.donors[1], w.donors[3]] = [w.donors[3], w.donors[1]]), tinyWire],
    [
      "rows out of order: a tie shown by descending id",
      (w) => {
        ;[w.rows[1], w.rows[2]] = [w.rows[2], w.rows[1]]
        w.rows[1].rank = 2
        w.rows[2].rank = 3
      },
      tinyWire,
    ],
    [
      "rows out of order: a lower score first, every span consistent with the shown order",
      (w) => {
        const [d4, d6, d7, d5] = w.rows
        Object.assign(d5, { rank: 2, rank_lo: 2, rank_hi: 2, tied: false })
        Object.assign(d6, { rank: 3, rank_lo: 3, rank_hi: 4, tied: true })
        Object.assign(d7, { rank: 4, rank_lo: 3, rank_hi: 4, tied: true })
        w.rows = [d4, d5, d6, d7]
      },
      tinyWire,
    ],
    ["a wrong rank", (w) => void (w.rows[1].rank = 3), tinyWire],
    ["a wrong span: tied rows with different spans (one ends its tie early)", (w) => void Object.assign(w.rows[1], { rank_hi: 2, tied: false }), tinyWire],
    ["a wrong span: past the supported drugs", (w) => void Object.assign(w.rows[3], { rank_hi: 5, tied: true }), tinyWire],
    ["a wrong span: starting after its rank", (w) => void Object.assign(w.rows[0], { rank_lo: 2, tied: true }), tinyWire],
    ["the tied flag set on a row alone in its span", (w) => void (w.rows[0].tied = true), tinyWire],
    ["the tied flag cleared on a tied row", (w) => void (w.rows[1].tied = false), tinyWire],
    ["counts that do not add up: supported + unsupported != universe", (w) => void (w.population.n_unsupported = 3), tinyWire],
    ["counts that do not add up: universe + controls != live (n_live)", (w) => void (w.population.n_live = 10), tinyWire],
    ["counts that do not add up: universe + controls != live (n_controls)", (w) => void (w.population.n_controls = 4), tinyWire],
    ["counts that do not add up: returned", (w) => void (w.population.n_returned = 3), tinyWire],
    ["counts that do not add up: controls listed != n_controls", (w) => void w.controls.pop(), tinyWire],
    // At top_k 2 not every supported drug is returned, so only the part-over-pool check applies.
    ["counts that do not add up: common pool part over the pool", (w) => void (w.common_pool.n_supported = 4), () => tinyWire("2")],
    ["counts that do not add up: fewer donors counted than returned", (w) => void (w.n_donors = 3), tinyWire],
    ["n_trained_negative greater than n_universe", (w) => void (w.population.n_trained_negative = 7), tinyWire],
    ["n_trained_negative below the returned rows that name a member", (w) => void (w.population.n_trained_negative = 0), tinyWire],
    // All four supported drugs are returned, so the rows in the pool must be exactly n_supported (2).
    ["a flipped in_common_pool", (w) => void (w.rows[1].in_common_pool = true), tinyWire],
    [
      "a donor equal to the target group",
      (w) => {
        w.donors[0].group_id = T
        w.rows[0].donor_group_ids[0] = T
      },
      tinyWire,
    ],
    ["a donor basis primekg_node on a MONDO id", (w) => void (w.donors[0].basis = "primekg_node"), tinyWire],
    ["a donor basis other_vocabulary on a MONDO id", (w) => void (w.donors[0].basis = "other_vocabulary"), tinyWire],
    ["a donor basis mondo_id on a UMLS id", (w) => void (w.donors[3].basis = "mondo_id"), mergedWire],
    ["a donor basis mondo_id on a PrimeKG node id", (w) => void (w.donors[1].basis = "mondo_id"), mergedWire],
    ["a row citing a donor not in donors", (w) => void (w.rows[3].donor_group_ids = ["MONDO:0000099"]), tinyWire],
    ["a row with no donor", (w) => void (w.rows[1].donor_group_ids = []), tinyWire],
    ["a row's donors out of the donors' order", (w) => void w.rows[0].donor_group_ids.reverse(), tinyWire],
    ["a donor behind no returned row", (w) => void w.rows[1].donor_group_ids.splice(0, 1, "MONDO:0000005"), tinyWire],
    ["a control returned as a row", (w) => void Object.assign(w.rows[3], drug("EC:00003")), tinyWire],
    // A duplicate in a sorted list sits next to its twin, so a strict order check may fire as well.
    ["a duplicated row drug id", (w) => void Object.assign(w.rows[2], drug("EC:00006")), tinyWire],
    ["two controls swapped", (w) => void ([w.controls[0], w.controls[1]] = [w.controls[1], w.controls[0]]), tinyWire],
    ["trained_negative_for naming a group that is not a member", (w) => void (w.rows[3].trained_negative_for = ["MONDO:0000002"]), tinyWire],
    ["trained_negative_for repeating a member", (w) => void (w.rows[3].trained_negative_for = [T, T]), tinyWire],
    ["trained_negative_for unsorted", (w) => void w.rows[3].trained_negative_for.reverse(), mergedWire],
    ["known_for_mondo_ids empty", (w) => void (w.controls[0].known_for_mondo_ids = []), tinyWire],
    ["known_for_mondo_ids naming a group that is not a member", (w) => void (w.controls[0].known_for_mondo_ids = ["MONDO:0000002"]), tinyWire],
    ["known_for_mondo_ids unsorted", (w) => void w.controls[1].known_for_mondo_ids.reverse(), mergedWire],
    // The group must agree with the disease: basis, members and id.
    ["group: basis mondo_id on a PrimeKG node id", (w) => void (w.group.basis = "mondo_id"), () => tinyWire("10", NODE_8383)],
    [
      "group: PrimeKG members that do not follow its node id",
      (w) => void (w.group.member_mondo_ids = ["MONDO:0000001", "MONDO:0008383"]),
      () => tinyWire("10", NODE_8383),
    ],
    ["group: a MONDO-id group with a second member", (w) => void w.group.member_mondo_ids.push("MONDO:0000007"), tinyWire],
    ["group: the disease is another MONDO id (PrimeKG node)", (w) => void (w.disease.mondo_id = "MONDO:0000001"), () => tinyWire("10", NODE_8383)],
    ["group: the disease is another MONDO id (MONDO-id group)", (w) => void (w.disease.mondo_id = "MONDO:0000002"), tinyWire],
    [
      "no_evidence with rows",
      (w) => {
        w.status = "no_evidence"
        w.reason = "no_similar_disease_knows_another_drug"
      },
      tinyWire,
    ],
    ["no_evidence for no known drug while 3 controls are listed", (w) => void (w.reason = "no_known_drug_for_the_disease"), sharesOnlyControlsWire],
    ["ok with a reason", (w) => void (w.reason = "no_similar_disease"), tinyWire],
    ["ok with a choice", (w) => void (w.choices = [match(T, "target disease")]), tinyWire],
    ["choose with no choices", (w) => void (w.choices = []), chooseWire],
    ["an unknown status", (w) => void (w.status = "partial"), tinyWire],
    ["a string score", (w) => void (w.rows[0].score = "0.7"), tinyWire],
  ]

  for (const [what, edit, base] of cases) {
    it(what, () => {
      const wire = base()
      assert.doesNotThrow(() => parseTreatmentOverlapResult(structuredClone(wire)), "the unbroken result passes")
      edit(wire)
      refused(wire, what)
    })
  }

  it("no_evidence carrying a donor", () => {
    const wire = noKnownWire()
    wire.donors = [{ group_id: "MONDO:0000002", basis: "mondo_id", name: "donor A", n_known: 3, n_shared: 1, jaccard: 1 / 3 }]
    refused(wire, "no_evidence with a donor")
  })

  it("choose carrying counts", () => {
    const wire = chooseWire()
    wire.population = tinyWire().population
    refused(wire, "choose with counts")
  })

  it("a recorded RA row whose score is off by 1e-6", () => {
    const result = recordedRa().result
    assert.doesNotThrow(() => parseTreatmentOverlapResult(structuredClone(result)), "the unbroken result passes")
    result.rows[0].score += 1e-6
    refused(result, "RA score off by 1e-6")
  })

  it("not an object at all", () => {
    for (const value of [null, [], "result", 1]) refused(value, JSON.stringify(value))
  })
})

// ---------- submit and poll ----------

describe("submitTreatmentOverlapJob", () => {
  it("posts {query, top_k} to the overlap route and returns the job id", async () => {
    mock = mockFetch({ [ROUTE]: res(202, { job_id: "abc", state: "queued" }) })
    assert.deepEqual(await submitTreatmentOverlapJob({ query: "rheumatoid arthritis", topK: 10 }), { jobId: "abc" })
    const [call] = mock.calls
    assert.equal(call.url, `${BASE}${ROUTE}`)
    assert.equal(call.init.method, "POST")
    assert.deepEqual(JSON.parse(String(call.init.body)), { query: "rheumatoid arthritis", top_k: 10 })
  })

  it("sends top_k 0 as asked", async () => {
    mock = mockFetch({ [ROUTE]: res(202, { job_id: "abc", state: "queued" }) })
    await submitTreatmentOverlapJob({ query: "ra", topK: 0 })
    assert.deepEqual(JSON.parse(String(mock.calls[0].init.body)), { query: "ra", top_k: 0 })
  })

  it("surfaces a rejected request (422) as a client error and does not retry", async () => {
    mock = mockFetch({ [ROUTE]: res(422, { detail: [{ msg: "Field required" }] }) })
    const error = await failure(submitTreatmentOverlapJob({ query: "ra", topK: 101 }))
    assert.equal(error.kind, "client")
    assert.equal(mock.count(ROUTE), 1)
  })

  it("refuses a reply with no job id", async () => {
    mock = mockFetch({ [ROUTE]: res(202, { state: "queued" }) })
    assert.equal((await failure(submitTreatmentOverlapJob({ query: "ra", topK: 5 }))).kind, "bad_response")
  })
})

describe("pollTreatmentOverlapJob", () => {
  const kind = { kind: "treatment_overlap" }

  it("reports a waiting or running overlap job", async () => {
    mock = mockFetch({ "/status/abc": [job("queued", kind), job("running", kind)] })
    assert.deepEqual(await pollTreatmentOverlapJob("abc"), { state: "queued", jobId: "abc" })
    assert.deepEqual(await pollTreatmentOverlapJob("abc"), { state: "running", jobId: "abc" })
  })

  it("returns a finished overlap result exactly as sent", async () => {
    const wire = tinyWire()
    mock = mockFetch({ "/status/abc": job("done", { ...kind, result: wire }) })
    assert.deepEqual(await pollTreatmentOverlapJob("abc"), { state: "done", jobId: "abc", result: wire })
  })

  it("returns a failed job with what raised", async () => {
    const error = { kind: "OverCapError", message: "result is 600000 bytes, over 524288" }
    mock = mockFetch({ "/status/abc": job("failed", { ...kind, error }) })
    assert.deepEqual(await pollTreatmentOverlapJob("abc"), { state: "failed", jobId: "abc", error })
  })

  it("returns an id the service does not know as unknown", async () => {
    mock = mockFetch({ "/status/gone": res(404, { job_id: "gone", state: "unknown" }) })
    assert.deepEqual(await pollTreatmentOverlapJob("gone"), { state: "unknown", jobId: "gone" })
  })

  it("refuses a done job whose result breaks the re-check", async () => {
    const wire = tinyWire()
    wire.rows[0].score = 0.700001
    mock = mockFetch({ "/status/abc": job("done", { ...kind, result: wire }) })
    assert.equal((await failure(pollTreatmentOverlapJob("abc"))).kind, "bad_response")
  })

  it("refuses a candidate job, and a reply that does not say its kind", async () => {
    for (const reply of [
      job("queued", { kind: "candidates" }),
      job("done", { kind: "candidates", result: { query: "ra", status: "ok" } }),
      job("done", { result: tinyWire() }), // no kind
      job("running"), // no kind
    ]) {
      mock = mockFetch({ "/status/abc": reply })
      assert.equal((await failure(pollTreatmentOverlapJob("abc"))).kind, "bad_response")
      mock.restore()
    }
  })
})

describe("pollCandidateJob and the job kind", () => {
  const table = { query: "ra", status: "ok", candidates: [] }

  it("refuses an overlap job", async () => {
    for (const reply of [job("queued", { kind: "treatment_overlap" }), job("done", { kind: "treatment_overlap", result: tinyWire() })]) {
      mock = mockFetch({ "/status/abc": reply })
      assert.equal((await failure(pollCandidateJob("abc"))).kind, "bad_response")
      mock.restore()
    }
  })

  it("accepts a candidate job with kind candidates, and still one without a kind", async () => {
    for (const extra of [{ kind: "candidates" }, {}]) {
      mock = mockFetch({ "/status/abc": job("done", { ...extra, result: table }) })
      assert.deepEqual(await pollCandidateJob("abc"), { state: "done", jobId: "abc", result: table })
      mock.restore()
    }
  })
})

// ---------- 007a: the candidate record refuses an overlap result ----------

describe("saveRecordedCandidate", () => {
  const CANDIDATE = JSON.parse(readFileSync(new URL("./fixtures/candidate-ra.recorded.json", import.meta.url), "utf8")) as Obj

  function input(result: unknown) {
    const f = structuredClone(CANDIDATE)
    return {
      request: f.request,
      jobId: f.job_id,
      recordedAt: f.recorded_at,
      result,
      pick: { list: "candidates" as const, drugEcId: "EC:01600" },
      code: { web: { state: "pinned" as const, value: "0123456789abcdef0123456789abcdef01234567" }, stage1: f.pins.stage1_code },
      policy: f.pins.policy,
      budget: f.pins.budget,
      parentRunId: f.pins.parent_run_id,
    }
  }

  it("refuses a treatment-overlap result as invalid and writes nothing", async () => {
    const { db, close } = await newTestDb()
    try {
      const rows = async () => [
        (await db.select({ n: count() }).from(runManifests))[0].n,
        (await db.select({ n: count() }).from(candidateHypotheses))[0].n,
      ]
      const runId = await createRun(db, "user_test", "rheumatoid arthritis")
      for (const result of [tinyWire(), { ...tinyWire(), candidates: [{ drug_ec_id: "EC:01600" }] }]) {
        await assert.rejects(
          saveRecordedCandidate(db, "user_test", runId, input(result)),
          (e: unknown) => e instanceof CandidateRecordError && e.kind === "invalid"
        )
      }
      assert.deepEqual(await rows(), [0, 0])
      // The same save with the recorded candidate table goes through: the result was the reason.
      assert.ok(await saveRecordedCandidate(db, "user_test", runId, input(structuredClone(CANDIDATE.result))))
      assert.deepEqual(await rows(), [1, 1])
    } finally {
      await close()
    }
  })
})
