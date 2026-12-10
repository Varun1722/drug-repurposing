// 007a: one candidate the stage 1 adapter returned, saved with its run manifest and disease mapping, and
// reopened offline exactly as recorded. Written from the slice contract (docs/rolling-wave/heisenberg/
// slices/007-evidence-records.md, 007a) by an independent author: the canonical JSON and hashes below are
// computed here, not taken from the code under test.
//
// The recorded case is tests/fixtures/candidate-ra.recorded.json. A real Postgres (PGlite) with the real
// migrations, and drizzle's production driver (neon-http) over it. The network is unreachable for the
// whole file: reopening must not consult the candidate service.

import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import { AssertionError } from "../lib/assert"
import { CANDIDATE_RECORD_BYTES_MAX, CandidateRecordError, getRunCandidates, saveRecordedCandidate } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { createRun, deleteRun, deleteRunsOf, getRunDetail } from "../lib/runs"
import { addRunColumnsOf0012, dropRunColumnsOf0012 } from "./_legacy-runs"
import { newNeonHttpTestDb } from "./_neon-http"

type Obj = Record<string, any>
type Input = Omit<Parameters<typeof saveRecordedCandidate>[3], "result"> & { result: Obj }
type Ids = { manifestId: string; candidateId: string }
type Store = { db: Db; pg: PGlite }

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/candidate-ra.recorded.json", import.meta.url), "utf8")) as Obj
const OWNER = "user_test"
const OTHER = "user_other"
const WEB_PIN = { state: "pinned" as const, value: "0123456789abcdef0123456789abcdef01234567" }
const PICKS = [
  { list: "candidates", drugEcId: "EC:01600" },
  { list: "known_controls", drugEcId: "EC:00147" },
  { list: "excluded", drugEcId: "EC:00369" },
] as const

/** The contract's canonical JSON: keys in JavaScript's default string order, arrays in order, no whitespace. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")

/** The recorded case as the save arguments, a fresh copy each time (tests edit it). */
function fixtureInput(pick: (typeof PICKS)[number] = PICKS[0]): Input {
  const f = structuredClone(FIXTURE)
  return {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: f.result,
    pick: { ...pick },
    code: { web: WEB_PIN, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  }
}

const pickedRow = (i: Input): Obj => i.result[i.pick.list].find((r: Obj) => r.drug_ec_id === i.pick.drugEcId)

/** Manifest v1 as the contract defines it, built from the input alone. */
function expectedManifest(i: Input): Obj {
  const { candidates: _c, known_controls: _k, excluded: _e, ...envelope } = i.result
  const result = canonical(i.result)
  return {
    schema_version: 1,
    request: i.request,
    job_id: i.jobId,
    recorded_at: i.recordedAt,
    result_sha256: sha256(result),
    result_bytes: Buffer.byteLength(result, "utf8"),
    envelope,
    code: i.code,
    policy: i.policy,
    budget: i.budget,
    parent_run_id: i.parentRunId,
  }
}

async function openStore(dataDir?: string): Promise<Store> {
  const pg = new PGlite(dataDir)
  const db = drizzle(pg, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  return { db: db as unknown as Db, pg }
}

async function rowCounts(pg: PGlite): Promise<[number, number]> {
  const n = async (table: string) => (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n
  return [await n("run_manifests"), await n("candidate_hypotheses")]
}

/** The reopened candidate equals the input, and the stored hashes are this file's own hashes of the stored JSON. */
async function assertReopened(found: Awaited<ReturnType<typeof getRunCandidates>>, ids: Ids, runId: string, i: Input, pg: PGlite) {
  assert.ok(found, "the caller's run reopens")
  const c = found.find((x) => x.candidateId === ids.candidateId)
  assert.ok(c, "the saved candidate is there")
  assert.deepEqual([c.candidateId, c.manifestId, c.runId, c.list], [ids.candidateId, ids.manifestId, runId, i.pick.list])
  assert.equal(canonical(c.row), canonical(pickedRow(i)))
  assert.equal(canonical(c.manifest), canonical(expectedManifest(i)))

  const m = (await pg.query<Obj>(`SELECT run_id, manifest, manifest_sha256 FROM run_manifests WHERE id = $1`, [ids.manifestId])).rows[0]
  assert.equal(m.run_id, runId)
  assert.equal(m.manifest_sha256, sha256(canonical(m.manifest)))
  assert.equal(m.manifest_sha256, sha256(canonical(expectedManifest(i))))
  const r = (await pg.query<Obj>(`SELECT run_id, manifest_id, list, drug_ec_id, row, row_sha256 FROM candidate_hypotheses WHERE id = $1`, [ids.candidateId])).rows[0]
  assert.deepEqual([r.run_id, r.manifest_id, r.list, r.drug_ec_id], [runId, ids.manifestId, i.pick.list, i.pick.drugEcId])
  assert.equal(r.row_sha256, sha256(canonical(r.row)))
  assert.equal(r.row_sha256, sha256(canonical(pickedRow(i))))
}

const isKind = (kind: string) => (e: unknown) => e instanceof CandidateRecordError && e.kind === kind

async function saveFixture(s: Store, runId: string, pick: (typeof PICKS)[number] = PICKS[0]): Promise<Ids> {
  const ids = await saveRecordedCandidate(s.db, OWNER, runId, fixtureInput(pick))
  assert.ok(ids)
  return ids
}

const ABORT_CANDIDATE_INSERT = `
  CREATE FUNCTION abort_candidate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'aborted by test'; END $$;
  CREATE TRIGGER abort_candidate BEFORE INSERT ON candidate_hypotheses FOR EACH ROW EXECUTE FUNCTION abort_candidate();`
const DROP_ABORT = `DROP TRIGGER abort_candidate ON candidate_hypotheses; DROP FUNCTION abort_candidate();`

/** A statement aborted after the manifest insert writes nothing (test 4, both drivers). */
async function assertRollback(s: Store, runId: string) {
  await s.pg.exec(ABORT_CANDIDATE_INSERT)
  try {
    // drizzle wraps the database error ("Failed query"); the trigger's message is its cause.
    await assert.rejects(saveRecordedCandidate(s.db, OWNER, runId, fixtureInput()), (e) => e instanceof Error && /aborted by test/.test(String(e.cause)))
    assert.deepEqual(await rowCounts(s.pg), [0, 0], "no manifest without its candidate")
  } finally {
    await s.pg.exec(DROP_ABORT)
  }
}

/** Saving twice gives the same ids and no copies; the three rows share one manifest and read back in order (test 7). */
async function assertRepeatAndOrder(s: Store, runId: string) {
  const first = await saveFixture(s, runId)
  assert.deepEqual(await saveFixture(s, runId), first)
  assert.deepEqual(await rowCounts(s.pg), [1, 1])

  for (const pick of PICKS) await saveFixture(s, runId, pick)
  assert.deepEqual(await rowCounts(s.pg), [1, 3])
  const found = await getRunCandidates(s.db, OWNER, runId)
  assert.ok(found)
  assert.deepEqual(
    found.map((c) => [c.list, c.row.drug_ec_id]),
    [
      ["candidates", "EC:01600"],
      ["excluded", "EC:00369"],
      ["known_controls", "EC:00147"],
    ]
  )
  assert.equal(new Set(found.map((c) => c.manifestId)).size, 1)
  assert.equal(found[0].candidateId, first.candidateId)
}

let realFetch: typeof fetch
const savedStage1Url = process.env.STAGE1_API_URL
before(() => {
  realFetch = globalThis.fetch
  globalThis.fetch = (() => {
    throw new Error("the network is unreachable in this test")
  }) as typeof fetch
  delete process.env.STAGE1_API_URL
})
after(() => {
  globalThis.fetch = realFetch
  if (savedStage1Url !== undefined) process.env.STAGE1_API_URL = savedStage1Url
})

describe("the recorded case, saved and reopened through a new database connection", () => {
  let dataDir: string
  before(() => void (dataDir = mkdtempSync(join(tmpdir(), "candidate-records-"))))
  after(() => rmSync(dataDir, { recursive: true, force: true }))

  it("reopens every row, its manifest and its mapping exactly as recorded, with the service unreachable", async () => {
    const first = await openStore(dataDir)
    const runId = await createRun(first.db, OWNER, "rheumatoid arthritis")
    const saved: Ids[] = []
    for (const pick of PICKS) saved.push(await saveFixture(first, runId, pick))
    await first.pg.close()

    const pg = new PGlite(dataDir)
    try {
      const found = await getRunCandidates(drizzle(pg, { schema }) as unknown as Db, OWNER, runId)
      assert.equal(found?.length, 3)
      for (const [n, pick] of PICKS.entries()) await assertReopened(found, saved[n], runId, fixtureInput(pick), pg)

      const row = (ec: string) => found!.find((c) => c.row.drug_ec_id === ec)!.row
      assert.ok("matrix" in row("EC:00147") && row("EC:00147").matrix === null, "no MATRIX score (MATRIX trained on the pair) stays null")
      assert.ok("txgnn" in row("EC:00369") && row("EC:00369").txgnn === null)
      assert.ok("drugbank_id" in row("EC:00369") && row("EC:00369").drugbank_id === null)
      assert.equal((found![0].manifest as Obj).envelope.primekg_group, null)
    } finally {
      await pg.close()
    }
  })
})

describe("saving and reading a recorded candidate", () => {
  let s: Store
  let runId: string
  before(async () => void (s = await openStore()))
  after(() => s.pg.close())
  beforeEach(async () => {
    await s.pg.exec(`TRUNCATE runs CASCADE`)
    runId = await createRun(s.db, OWNER, "rheumatoid arthritis")
  })

  describe("ownership", () => {
    it("refuses to save into another user's run and writes nothing", async () => {
      const theirs = await createRun(s.db, OTHER, "lupus")
      assert.equal(await saveRecordedCandidate(s.db, OWNER, theirs, fixtureInput()), null)
      assert.deepEqual(await rowCounts(s.pg), [0, 0])
    })

    it("does not show another user the candidate", async () => {
      await saveFixture(s, runId)
      assert.equal(await getRunCandidates(s.db, OTHER, runId), null)
    })

    for (const [what, id] of [
      ["a missing run", randomUUID()],
      ["a run id that is not a UUID", "not-a-uuid"],
    ] as const) {
      it(`gives null for ${what}, on save and on read, and writes nothing`, async () => {
        assert.equal(await saveRecordedCandidate(s.db, OWNER, id, fixtureInput()), null)
        assert.equal(await getRunCandidates(s.db, OWNER, id), null)
        assert.deepEqual(await rowCounts(s.pg), [0, 0])
      })
    }

    it("reads a run named in upper case the same as in lower case", async () => {
      const empty = await createRun(s.db, OWNER, "lupus")
      assert.deepEqual(await getRunCandidates(s.db, OWNER, empty.toUpperCase()), [], "an owned run with no records")
      for (const pick of PICKS) await saveFixture(s, runId, pick)
      const lower = await getRunCandidates(s.db, OWNER, runId)
      assert.equal(lower?.length, 3)
      assert.deepEqual(await getRunCandidates(s.db, OWNER, runId.toUpperCase()), lower)
    })
  })

  describe("the database itself", () => {
    const insertCandidate = (manifestId: string | null, drug: string) =>
      s.pg.query(
        `INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256) VALUES ($1, $2, 'candidates', $3, '{}'::jsonb, 'x')`,
        [runId, manifestId, drug]
      )
    const code = (expected: string) => (e: unknown) => e instanceof Error && "code" in e && e.code === expected

    it("rejects a candidate whose manifest is missing, null or another run's", async () => {
      const own = await saveFixture(s, runId)
      await insertCandidate(own.manifestId, "EC:99999") // the same insert with its own manifest is accepted

      await assert.rejects(insertCandidate(randomUUID(), "EC:99998"), code("23503"), "no such manifest")
      await assert.rejects(insertCandidate(null, "EC:99998"), code("23502"), "null manifest")
      const otherRun = await createRun(s.db, OWNER, "lupus")
      const theirs = await saveFixture(s, otherRun)
      await assert.rejects(insertCandidate(theirs.manifestId, "EC:99998"), code("23503"), "another run's manifest")
    })

    it("writes nothing when the statement is aborted after the manifest insert", () => assertRollback(s, runId))

    it("goes with its run: deleteRun removes exactly that run's records, deleteRunsOf the rest of the owner's", async () => {
      const second = await createRun(s.db, OWNER, "lupus")
      const theirs = await createRun(s.db, OTHER, "gout")
      for (const pick of PICKS) await saveFixture(s, runId, pick)
      await saveFixture(s, second)
      assert.ok(await saveRecordedCandidate(s.db, OTHER, theirs, fixtureInput()))
      const perRun = async () => {
        const n = async (table: string) =>
          (await s.pg.query<{ run_id: string; n: number }>(`SELECT run_id, count(*)::int AS n FROM ${table} GROUP BY run_id`)).rows.reduce<Obj>((m, r) => ({ ...m, [r.run_id]: r.n }), {})
        return { manifests: await n("run_manifests"), candidates: await n("candidate_hypotheses") }
      }
      assert.deepEqual(await perRun(), { manifests: { [runId]: 1, [second]: 1, [theirs]: 1 }, candidates: { [runId]: 3, [second]: 1, [theirs]: 1 } })

      assert.equal(await deleteRun(s.db, OWNER, runId), true)
      assert.deepEqual(await perRun(), { manifests: { [second]: 1, [theirs]: 1 }, candidates: { [second]: 1, [theirs]: 1 } })
      assert.equal(await deleteRunsOf(s.db, OWNER), 1)
      assert.deepEqual(await perRun(), { manifests: { [theirs]: 1 }, candidates: { [theirs]: 1 } })
      assert.equal((await getRunCandidates(s.db, OTHER, theirs))?.length, 1)
    })
  })

  describe("a flag named __proto__ (an own key, as JSON.parse makes it)", () => {
    it("is either kept as recorded or refused with nothing written, never dropped", async () => {
      const i = fixtureInput()
      i.result.candidates[0].matrix.known_flags = JSON.parse(`{"__proto__":true,"off_label":false}`)
      const sent = canonical(pickedRow(i))
      assert.match(sent, /"__proto__":true/)
      try {
        const ids = await saveRecordedCandidate(s.db, OWNER, runId, i)
        assert.ok(ids)
        const c = (await getRunCandidates(s.db, OWNER, runId))?.find((x) => x.candidateId === ids.candidateId)
        assert.equal(canonical(c?.row), sent)
      } catch (e) {
        if (!isKind("invalid")(e)) throw e
        assert.deepEqual(await rowCounts(s.pg), [0, 0])
      }
    })
  })

  describe("the size cap", () => {
    it("refuses an envelope well over 256 KiB, writes nothing and never truncates", async () => {
      assert.equal(CANDIDATE_RECORD_BYTES_MAX, 256 * 1024)
      const i = fixtureInput()
      i.result.txgnn_withheld[0].reason = "x".repeat(2 * CANDIDATE_RECORD_BYTES_MAX)
      await assert.rejects(saveRecordedCandidate(s.db, OWNER, runId, i), isKind("over_cap"))
      assert.deepEqual(await rowCounts(s.pg), [0, 0])
    })

    it("counts UTF-8 bytes, not characters", async () => {
      const i = fixtureInput()
      i.result.txgnn_withheld[0].reason = "€".repeat(100_000) // 1 UTF-16 unit, 3 UTF-8 bytes each
      const record = canonical(expectedManifest(i)) + canonical(pickedRow(i))
      assert.ok(record.length < CANDIDATE_RECORD_BYTES_MAX, "under the cap in characters")
      assert.ok(Buffer.byteLength(record, "utf8") > CANDIDATE_RECORD_BYTES_MAX, "over it in bytes")
      await assert.rejects(saveRecordedCandidate(s.db, OWNER, runId, i), isKind("over_cap"))
      assert.deepEqual(await rowCounts(s.pg), [0, 0])
    })
  })

  describe("input that is refused before any SQL", () => {
    const row = (i: Input) => i.result.candidates[0]
    const node = (i: Input) => i.result.txgnn.node
    const cases: [string, (i: Input) => void, string?][] = [
      ["a result that asks the user to choose", (i) => void (i.result.status = "choose")],
      ["a result with no disease", (i) => void (i.result.disease = null)],
      [String.raw`a disease id that is not MONDO:\d{7}`, (i) => void (i.result.disease.mondo_id = node(i).member_mondo_ids[0] = "MONDO:008383")],
      ["a merged node with one member", (i) => Object.assign(node(i), { merged: true, subtype_resolvable: false })],
      ["a node whose members do not include the resolved disease", (i) => void (node(i).member_mondo_ids = ["MONDO:0000001"])],
      ["subtype_resolvable equal to merged", (i) => void (node(i).subtype_resolvable = false)],
      ["a request query that disagrees with the result", (i) => void (i.request.query = "lupus")],
      ["a request variant that disagrees with the result", (i) => void (i.request.variant = "raw")],
      ["matrix_only with TxGNN run", (i) => void (i.request.matrix_only = true)],
      ["NaN in a score", (i) => void (row(i).matrix.score = NaN)],
      ["Infinity in the envelope", (i) => void (i.result.txgnn.evidence.borrow_weight = Infinity)],
      ["-Infinity in a score", (i) => void (row(i).txgnn.indication = -Infinity)],
      ["a rank of 0", (i) => void (row(i).matrix.rank_in_disease = 0)],
      ["a percentile over 100", (i) => void (row(i).txgnn.percentile = 100.5)],
      ["a negative count", (i) => void (i.result.matrix.n_scored_drugs = -1)],
      [String.raw`a drug id that is not EC:\d+`, (i) => void (i.result.known_controls[0].drug_ec_id = "EC-00147")],
      ["a missing nullable key in the row", (i) => void delete row(i).matrix_label],
      ["a missing nullable key in the envelope", (i) => void delete i.result.primekg_group],
      ["an extra key in the row", (i) => void (row(i).novel_score = 1)],
      ["an extra key in the envelope", (i) => void (i.result.novel_block = {})],
      [String.raw`a string containing \u0000`, (i) => void (row(i).drug_name = "Teri\u0000flunomide")],
      [String.raw`a key containing \u0000`, (i) => void (row(i).matrix.known_flags["off\u0000label"] = false)],
      ["a lone surrogate", (i) => void (row(i).drug_name = "Teri\uD800flunomide")],
      ["a lone surrogate in a pin", (i) => void (i.policy = { state: "not_reported", reason: "unknown \uDC00" })],
      ["a pin with no value", (i) => void (i.code = { ...i.code, web: { state: "pinned" } as never })],
      ["a parent run id that is not a UUID", (i) => void (i.parentRunId = "run-1")],
      ["a recordedAt that is not a date", (i) => void (i.recordedAt = "yesterday")],
      ["a recordedAt without an offset", (i) => void (i.recordedAt = "2026-12-03T02:16:52")],
      ["an empty jobId", (i) => void (i.jobId = "")],
      ["a request top_k smaller than the candidates returned", (i) => void (i.request.top_k = 0)],
      ["a picked drug listed twice", (i) => void i.result.candidates.push(structuredClone(row(i)))],
      ["a picked drug that is not in its list", (i) => void (i.pick = { list: "known_controls", drugEcId: "EC:01600" }), "no_such_row"],
    ]
    for (const [what, edit, kind = "invalid"] of cases) {
      it(`${kind}: ${what}`, async () => {
        const i = fixtureInput()
        edit(i)
        await assert.rejects(saveRecordedCandidate(s.db, OWNER, runId, i), isKind(kind))
        assert.deepEqual(await rowCounts(s.pg), [0, 0])
      })
    }

    it("saves a top_k of 0 with no candidates, picking a known control", async () => {
      const i = fixtureInput(PICKS[1])
      i.request.top_k = 0
      i.result.candidates = []
      const ids = await saveRecordedCandidate(s.db, OWNER, runId, i)
      assert.ok(ids)
      await assertReopened(await getRunCandidates(s.db, OWNER, runId), ids, runId, i, s.pg)
    })
  })

  describe("repeats", () => {
    it("returns the same ids for a repeated save, and keeps one manifest for the three rows", () => assertRepeatAndOrder(s, runId))
  })

  describe("stored records changed by hand", () => {
    it("refuses a row that no longer matches its hash", async () => {
      await saveFixture(s, runId)
      await s.pg.exec(`UPDATE candidate_hypotheses SET row = jsonb_set(row, '{matrix,score}', '1.5'::jsonb)`)
      await assert.rejects(getRunCandidates(s.db, OWNER, runId), AssertionError)
    })

    it("refuses a manifest that no longer matches its hash", async () => {
      await saveFixture(s, runId)
      await s.pg.exec(`UPDATE run_manifests SET manifest = jsonb_set(manifest, '{job_id}', '"x"')`)
      await assert.rejects(getRunCandidates(s.db, OWNER, runId), AssertionError)
    })

    it("refuses a candidate whose manifest is gone (an assert: the database should have prevented it)", async () => {
      await saveFixture(s, runId)
      // Replica mode skips the foreign key and its cascade, so the candidate row stays, intact, without its manifest.
      await s.pg.exec(`SET session_replication_role = replica; DELETE FROM run_manifests; SET session_replication_role = origin`)
      assert.deepEqual(await rowCounts(s.pg), [0, 1])
      await assert.rejects(getRunCandidates(s.db, OWNER, runId), (e) => e instanceof AssertionError && !(e instanceof CandidateRecordError))
    })

    it("refuses an unknown schema_version without dropping anything", async () => {
      const { manifestId } = await saveFixture(s, runId)
      // A well-formed version 2 record (its hash recomputed), so only the version is unknown.
      const stored = (await s.pg.query<Obj>(`SELECT manifest FROM run_manifests WHERE id = $1`, [manifestId])).rows[0].manifest
      const v2 = { ...stored, schema_version: 2 }
      await s.pg.query(`UPDATE run_manifests SET manifest = $1::jsonb, manifest_sha256 = $2 WHERE id = $3`, [JSON.stringify(v2), sha256(canonical(v2)), manifestId])
      await assert.rejects(getRunCandidates(s.db, OWNER, runId), isKind("unsupported_version"))
      assert.deepEqual(await rowCounts(s.pg), [1, 1])
    })
  })
})

describe("a run saved before 0007", () => {
  it("opens with the same detail after the migration, and has no candidates", async () => {
    const pg = new PGlite()
    try {
      const files = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
      assert.ok(files.some((f) => f.startsWith("0007_")), "migration 0007 exists")
      const apply = async (file: string) => {
        for (const statement of readFileSync(join(MIGRATIONS, file), "utf8").split("--> statement-breakpoint")) await pg.exec(statement)
      }
      for (const file of files.filter((f) => f < "0007_")) await apply(file)

      const { rows } = await pg.query<{ id: string }>(
        `INSERT INTO runs (owner_id, disease, title, favorite, status, stage, summary, prompt_versions, model, calls, tokens)
         VALUES ($1, 'lupus', 'My lupus run', true, 'done', 'dock', '{"docked":1,"top":[{"drug":"Baricitinib","protein":"BTK","confidence":0.875}]}'::jsonb,
                 '{"review":"v3"}'::jsonb, 'glm-4.6', 7, 12345) RETURNING id`,
        [OWNER]
      )
      const id = rows[0].id
      await pg.query(
        `INSERT INTO run_steps (run_id, step, round, status, output, warnings, error, finished_at) VALUES
           ($1, 'review', 1, 'done', '{"targets":["BTK"],"score":-0.0}'::jsonb, '["slow"]'::jsonb, NULL, now()),
           ($1, 'structures', 1, 'failed', NULL, NULL, 'PDB unreachable', NULL)`,
        [id]
      )
      // As a build from before 0004 wrote it: only the legacy score columns.
      await pg.query(
        `INSERT INTO docking_results (run_id, round, protein, drug, stage, confidence, affinity, poses) VALUES
           ($1, 1, 'BTK', 'Baricitinib', 'approved', 0.875, -8.5, '[{"cnn_score":0.875}]'::jsonb)`,
        [id]
      )
      await pg.query(`INSERT INTO chat_messages (run_id, role, content) VALUES ($1, 'user', 'why BTK?'), ($1, 'assistant', 'because')`, [id])

      const db = drizzle(pg, { schema }) as unknown as Db
      // 008c: the reader selects every column of `runs`, so this old database carries 0012's (at their defaults), dropped again before 0012 adds them
      await addRunColumnsOf0012(pg)
      const detail = await getRunDetail(db, OWNER, id)
      assert.ok(detail)
      assert.equal(detail.dockingResults[0].poseScore, null)
      await dropRunColumnsOf0012(pg)
      for (const file of files.filter((f) => f >= "0007_")) await apply(file)

      assert.deepEqual(await getRunDetail(db, OWNER, id), detail)
      assert.deepEqual(await getRunCandidates(db, OWNER, id), [])
    } finally {
      await pg.close()
    }
  })
})

describe("through drizzle's production driver (neon-http)", () => {
  let s: Store & { counter: { calls: number } }
  let close: () => Promise<void>
  let runId: string
  before(async () => {
    const n = await newNeonHttpTestDb()
    s = { db: n.db, pg: n.pglite, counter: n.counter }
    close = n.close
  })
  after(() => close())
  beforeEach(async () => {
    await s.pg.exec(`TRUNCATE runs CASCADE`)
    runId = await createRun(s.db, OWNER, "rheumatoid arthritis")
  })
  afterEach(() => void (s.counter.calls = 0))

  it("saves in one request and reopens in one, exactly as recorded", async () => {
    for (const pick of PICKS) {
      s.counter.calls = 0
      const ids = await saveRecordedCandidate(s.db, OWNER, runId, fixtureInput(pick))
      assert.equal(s.counter.calls, 1, "one Neon HTTP request per save")
      assert.ok(ids)
      s.counter.calls = 0
      const found = await getRunCandidates(s.db, OWNER, runId)
      assert.equal(s.counter.calls, 1, "one Neon HTTP request per read")
      await assertReopened(found, ids, runId, fixtureInput(pick), s.pg)
    }
  })

  it("writes nothing when the statement is aborted after the manifest insert", () => assertRollback(s, runId))

  it("returns the same ids for a repeated save, and keeps one manifest for the three rows", () => assertRepeatAndOrder(s, runId))
})
