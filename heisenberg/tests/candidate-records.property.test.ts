// 007a's formal check (slice contract, 007a "Formal check"), with fast-check:
//   P1 compatibility: any run an app before 0007 could have saved reads the same with and without 0007,
//      and has no candidate records. Harm: an old run that no longer opens, or gains synthesized evidence.
//   P2 fidelity: any valid recorded result reopens canonically identical. Harm: a missing score
//      reopened as 0, or a dropped key.
// Each property also runs against a deliberately broken variant and must fail there.
// Run alone: node --import tsx --test tests/candidate-records.property.test.ts (a failure prints its seed).

import assert, { AssertionError } from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, before, describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import fc from "fast-check"
import { addRunColumnsOf0012 } from "./_legacy-runs"

import { getRunCandidates, saveRecordedCandidate } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { RUN_STEPS } from "../lib/db-schema"
import { createRun, getRunDetail } from "../lib/runs"

type Obj = Record<string, any>
type Input = Omit<Parameters<typeof saveRecordedCandidate>[3], "result"> & { result: Obj }
type Reader = (db: Db, ownerId: string, runId: string) => ReturnType<typeof getRunCandidates>
type Writer = (db: Db, ownerId: string, runId: string, input: Input) => ReturnType<typeof saveRecordedCandidate>
type Store = { db: Db; pg: PGlite }

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const OWNER = "user_prop"
const LISTS = ["candidates", "known_controls", "excluded"] as const

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}

/** A database with the migration files applied as worker-scores.test.ts does; `upTo` excludes that prefix and later. */
async function migratedStore(upTo?: string): Promise<Store> {
  const pg = new PGlite()
  const files = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
  for (const file of files.filter((f) => upTo === undefined || f < upTo)) {
    for (const statement of readFileSync(join(MIGRATIONS, file), "utf8").split("--> statement-breakpoint")) await pg.exec(statement)
  }
  // 008c: the reader selects every column of `runs`; a database from before 0007 carries 0012's at their defaults
  if (upTo !== undefined) await addRunColumnsOf0012(pg)
  return { pg, db: drizzle(pg, { schema }) as unknown as Db }
}

// Every table that points at runs is truncated with it (CASCADE), on B the 0007 tables too.
const clean = (s: Store) => s.pg.exec(`TRUNCATE runs, run_steps, dock_jobs, docking_results, chat_messages RESTART IDENTITY CASCADE`)

// ---------- generators ----------

const text = (maxLength = 16, minLength = 0) => fc.string({ unit: "grapheme", minLength, maxLength }).filter((s) => !s.includes("\u0000"))
const finite = fc.double({ noNaN: true, noDefaultInfinity: true })
const opt = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: null })
const when = fc.date({ min: new Date("2025-01-01T00:00:00Z"), max: new Date("2026-12-01T00:00:00Z"), noInvalidDate: true }).map((d) => d.toISOString())
const json = fc.jsonValue({ maxDepth: 2 })
// "__proto__" as a key is left to its own example test (candidate-records.test.ts): the contract lets the
// writer keep it or refuse it, and this property is about valid results kept.
const dict = <T>(value: fc.Arbitrary<T>) => fc.dictionary(text(12).filter((k) => k !== "__proto__"), value, { maxKeys: 4, noNullPrototype: true })
// A `real` column: decimals of moderate size, so Postgres never refuses one (float4 underflow) and the run is the point.
const real = fc.integer({ min: -1_000_000, max: 1_000_000 }).map((n) => n / 1000)

const topArb = fc
  .record({ drug: text(), protein: text(), score: finite, legacy: fc.boolean() })
  .map(({ drug, protein, score, legacy }) => (legacy ? { drug, protein, confidence: score } : { drug, protein, poseScore: score }))

const oldRunArb = fc.record({
  id: fc.uuid(),
  disease: text(40),
  title: opt(text(40)),
  favorite: fc.boolean(),
  status: fc.constantFrom("running", "done", "failed"),
  stage: opt(fc.constantFrom(...RUN_STEPS, "dock")),
  summary: fc.record(
    { proteins: fc.nat({ max: 50 }), drugs: fc.nat({ max: 500 }), docked: fc.nat({ max: 500 }), top: fc.array(topArb, { maxLength: 3 }) },
    { requiredKeys: [] }
  ),
  promptVersions: dict(text(12)),
  model: opt(text(20)),
  calls: fc.nat({ max: 1000 }),
  tokens: fc.nat({ max: 2_000_000 }),
  createdAt: when,
  updatedAt: when,
  steps: fc.uniqueArray(
    fc.record({
      id: fc.uuid(),
      step: fc.constantFrom(...RUN_STEPS),
      round: fc.integer({ min: 1, max: 3 }),
      status: fc.constantFrom("done", "failed"),
      output: opt(json),
      warnings: opt(fc.array(text(30), { maxLength: 3 })),
      error: opt(text(30)),
      startedAt: when,
      finishedAt: opt(when),
    }),
    { maxLength: 3, selector: (s) => `${s.step}/${s.round}` }
  ),
  docking: fc.uniqueArray(
    fc.record({
      round: fc.integer({ min: 1, max: 3 }),
      protein: text(8),
      drug: text(12),
      pdbId: opt(text(4)),
      stage: opt(fc.constant("approved")),
      category: opt(text(10)),
      poseScore: opt(real),
      cnnAffinity: opt(real),
      vinaAffinity: opt(real),
      confidence: real,
      affinity: opt(real),
      mechanism: opt(text(20)),
      fdaStatus: opt(text(10)),
      source: opt(text(10)),
      poses: opt(json),
      settings: opt(json),
    }),
    { maxLength: 3, selector: (d) => `${d.round}/${d.protein}/${d.drug}` }
  ),
  chat: fc.array(fc.record({ id: fc.uuid(), role: fc.constantFrom("system", "user", "assistant"), content: text(60), createdAt: when }), { maxLength: 3 }),
})
type OldRun = typeof oldRunArb extends fc.Arbitrary<infer T> ? T : never

const asJson = (v: unknown) => (v === null ? null : JSON.stringify(v))

/** The run as SQL rows, the way a build before 0007 could have left them (explicit ids and timestamps). */
async function insertOldRun(pg: PGlite, r: OldRun) {
  await pg.query(
    `INSERT INTO runs (id, owner_id, disease, title, favorite, status, stage, summary, prompt_versions, model, calls, tokens, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14)`,
    [r.id, OWNER, r.disease, r.title, r.favorite, r.status, r.stage, JSON.stringify(r.summary), JSON.stringify(r.promptVersions), r.model, r.calls, r.tokens, r.createdAt, r.updatedAt]
  )
  for (const s of r.steps) {
    await pg.query(
      `INSERT INTO run_steps (id, run_id, step, round, status, output, warnings, error, started_at, finished_at) VALUES ($10, $1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9)`,
      [r.id, s.step, s.round, s.status, asJson(s.output), asJson(s.warnings), s.error, s.startedAt, s.finishedAt, s.id]
    )
  }
  for (const d of r.docking) {
    await pg.query(
      `INSERT INTO docking_results (run_id, round, protein, drug, pdb_id, stage, category, pose_score, cnn_affinity, vina_affinity, confidence, affinity,
         mechanism, fda_status, source, poses, dock_settings) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17::jsonb)`,
      [r.id, d.round, d.protein, d.drug, d.pdbId, d.stage, d.category, d.poseScore, d.cnnAffinity, d.vinaAffinity, d.confidence, d.affinity, d.mechanism, d.fdaStatus, d.source, asJson(d.poses), asJson(d.settings)]
    )
  }
  for (const c of r.chat) await pg.query(`INSERT INTO chat_messages (id, run_id, role, content, created_at) VALUES ($5, $1, $2, $3, $4)`, [r.id, c.role, c.content, c.createdAt, c.id])
}

const mondo = fc.integer({ min: 0, max: 9_999_999 }).map((n) => `MONDO:${String(n).padStart(7, "0")}`)
const ecId = fc.integer({ min: 0, max: 99_999 }).map((n) => `EC:${String(n).padStart(5, "0")}`)
const rank = fc.integer({ min: 1, max: 1_000_000 })
const count = fc.nat({ max: 1_000_000 })
const percentile = fc.double({ min: 0, max: 100, noNaN: true })
const pin = fc.oneof(
  fc.record({ state: fc.constant("pinned" as const), value: text(40, 1) }),
  fc.record({ state: fc.constantFrom("not_reported" as const, "not_applicable" as const), reason: text(40, 1) })
)
const recordedAt = fc
  .record({ at: fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2099-12-31T00:00:00Z"), noInvalidDate: true }), quarters: fc.integer({ min: -48, max: 56 }) })
  .map(({ at, quarters }) => {
    const minutes = Math.abs(quarters) * 15
    const offset = `${quarters < 0 ? "-" : "+"}${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
    return new Date(at.getTime() + quarters * 15 * 60_000).toISOString().slice(0, 19) + offset
  })

const diseaseArb = fc.record({ mondo_id: mondo, name: text(), match_type: text(), matched_text: text(), in_matrix_filter: fc.boolean(), prevalence_world: opt(text()) })

const rowArb = (variant: string) =>
  fc
    .record({
      drug_ec_id: ecId,
      drug_name: opt(text()),
      drug_curie: opt(text()),
      drugbank_id: opt(text()),
      matrix: opt(
        fc.record({
          score_variant: fc.constant(variant),
          score: finite,
          rank_in_disease: rank,
          percentile,
          rank_among_candidates: opt(rank),
          known_flags: dict(fc.boolean()),
          trial_flags: dict(fc.boolean()),
        })
      ),
      matrix_status: fc.constantFrom("scored", "trained_label", "no_score"),
      matrix_label: opt(fc.constantFrom("known_positive", "known_negative")),
      txgnn: opt(
        fc.record({
          txgnn_name: text(),
          drugbank_id: text(),
          indication: finite,
          contraindication: opt(finite),
          rank_native: rank,
          rank_eligible: rank,
          percentile,
          rank_among_candidates: opt(rank),
          known_indication: fc.boolean(),
        })
      ),
      txgnn_status: fc.constantFrom("scored", "null_score", "no_score", "not_available"),
      txgnn_reason: opt(text()),
      eligible: fc.boolean(),
      eligibility_reason: opt(text()),
      already_known: fc.boolean(),
      known_basis: fc.array(text(), { maxLength: 3 }),
      excluded_reason: opt(text()),
    })
    .map((r) => ({ ...r, n_models: (r.matrix ? 1 : 0) + (r.txgnn ? 1 : 0) }))

/** A TxGNN node for the resolved disease: 1 to 25 members including it, merged iff more than one. */
const nodeArb = (mondoId: string) =>
  fc
    .record({ node_id: text(), node_name: text(), others: fc.uniqueArray(mondo.filter((m) => m !== mondoId), { maxLength: 24 }), at: fc.nat(), note: opt(text()) })
    .map(({ others, at, ...rest }) => {
      const members = [...others]
      members.splice(at % (others.length + 1), 0, mondoId)
      const merged = members.length > 1
      return { node_id: rest.node_id, node_name: rest.node_name, merged, member_mondo_ids: members, subtype_resolvable: !merged, note: rest.note }
    })

const txgnnArb = (mondoId: string, matrixOnly: boolean) =>
  fc.record({
    status: matrixOnly ? fc.constant("not_run") : fc.constantFrom("ok", "not_in_txgnn_graph", "not_in_frozen_table", "not_run"),
    source: opt(fc.record({ table_id: text(), checkpoint_id: text(), checkpoint_status: text(), clean_temporal_comparison: text() })),
    node: opt(nodeArb(mondoId)),
    evidence: opt(
      fc.record({ known_indications: count, known_in_training_graph: count, borrow_weight: finite, low_confidence: fc.boolean(), low_confidence_reasons: fc.array(text(), { maxLength: 3 }) })
    ),
    n_native_scored: count,
    n_not_on_curated_list: count,
  })

const countsArb = fc.record({ total: count, both: count, matrix_only: count, txgnn_only: count })

/** A valid recorded case: every contract invariant holds, and the picked list is not empty. */
const recordedArb: fc.Arbitrary<Input> = fc
  .record({ variant: fc.constantFrom("transformed", "raw"), matrixOnly: fc.boolean(), disease: diseaseArb, pickList: fc.constantFrom(...LISTS) })
  .chain(({ variant, matrixOnly, disease, pickList }) => {
    const list = (name: string) => fc.uniqueArray(rowArb(variant), { minLength: name === pickList ? 1 : 0, maxLength: 3, selector: (r) => r.drug_ec_id })
    return fc.record({
      result: fc.record({
        query: text(40, 1),
        status: fc.constant("ok"),
        disease: fc.constant(disease),
        choices: fc.array(diseaseArb, { maxLength: 3 }),
        matrix: fc.record({
          status: fc.constantFrom("ok", "not_covered", "not_checked"),
          score_variant: fc.constant(variant),
          snapshot_id: text(),
          reference_revisions: dict(text()),
          n_scored_drugs: count,
          n_unscored_known_positive: count,
          n_unscored_known_negative: count,
        }),
        txgnn: matrixOnly ? txgnnArb(disease.mondo_id, true) : opt(txgnnArb(disease.mondo_id, false)),
        primekg_group: opt(fc.record({ node_id: text(), node_name: text(), member_mondo_ids: fc.array(mondo, { maxLength: 5 }) })),
        coverage: opt(
          fc.record({ candidates: countsArb, known_controls: countsArb, n_excluded: count, n_txgnn_withheld: count, txgnn_only_matrix_labels: dict(count) })
        ),
        candidates: list("candidates"),
        known_controls: list("known_controls"),
        excluded: list("excluded"),
        txgnn_withheld: fc.array(fc.record({ drug_id: text(), drug_name: text(), rank_native: opt(rank), reason: text(), indication: opt(finite) }), { maxLength: 3 }),
        unscored_known: fc.array(
          fc.record({ drug_curie: text(), drug_ec_id: opt(ecId), drug_name: opt(text()), label: fc.constantFrom("known_positive", "known_negative") }),
          { maxLength: 3 }
        ),
      }),
      // Rows past the returned candidates: top_k is never fewer than the candidates (0 when there are none).
      topKSpare: fc.nat({ max: 1000 }),
      jobId: fc.stringMatching(/^[0-9a-f]{32}$/),
      recordedAt,
      code: fc.record({ web: pin, stage1: pin }),
      policy: pin,
      budget: pin,
      parentRunId: opt(fc.uuid()),
      pickAt: fc.nat(),
    }).map(({ result, topKSpare, pickAt, ...rest }) => {
      const rows = result[pickList]
      return {
        ...rest,
        request: { query: result.query, variant, top_k: result.candidates.length + topKSpare, matrix_only: matrixOnly },
        result,
        pick: { list: pickList, drugEcId: rows[pickAt % rows.length].drug_ec_id },
      } as Input
    })
  })

const picked = (i: Input): Obj => i.result[i.pick.list].find((r: Obj) => r.drug_ec_id === i.pick.drugEcId)

// ---------- properties ----------

let A: Store
let B: Store
before(async () => {
  A = await migratedStore("0007_")
  B = await migratedStore()
})
after(async () => {
  await A.pg.close()
  await B.pg.close()
})

const p1 = (reader: Reader) =>
  fc.asyncProperty(oldRunArb, async (run) => {
    await clean(A)
    await clean(B)
    await insertOldRun(A.pg, run)
    await insertOldRun(B.pg, run)
    const without = await getRunDetail(A.db, OWNER, run.id)
    assert.ok(without, "the run opens before 0007")
    assert.deepEqual(await getRunDetail(B.db, OWNER, run.id), without)
    assert.deepEqual(await reader(B.db, OWNER, run.id), [])
  })

const p2 = (writer: Writer) =>
  fc.asyncProperty(recordedArb, async (input) => {
    await clean(B)
    const runId = await createRun(B.db, OWNER, "property", undefined, { approve: true })
    const ids = await writer(B.db, OWNER, runId, structuredClone(input))
    assert.ok(ids)
    const c = (await getRunCandidates(B.db, OWNER, runId))?.find((x) => x.candidateId === ids.candidateId)
    assert.ok(c, "the saved candidate reopens")
    const m = c.manifest as Obj
    const { candidates: _c, known_controls: _k, excluded: _e, ...envelope } = input.result
    assert.equal(canonical(c.row), canonical(picked(input)))
    assert.equal(canonical(m.envelope), canonical(envelope))
    assert.equal(canonical(m.request), canonical(input.request))
    assert.equal(canonical([m.code, m.policy, m.budget, m.parent_run_id]), canonical([input.code, input.policy, input.budget, input.parentRunId]))
  })

describe("P1 compatibility: a run saved before 0007", () => {
  it("reads the same with and without 0007, and has no candidate records (100 runs)", async () => {
    await fc.assert(p1(getRunCandidates), { numRuns: 100 })
  })

  it("fails for a reader that requires a manifest", async () => {
    const requiresManifest: Reader = async (db, o, r) => {
      const c = await getRunCandidates(db, o, r)
      if (c !== null && c.length === 0) throw new Error("no manifest")
      return c
    }
    const out = await fc.check(p1(requiresManifest), { numRuns: 100, endOnFailure: true })
    assert.ok(out.failed, "the property catches it")
    assert.match(String(out.errorInstance), /no manifest/)
  })
})

describe("P2 fidelity: a valid recorded result", () => {
  it("reopens canonically identical: row, envelope, request and pins (50 runs)", async () => {
    await fc.assert(p2(saveRecordedCandidate), { numRuns: 50 })
  })

  it("fails for a writer that turns a null score into 0", async () => {
    // The picked row's null score (TxGNN's contraindication) saved as 0. A null rank set to 0 would be
    // refused as invalid, so it would not test fidelity.
    const zeroesNulls: Writer = (db, o, r, input) => {
      const txgnn = picked(input).txgnn
      if (txgnn && txgnn.contraindication === null) txgnn.contraindication = 0
      return saveRecordedCandidate(db, o, r, input)
    }
    // 100 runs: a picked row with TxGNN and no contraindication comes up in about one run in seven.
    const out = await fc.check(p2(zeroesNulls), { numRuns: 100, endOnFailure: true })
    assert.ok(out.failed, "the property catches it")
    assert.ok(out.errorInstance instanceof AssertionError, `a reopened difference, not a refusal: ${String(out.errorInstance)}`)
  })
})
