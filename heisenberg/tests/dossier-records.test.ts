// 010c2, storage (migration 0016_dossier_runs, lib/dossier-records.ts): one dossier run per run, reviews appended
// with a seq and replayed by hash, caps per candidate and per run, composite foreign keys, exactly one pointer per
// edge, immutability, and every read re-check (each tested by editing only the stored row, every other hash
// recomputed). Written from the slice contract and the 010c2 brief by an independent author who never read the
// implementation; the migration's table and column names come from the brief and the migration file.

import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, before, describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import { AssertionError } from "../lib/assert"
import * as schema from "../lib/db-schema"
import { DossierRunError, buildReview } from "../lib/dossier-run"
import { getDossierRun, refreshReview, saveDossierReview, startDossierRun } from "../lib/dossier-records"
import { exportDossier } from "../lib/dossier-export"
import { OTHER, blockNetwork, canonical, exportCount, exportOptions, isKind, neonStore, pgliteStore, sha256, withUserTriggersOff, type NetworkBlock, type Store } from "./_dossier"
import {
  ALZ_RAW,
  OPTIONS,
  OWNER,
  TERI,
  THAL,
  addEvidence,
  saveTrials,
  trialCapture,
  saveSpecTrace,
  seedEvidence,
  seedRun,
  storedInputs,
  type Obj,
  type Seeded,
  type Spec,
} from "./_dossier-010c"
import { editSearch } from "./_trials"

const isRunError = (kind: string) => (e: unknown) => {
  assert.ok(e instanceof DossierRunError, `DossierRunError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, `kind ${kind}, got ${e.kind}: ${e.message}`)
  return true
}
const asserts = (e: unknown) => {
  assert.ok(e instanceof AssertionError && !(e instanceof DossierRunError), `AssertionError, got ${String(e)}`)
  return true
}
/** A Postgres refusal naming `name`, through any driver wrapper. */
const violates = (name: string) => (e: unknown) => {
  const chain: Obj[] = []
  for (let cur: unknown = e; cur && typeof cur === "object" && chain.length < 6; cur = (cur as Obj).cause) chain.push(cur as Obj)
  const text = chain.map((c) => `${c.message ?? ""} ${c.constraint ?? ""} ${c.code ?? ""}`).join(" | ")
  assert.ok(text.includes(name), `refused by ${name}, got ${text}`)
  return true
}

let store: Store
let network: NetworkBlock
before(async () => {
  network = blockNetwork()
  store = await pgliteStore()
})
after(async () => {
  network.restore()
  await store.close()
})

const n = async (table: string, where = "true", params: unknown[] = []) =>
  Number((await store.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, params)).rows[0].n)
const rowCounts = async () => [await n("dossier_runs"), await n("dossier_reviews"), await n("dossier_edges")]

/** A run with Teriflunomide's evidence (`spec`), its dossier run started, and its first review saved. */
async function reviewed(spec: Spec = { support: { entails: ["28724365"] }, contrary: { entails: [] } }) {
  const seeded = await seedEvidence(store.db, spec)
  assert.ok(await startDossierRun(store.db, OWNER, seeded.runId, OPTIONS))
  const saved = await refreshReview(store.db, OWNER, seeded.runId, seeded.candidateId)
  assert.ok(saved)
  return { ...seeded, ...saved }
}
async function built(seeded: Seeded) {
  return buildReview({ ...(await storedInputs(store.db, seeded)), options: OPTIONS as never })
}

describe("migration 0016 on a fresh PGlite after 0000-0015", () => {
  it("adds the three tables to a database holding 0015's records and changes no existing row", async () => {
    const dir = mkdtempSync(join(tmpdir(), "c2-migrations-"))
    const pg = new PGlite()
    try {
      const all = fileURLToPath(new URL("../drizzle", import.meta.url))
      cpSync(all, dir, { recursive: true })
      const journal = JSON.parse(readFileSync(join(dir, "meta/_journal.json"), "utf8")) as Obj
      const i16 = (journal.entries as Obj[]).findIndex((e) => String(e.tag).startsWith("0016_"))
      assert.ok(i16 > 0, "0016 is in the journal")
      writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, i16) }))
      const db = drizzle(pg, { schema })
      await migrate(db, { migrationsFolder: dir })
      const tables = async () =>
        (await pg.query<{ t: string }>(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'dossier_%' ORDER BY 1`)).rows.map((r) => r.t)
      assert.deepEqual(await tables(), ["dossier_entries", "dossier_exports"])
      const seeded = await seedEvidence(db as never, {})
      const snapshot = async () => (await pg.query(`SELECT id, search_sha256 FROM trial_searches UNION ALL SELECT id, trace_sha256 FROM literature_traces ORDER BY 1`)).rows
      const before = await snapshot()
      await migrate(db, { migrationsFolder: all })
      assert.deepEqual(await tables(), ["dossier_edges", "dossier_entries", "dossier_exports", "dossier_reviews", "dossier_runs"])
      assert.deepEqual(await snapshot(), before)
      assert.ok(await startDossierRun(db as never, OWNER, seeded.runId, OPTIONS), "the new tables take a dossier run")
    } finally {
      await pg.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("the dossier run: one per run", () => {
  it("startDossierRun twice returns the same row; the stored record is the selection of the saved raw manifest", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI, THAL])
    const a = await startDossierRun(store.db, OWNER, runId, OPTIONS)
    const b = await startDossierRun(store.db, OWNER, runId, OPTIONS)
    assert.ok(a && b)
    assert.equal(a.dossierRunId, b.dossierRunId)
    assert.equal(await n("dossier_runs", "run_id = $1", [runId]), 1)
    const read = (await getDossierRun(store.db, OWNER, runId))!
    assert.equal(read.dossierRun!.id, a.dossierRunId)
    const sel = read.dossierRun!.record.selection
    assert.deepEqual(sel.selected.map((s: Obj) => s.candidate_id), [ids[TERI], ids[THAL]])
    assert.deepEqual([sel.variant, sel.n_eligible, sel.outcome], ["raw", 2, "selected"])
    assert.deepEqual(read.dossierRun!.record.disease.mondo_id, "MONDO:0008383")
    assert.equal(read.dossierRun!.record.disease.primekg_group_id, "8383", "Amendment 2: txgnn.node.node_id when primekg_group is null")
  })

  it("a merged PrimeKG node: the group id is the merged node, its members the subtype, subtype_resolvable false (Amendment 2)", async () => {
    const { runId } = await seedRun(store.db, ["EC:00531"], { fixture: ALZ_RAW })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const d = (await getDossierRun(store.db, OWNER, runId))!.dossierRun!.record.disease
    const group = ALZ_RAW.result.primekg_group
    assert.deepEqual(
      [d.mondo_id, d.primekg_group_id, d.subtype.members, d.subtype.subtype_resolvable],
      ["MONDO:0004975", group.node_id, group.member_mondo_ids, false]
    )
  })

  it("a second start with other options is refused conflict; the stored selection is unchanged", async () => {
    const { runId } = await seedRun(store.db, [TERI, THAL])
    const a = await startDossierRun(store.db, OWNER, runId, OPTIONS)
    assert.ok(a)
    await assert.rejects(startDossierRun(store.db, OWNER, runId, { ...OPTIONS, candidates_max: 1 }), isRunError("conflict"))
    const read = (await getDossierRun(store.db, OWNER, runId))!
    assert.equal(read.dossierRun!.id, a.dossierRunId)
    assert.equal(read.dossierRun!.record.selection.selected.length, 2)
  })

  it("options above a maximum are refused invalid, nothing written", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    await assert.rejects(startDossierRun(store.db, OWNER, runId, { ...OPTIONS, candidates_max: 11 } as never), isRunError("invalid"))
    assert.equal(await n("dossier_runs", "run_id = $1", [runId]), 0)
  })

  it("a docking_first run: step_not_in_plan, nothing written", async () => {
    const { runId } = await seedRun(store.db, [TERI], { plan: "docking_first" })
    await assert.rejects(startDossierRun(store.db, OWNER, runId, OPTIONS), isRunError("step_not_in_plan"))
    assert.equal(await n("dossier_runs", "run_id = $1", [runId]), 0)
  })

  it("a candidate past candidates_max is not selected: its review is refused dangling, nothing written", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI, THAL])
    await addEvidence(store.db, runId, ids[THAL], { ec: THAL })
    assert.ok(await startDossierRun(store.db, OWNER, runId, { ...OPTIONS, candidates_max: 1 }))
    const before = await rowCounts()
    await assert.rejects(refreshReview(store.db, OWNER, runId, ids[THAL]), isRunError("dangling"))
    assert.deepEqual(await rowCounts(), before)
  })

  it("no saved candidates manifest: refused, naming candidates_not_saved", async () => {
    const { runId } = await seedRun(store.db, [])
    await assert.rejects(startDossierRun(store.db, OWNER, runId, OPTIONS), (e: unknown) => isRunError("selector_input_mismatch")(e) && /candidates_not_saved/.test((e as Error).message))
    assert.equal(await n("dossier_runs", "run_id = $1", [runId]), 0)
  })

  it("another user's run, or a non-uuid id: null, nothing written", async () => {
    const { runId } = await seedRun(store.db, [TERI], { owner: OTHER })
    assert.equal(await startDossierRun(store.db, OWNER, runId, OPTIONS), null)
    assert.equal(await startDossierRun(store.db, OWNER, "not-a-uuid", OPTIONS), null)
    assert.equal(await getDossierRun(store.db, OWNER, runId), null)
    assert.equal(await n("dossier_runs", "run_id = $1", [runId]), 0)
  })
})

describe("reviews: seq, replay, ids on write", () => {
  it("the first review is seq 1 with its edges in order; an identical replay returns the same ids and writes nothing", async () => {
    const r = await reviewed()
    assert.equal(r.seq, 1)
    const before = await rowCounts()
    const again = await refreshReview(store.db, OWNER, r.runId, r.candidateId)
    assert.deepEqual(again, { reviewId: r.reviewId, seq: 1, edgeIds: r.edgeIds })
    assert.deepEqual(await rowCounts(), before)
    const read = (await getDossierRun(store.db, OWNER, r.runId))!
    const edges = read.edges.filter((e: Obj) => e.reviewId === r.reviewId).sort((a: Obj, b: Obj) => a.ordinal - b.ordinal)
    assert.deepEqual(edges.map((e: Obj) => e.edgeId), r.edgeIds)
    const expected = await built(r)
    assert.deepEqual(edges.map((e: Obj) => e.edge), expected.edges)
    assert.deepEqual(read.reviews[0].review, expected.review)
    assert.equal(read.reviews[0].reviewSha256, sha256(canonical(expected.review)))
  })

  it("new evidence appends seq 2 and keeps seq 1", async () => {
    const r = await reviewed()
    await saveSpecTrace(store.db, r.runId, r.candidateId, TERI, "support", { entails: ["28724365", "31885755"] })
    const second = await refreshReview(store.db, OWNER, r.runId, r.candidateId)
    assert.ok(second)
    assert.equal(second.seq, 2)
    const read = (await getDossierRun(store.db, OWNER, r.runId))!
    assert.deepEqual(read.reviews.map((x: Obj) => x.seq).sort(), [1, 2])
    assert.equal(read.reviews.find((x: Obj) => x.seq === 2)!.review.claims.support.independent_studies, 2)
  })

  it("a 5th review of a candidate is over_cap, nothing written", async () => {
    const r = await reviewed({ support: { entails: [] }, contrary: { entails: [] } })
    for (const entails of [["28724365"], ["31885755"], ["34721377"]]) {
      await saveSpecTrace(store.db, r.runId, r.candidateId, TERI, "support", { entails })
      assert.ok(await refreshReview(store.db, OWNER, r.runId, r.candidateId))
    }
    assert.equal(await n("dossier_reviews", "candidate_id = $1", [r.candidateId]), 4)
    await saveSpecTrace(store.db, r.runId, r.candidateId, TERI, "support", { entails: ["28724365", "31885755"] })
    const before = await rowCounts()
    await assert.rejects(refreshReview(store.db, OWNER, r.runId, r.candidateId), isRunError("over_cap"))
    assert.deepEqual(await rowCounts(), before)
  })

  it("an edge whose value differs from its record is refused at write, nothing written", async () => {
    const seeded = await seedEvidence(store.db, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, seeded.runId, OPTIONS))
    const { review, edges } = await built(seeded)
    const before = await rowCounts()
    for (const i of [0, edges.findIndex((e) => e.relation === "registered_in"), edges.findIndex((e) => e.relation === "reported_in")]) {
      const bad = structuredClone(edges) as Obj[]
      bad[i].value = typeof bad[i].value === "number" ? bad[i].value + 1 : `${bad[i].value}x`
      await assert.rejects(saveDossierReview(store.db, OWNER, seeded.runId, { candidateId: seeded.candidateId, review, edges: bad as never }), DossierRunError)
    }
    const passage = structuredClone(edges) as Obj[]
    const p = passage.find((e) => e.relation === "reported_in")!
    p.pointer.passage_index = 99
    await assert.rejects(saveDossierReview(store.db, OWNER, seeded.runId, { candidateId: seeded.candidateId, review, edges: passage as never }), DossierRunError)
    assert.deepEqual(await rowCounts(), before)
  })

  it("an edge whose kind is not its relation's (or a registration given a stance) is refused invalid, nothing written", async () => {
    const seeded = await seedEvidence(store.db, { support: { entails: [] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, seeded.runId, OPTIONS))
    const { review, edges } = await built(seeded)
    const before = await rowCounts()
    const edits: ((e: Obj) => void)[] = [(e) => void (e.kind = "observed"), (e) => void (e.stance = "supports")]
    for (const [i, edit] of [[0, edits[0]], [edges.findIndex((e) => e.relation === "registered_in"), edits[1]]] as const) {
      const bad = structuredClone(edges) as Obj[]
      edit(bad[i])
      await assert.rejects(saveDossierReview(store.db, OWNER, seeded.runId, { candidateId: seeded.candidateId, review, edges: bad as never }), isRunError("invalid"))
    }
    assert.deepEqual(await rowCounts(), before)
  })

  it("an edge pointing at another run's trace is refused (dangling), nothing written", async () => {
    const a = await seedEvidence(store.db, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
    const b = await seedEvidence(store.db, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, a.runId, OPTIONS))
    const { review, edges } = await built(a)
    const moved = structuredClone(edges) as Obj[]
    moved.find((e) => e.relation === "reported_in")!.pointer.record_id = b.traceIds.support
    const before = await rowCounts()
    await assert.rejects(saveDossierReview(store.db, OWNER, a.runId, { candidateId: a.candidateId, review, edges: moved as never }), isRunError("dangling"))
    assert.deepEqual(await rowCounts(), before)
  })

  for (const [what, relation, kind] of [
    ["a registered_in edge at another candidate's trial search", "registered_in", "search"],
    ["a reported_in edge at another candidate's trace (the same passage)", "reported_in", "trace"],
  ] as const) {
    it(`${what} is refused at write, nothing written`, async () => {
      const { runId, ids } = await seedRun(store.db, [TERI, THAL])
      const teri = await addEvidence(store.db, runId, ids[TERI], { ec: TERI, support: { entails: ["28724365"] }, contrary: { entails: [] } })
      const thal = await addEvidence(store.db, runId, ids[THAL], { ec: THAL, support: { entails: ["28724365"] }, contrary: { entails: [] } })
      assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
      const { review, edges } = await built(teri)
      const moved = structuredClone(edges) as Obj[]
      const e = moved.find((x) => x.relation === relation)!
      if (kind === "search") {
        const search = (await store.pg.query<Obj>(`SELECT search FROM trial_searches WHERE id = $1`, [thal.searchId])).rows[0].search
        e.pointer.record_id = thal.searchId
        e.value = (e.pointer.path as (string | number)[]).reduce((v: Obj, k) => v[k], search)
      } else e.pointer.record_id = thal.traceIds.support
      const before = await rowCounts()
      await assert.rejects(saveDossierReview(store.db, OWNER, runId, { candidateId: ids[TERI], review, edges: moved as never }), DossierRunError)
      assert.deepEqual(await rowCounts(), before)
    })
  }

  it("a review built under other options than the dossier run's is refused invalid, nothing written", async () => {
    const seeded = await seedEvidence(store.db, { support: { entails: [] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, seeded.runId, OPTIONS))
    const { review, edges } = buildReview({ ...(await storedInputs(store.db, seeded)), options: { ...OPTIONS, candidates_max: 9 } })
    const before = await rowCounts()
    await assert.rejects(
      saveDossierReview(store.db, OWNER, seeded.runId, { candidateId: seeded.candidateId, review, edges }),
      (e: unknown) => isRunError("invalid")(e) && /options_sha256/.test((e as Error).message)
    )
    assert.deepEqual(await rowCounts(), before)
  })

  it("a review of another candidate's records is refused, nothing written", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI, THAL])
    const teri = await addEvidence(store.db, runId, ids[TERI], { ec: TERI, support: { entails: [] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const { review, edges } = await built(teri)
    const before = await rowCounts()
    await assert.rejects(saveDossierReview(store.db, OWNER, runId, { candidateId: ids[THAL], review, edges }), DossierRunError)
    assert.deepEqual(await rowCounts(), before)
  })

  it("another user's run: null, nothing written", async () => {
    const seeded = await seedEvidence(store.db, {}, OTHER)
    assert.ok(await startDossierRun(store.db, OTHER, seeded.runId, OPTIONS))
    const { review, edges } = buildReview({ ...(await storedInputs(store.db, seeded, OTHER)), options: OPTIONS as never })
    const before = await rowCounts()
    assert.equal(await saveDossierReview(store.db, OWNER, seeded.runId, { candidateId: seeded.candidateId, review, edges }), null)
    assert.equal(await refreshReview(store.db, OWNER, seeded.runId, seeded.candidateId), null)
    assert.deepEqual(await rowCounts(), before)
  })
})

describe("the schema refuses what the code must never write", () => {
  const edgeRow = async (reviewId: string) => (await store.pg.query<Obj>(`SELECT * FROM dossier_edges WHERE review_id = $1 ORDER BY ordinal`, [reviewId])).rows

  it("a composite FK refuses a pointer into another run's record", async () => {
    const a = await reviewed()
    const b = await seedEvidence(store.db, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
    const [first] = await edgeRow(a.reviewId)
    await assert.rejects(
      store.pg.query(
        `INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256)
         VALUES ($1, $2, 999, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [a.runId, a.reviewId, first.relation, first.kind, first.from_node, first.to_node, b.candidateId, first.pointer, first.lineage, first.edge, first.edge_sha256]
      ),
      violates("23503")
    )
  })

  for (const [what, extra] of [
    ["no pointer column", { candidate_id: null }],
    ["two pointer columns", { trial_search_id: "search" }],
  ] as const) {
    it(`CHECK exactly one pointer: ${what} is refused`, async () => {
      const a = await reviewed()
      const [first] = await edgeRow(a.reviewId)
      const candidate = "candidate_id" in extra ? null : first.candidate_id
      const search = "trial_search_id" in extra ? a.searchId : null
      await assert.rejects(
        store.pg.query(
          `INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, trial_search_id, pointer, lineage, edge, edge_sha256)
           VALUES ($1, $2, 998, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [a.runId, a.reviewId, first.relation, first.kind, first.from_node, first.to_node, candidate, search, first.pointer, first.lineage, first.edge, first.edge_sha256]
        ),
        violates("23514")
      )
    })
  }

  it("a relation with another kind than its table row is refused by the CHECK", async () => {
    const a = await reviewed()
    const [first] = await edgeRow(a.reviewId)
    await assert.rejects(
      store.pg.query(
        `INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256)
         VALUES ($1, $2, 997, 'retrieved_for', 'observed', $3, $4, $5, $6, $7, $8, $9)`,
        [a.runId, a.reviewId, first.from_node, first.to_node, first.candidate_id, first.pointer, first.lineage, first.edge, first.edge_sha256]
      ),
      violates("23514")
    )
  })

  for (const table of ["dossier_runs", "dossier_reviews", "dossier_edges"]) {
    it(`${table}: UPDATE and direct DELETE refused; the run's delete cascades`, async () => {
      const a = await reviewed()
      await assert.rejects(store.pg.query(`UPDATE ${table} SET created_at = created_at WHERE run_id = $1`, [a.runId]))
      await assert.rejects(store.pg.query(`DELETE FROM ${table} WHERE run_id = $1`, [a.runId]))
      assert.ok((await n(table, "run_id = $1", [a.runId])) > 0)
      await store.pg.query(`DELETE FROM runs WHERE id = $1`, [a.runId])
      assert.equal(await n(table, "run_id = $1", [a.runId]), 0)
    })
  }

  it("the run-level edge-row cap: past 2560 stored edge rows a save is over_cap", async () => {
    const a = await reviewed()
    const [first] = await edgeRow(a.reviewId)
    const have = await n("dossier_edges", "run_id = $1", [a.runId])
    // Fill to the cap with copies of one stored row (ordinals past any review's), the cap trigger left on.
    await store.pg.query(
      `INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256)
       SELECT run_id, review_id, 1000 + g, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256
       FROM dossier_edges, generate_series(1, $2::int) g WHERE id = $1`,
      [first.id, 2560 - have]
    )
    assert.equal(await n("dossier_edges", "run_id = $1", [a.runId]), 2560)
    await assert.rejects(
      store.pg.query(
        `INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256)
         SELECT run_id, review_id, 5000, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256 FROM dossier_edges WHERE id = $1`,
        [first.id]
      ),
      violates("the cap is 2560")
    )
    await saveSpecTrace(store.db, a.runId, a.candidateId, TERI, "support", { entails: ["28724365", "31885755"] })
    const before = await rowCounts()
    await assert.rejects(refreshReview(store.db, OWNER, a.runId, a.candidateId), isRunError("over_cap"))
    assert.deepEqual(await rowCounts(), before)
  })
})

describe("revision 1's export refuses a run holding dossier rows", () => {
  it("a dossier run with no trial search, trace or v2 decision: unsupported_version, nothing written", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const before = await exportCount(store.pg)
    await assert.rejects(
      exportDossier(store.db, OWNER, runId, exportOptions({ asOfSeq: 0 })),
      (e: unknown) => isKind("unsupported_version")(e) && /dossier_runs/.test((e as Error).message)
    )
    assert.equal(await exportCount(store.pg), before)
  })
})

describe("one statement per save and per read (neon-http)", () => {
  it("refreshReview's save and getDossierRun are one statement each", async () => {
    const neon = await neonStore()
    try {
      const seeded = await seedEvidence(neon.db, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
      assert.ok(await startDossierRun(neon.db, OWNER, seeded.runId, OPTIONS))
      const { review, edges } = buildReview({ ...(await storedInputs(neon.db, seeded)), options: OPTIONS as never })
      let calls = neon.counter!.calls
      assert.ok(await saveDossierReview(neon.db, OWNER, seeded.runId, { candidateId: seeded.candidateId, review, edges }))
      assert.equal(neon.counter!.calls - calls, 1, "one statement saves the review and every edge")
      calls = neon.counter!.calls
      assert.ok(await getDossierRun(neon.db, OWNER, seeded.runId))
      assert.equal(neon.counter!.calls - calls, 1)
    } finally {
      await neon.close()
    }
  })
})

describe("read re-checks: a stored row edited alone (every other hash recomputed) trips its assert", () => {
  /** Rewrite a stored review or edge JSON with its hash recomputed, the table's triggers off. */
  async function editJson(table: "dossier_reviews" | "dossier_edges" | "dossier_runs", column: string, id: string, edit: (v: Obj) => void) {
    const row = (await store.pg.query<Obj>(`SELECT ${column} AS v FROM ${table} WHERE id = $1`, [id])).rows[0]
    const next = structuredClone(row.v)
    edit(next)
    await withUserTriggersOff(store.pg, table, `UPDATE ${table} SET ${column} = $1::jsonb, ${column}_sha256 = $2 WHERE id = $3`, [JSON.stringify(next), sha256(canonical(next)), id])
  }
  const POINTER_COLUMN: Record<string, string> = {
    candidate_field: "candidate_id",
    overlap_record_id: "overlap_record_id",
    overlap_field: "overlap_record_id",
    trial_field: "trial_search_id",
    literature_passage: "literature_trace_id",
    evidence: "evidence_id",
  }
  const RECORD_COLUMNS = ["candidate_id", "overlap_record_id", "trial_search_id", "literature_trace_id", "evidence_id"]
  /**
   * Rewrite a stored edge's JSON (hash recomputed) and every column that mirrors it (nodes, lineage, pointer and its
   * record column), so only the rule under test is broken; relation and kind columns stay (the CHECK holds them).
   */
  async function editEdge(id: string, edit: (e: Obj) => void) {
    const e = structuredClone((await store.pg.query<Obj>(`SELECT edge FROM dossier_edges WHERE id = $1`, [id])).rows[0].edge)
    edit(e)
    const p = e.pointer
    const pointer = p.path === undefined ? { pmid: p.pmid, passage_index: p.passage_index } : { path: p.path }
    const column = POINTER_COLUMN[p.kind]
    await withUserTriggersOff(
      store.pg,
      "dossier_edges",
      `UPDATE dossier_edges SET edge = $1::jsonb, edge_sha256 = $2, from_node = $3, to_node = $4, lineage = $5, pointer = $6::jsonb,
         candidate_id = $7, overlap_record_id = $8, trial_search_id = $9, literature_trace_id = $10, evidence_id = $11 WHERE id = $12`,
      [JSON.stringify(e), sha256(canonical(e)), e.from, e.to, e.lineage, JSON.stringify(pointer), ...RECORD_COLUMNS.map((c) => (c === column ? p.record_id : null)), id]
    )
  }
  const edgeOf = async (a: Obj, relation: string) =>
    (await store.pg.query<Obj>(`SELECT id, edge FROM dossier_edges WHERE review_id = $1 AND relation = $2 ORDER BY ordinal LIMIT 1`, [a.reviewId, relation])).rows[0]

  it("the unedited run reads", async () => {
    const a = await reviewed()
    assert.ok(await getDossierRun(store.db, OWNER, a.runId))
  })

  it("a review hash that is not its JSON's", async () => {
    const a = await reviewed()
    await withUserTriggersOff(store.pg, "dossier_reviews", `UPDATE dossier_reviews SET review_sha256 = $1 WHERE id = $2`, ["0".repeat(64), a.reviewId])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("an edge hash that is not its JSON's", async () => {
    const a = await reviewed()
    const e = await edgeOf(a, "retrieved_for")
    await withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET edge_sha256 = $1 WHERE id = $2`, ["0".repeat(64), e.id])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("a dossier run's options_sha256 column that is not its options' hash", async () => {
    const a = await reviewed()
    await withUserTriggersOff(store.pg, "dossier_runs", `UPDATE dossier_runs SET options_sha256 = $1 WHERE run_id = $2`, ["0".repeat(64), a.runId])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("a dossier run hash that is not its JSON's", async () => {
    const a = await reviewed()
    await withUserTriggersOff(store.pg, "dossier_runs", `UPDATE dossier_runs SET dossier_run_sha256 = $1 WHERE run_id = $2`, ["0".repeat(64), a.runId])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  const edgeEdits: [string, string, (e: Obj) => void][] = [
    ["a MATRIX rank value", "retrieved_for", (e) => void (e.value = e.value + 1)],
    ["a MATRIX pointer path", "retrieved_for", (e) => void (e.pointer.path = ["matrix", "percentile"])],
    ["a trial field value", "registered_in", (e) => void (e.value = `${e.value} (edited)`)],
    ["a passage sha256", "reported_in", (e) => void (e.value = "f".repeat(64))],
    ["a passage index", "reported_in", (e) => void (e.pointer.passage_index = e.pointer.passage_index + 1)],
    ["a kind other than its relation's", "registered_in", (e) => void (e.kind = "inferred")],
    ["a registration given a stance", "registered_in", (e) => void (e.stance = "supports")],
  ]
  for (const [what, relation, edit] of edgeEdits) {
    it(`an edge's ${what}`, async () => {
      const a = await reviewed()
      const e = await edgeOf(a, relation)
      await (relation === "registered_in" && what.startsWith("a kind") ? editJson("dossier_edges", "edge", e.id, edit) : editEdge(e.id, edit))
      await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
    })
  }

  it("a passage edge moved to a passage confirmed does_not_entail (value and columns kept consistent)", async () => {
    const a = await reviewed()
    const e = await edgeOf(a, "reported_in")
    const trace = (await store.pg.query<Obj>(`SELECT trace FROM literature_traces WHERE id = $1`, [e.edge.pointer.record_id])).rows[0].trace
    const passage = (trace.records as Obj[]).find((r) => r.pmid === e.edge.pointer.pmid)!.passages.find((x: Obj) => x.index === 2)
    await editEdge(e.id, (x) => {
      x.pointer.passage_index = 2
      x.value = passage.sha256
    })
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("passage edges swapped between the two claims' traces, where the same passage is confirmed on both", async () => {
    const a = await reviewed({ support: { entails: ["28724365"] }, contrary: { entails: ["28724365"] } })
    const passageEdge = async (stance: string) =>
      (await store.pg.query<Obj>(`SELECT id FROM dossier_edges WHERE review_id = $1 AND relation = 'reported_in' AND edge ->> 'stance' = $2`, [a.reviewId, stance])).rows[0].id
    const [support, contrary] = [await passageEdge("supports"), await passageEdge("contradicts")]
    await editEdge(support, (x) => void (x.pointer.record_id = a.traceIds.contrary))
    await editEdge(contrary, (x) => void (x.pointer.record_id = a.traceIds.support))
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("a supporting edge ending at the contrary claim", async () => {
    const a = await reviewed()
    const e = await edgeOf(a, "reported_in")
    await editEdge(e.id, (x) => void (x.to = "claim:contrary"))
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("an edge pointing at another candidate's trial search (its value set to that search's)", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI, THAL])
    await addEvidence(store.db, runId, ids[TERI], { ec: TERI, support: { entails: [] }, contrary: { entails: [] } })
    const thal = await addEvidence(store.db, runId, ids[THAL], { ec: THAL, support: { entails: [] }, contrary: { entails: [] } })
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const r = (await refreshReview(store.db, OWNER, runId, ids[TERI]))!
    const e = await edgeOf(r, "registered_in")
    const search = (await store.pg.query<Obj>(`SELECT search FROM trial_searches WHERE id = $1`, [thal.searchId])).rows[0].search
    await editEdge(e.id, (x) => {
      x.pointer.record_id = thal.searchId
      x.value = (x.pointer.path as (string | number)[]).reduce((v: Obj, k) => v[k], search)
    })
    await assert.rejects(getDossierRun(store.db, OWNER, runId), asserts)
  })

  it("an edge's pointer column naming a second search of the same candidate with the same value", async () => {
    const a = await reviewed()
    const second = await saveTrials(store.db, a.runId, a.candidateId, trialCapture("Teriflunomide", "matched"))
    assert.notEqual(second, a.searchId)
    const e = await edgeOf(a, "registered_in")
    await withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET trial_search_id = $1 WHERE id = $2`, [second, e.id])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("an edge's ordinal moved out of 0..n-1", async () => {
    const a = await reviewed()
    const e = await edgeOf(a, "registered_in")
    await withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET ordinal = 99 WHERE id = $1`, [e.id])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("a review's seq past 4", async () => {
    const a = await reviewed()
    await withUserTriggersOff(store.pg, "dossier_reviews", `UPDATE dossier_reviews SET seq = 5 WHERE id = $1`, [a.reviewId])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("reviews whose dossier run is gone", async () => {
    const a = await reviewed()
    await withUserTriggersOff(store.pg, "dossier_runs", `DELETE FROM dossier_runs WHERE run_id = $1`, [a.runId])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  it("a reviewed candidate removed from the dossier run's selection (its hashes recomputed)", async () => {
    const a = await reviewed({ support: { entails: [] }, contrary: { entails: [] } })
    const d = (await store.pg.query<Obj>(`SELECT id, dossier_run FROM dossier_runs WHERE run_id = $1`, [a.runId])).rows[0]
    await editJson("dossier_runs", "dossier_run", d.id, (x) => {
      x.selection.selected = []
      x.selection.outcome = "abstain"
      x.selection.abstain_reason = "no_eligible_candidate"
    })
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })

  const reviewEdits: [string, (r: Obj) => void][] = [
    ["independent_studies", (r) => void (r.claims.support.independent_studies = 2)],
    ["proposal verdict", (r) => void (r.proposal = { ...r.proposal, verdict: "abstain", rule: 4 })],
    ["verdict rules hash", (r) => void (r.rules.verdict_sha256 = "0".repeat(64))],
    ["options_sha256", (r) => void (r.options_sha256 = "0".repeat(64))],
    ["strongest support ordinal", (r) => void (r.strongest.support = 99)],
  ]
  for (const [what, edit] of reviewEdits) {
    it(`a review's ${what}`, async () => {
      const a = await reviewed()
      await editJson("dossier_reviews", "review", a.reviewId, edit)
      await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
    })
  }

  it("the trial search an edge points into, edited at the path (its own hash recomputed)", async () => {
    const a = await reviewed()
    const e = await edgeOf(a, "registered_in")
    await editSearch(store.pg, a.searchId!, (s) => {
      let cur: Obj = s
      const path = e.edge.pointer.path as (string | number)[]
      for (const k of path.slice(0, -1)) cur = cur[k]
      cur[path.at(-1)!] = `${cur[path.at(-1)!]} (edited)`
      return s
    })
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId))
  })

  it("the candidate row an edge points into, edited at the path (its own hash recomputed)", async () => {
    const a = await reviewed()
    const row = (await store.pg.query<Obj>(`SELECT row FROM candidate_hypotheses WHERE id = $1`, [a.candidateId])).rows[0].row
    row.matrix.rank_among_candidates += 1
    await withUserTriggersOff(store.pg, "candidate_hypotheses", `UPDATE candidate_hypotheses SET row = $1::jsonb, row_sha256 = $2 WHERE id = $3`, [JSON.stringify(row), sha256(canonical(row)), a.candidateId])
    await assert.rejects(getDossierRun(store.db, OWNER, a.runId), asserts)
  })
})
