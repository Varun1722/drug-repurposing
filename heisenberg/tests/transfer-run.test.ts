// 010c3, the donor run and the transfer's edges: a disease_dossier run holding one known_controls row selects it with
// basis "transfer" (anything mixed is selector_input_mismatch); its review's retrieval edge is known_for, not
// retrieved_for; after saveTransfer, refreshReview appends a review with the two transfer edges (known_for and
// resembles, profile_field pointers into the transfer); the path from the profile is at most 4 hops; the worst-case
// edge count fits; revision 1's export refuses a run holding a transfer; migration 0017 on a fresh PGlite after
// 0000–0016, its six-column exactly-one CHECK and the composite foreign key on dossier_edges.transfer_id. Written from
// the slice contract and the 010c3 brief by an independent author who never read the implementation.

import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, before, describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import { saveTransfer } from "../lib/analogue-transfer"
import { saveRecordedCandidate } from "../lib/candidate-records"
import * as schema from "../lib/db-schema"
import { exportDossier } from "../lib/dossier-export"
import { DossierRunError, DOSSIER_HOPS_MAX } from "../lib/dossier-run"
import { getDossierRun, refreshReview, startDossierRun } from "../lib/dossier-records"
import { blockNetwork, exportCount, exportOptions, isKind, pgliteStore, withUserTriggersOff, type NetworkBlock, type Store } from "./_dossier"
import { OPTIONS, RA_RAW, TERI, recordedInput, seedEvidence, seedRun } from "./_dossier-010c"
import {
  DONOR_0030810,
  NO,
  NOT_SCORED,
  OWNER,
  P932,
  P9C24,
  PFIC10,
  UDCA,
  cardAt,
  choiceOf,
  comparison,
  comparisonSha,
  donorDesign,
  donorEvidence,
  donorRun,
  investigateInput,
  rejectedInput,
  udcaRun,
  type Obj,
} from "./_transfer-010c"

const isRunError = (kind: string) => (e: unknown) => {
  assert.ok(e instanceof DossierRunError, `DossierRunError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, `kind ${kind}, got ${e.kind}: ${e.message}`)
  return true
}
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

const UDCA_ROW = (DONOR_0030810.result.known_controls as Obj[]).find((r) => r.drug_ec_id === UDCA)!
const DONOR_NODE = `donor:${PFIC10.omim_id}`
const PROFILE_NODE = `profile:${P932}`

/** The donor run with its evidence and dossier run started and one review saved; `design` for the transfer's contexts. */
async function donorReviewed() {
  const { runId, candidateId } = await udcaRun(store.db)
  const ev = await donorEvidence(store.db, runId, candidateId!)
  assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
  const first = (await refreshReview(store.db, OWNER, runId, candidateId!))!
  return { runId, candidateId: candidateId!, first, design: await donorDesign(store.db, runId, candidateId!, ev.traceIds) }
}
const transferOf = (d: { runId: string; candidateId: string; design: { support: string[]; counter: string[] } }) =>
  saveTransfer(store.db, OWNER, d.runId, { candidateId: d.candidateId, comparison: comparison(P932), choice: choiceOf(1, [UDCA]), transfer: investigateInput(d.design) } as never)
const edgesOf = async (runId: string, reviewId: string) =>
  (await getDossierRun(store.db, OWNER, runId))!.edges.filter((e: Obj) => e.reviewId === reviewId).sort((a: Obj, b: Obj) => a.ordinal - b.ordinal)

describe("donor run selection: basis transfer", () => {
  it("one saved known_controls row is selected with basis transfer, rank its MATRIX rank_in_disease, nothing not_selected", async () => {
    const { runId, candidateId } = await udcaRun(store.db)
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    const sel = (await getDossierRun(store.db, OWNER, runId))!.dossierRun!.record.selection
    assert.equal(sel.basis, "transfer")
    assert.deepEqual(sel.selected.map((s: Obj) => [s.candidate_id, s.rank]), [[candidateId, UDCA_ROW.matrix.rank_in_disease]])
    assert.equal(UDCA_ROW.matrix.rank_in_disease, 1005, "setup")
    assert.deepEqual([sel.n_eligible, sel.not_selected, sel.outcome], [1, [], "selected"])
  })

  it("an ordinary short-list run keeps basis shortlist", async () => {
    const { runId } = await seedRun(store.db, [TERI])
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    assert.equal((await getDossierRun(store.db, OWNER, runId))!.dossierRun!.record.selection.basis, "shortlist")
  })

  it("a known_controls row beside a candidates row, or two known_controls rows: selector_input_mismatch, nothing written", async () => {
    const known = (runId: string, drugEcId: string) =>
      saveRecordedCandidate(store.db, OWNER, runId, { ...recordedInput(RA_RAW), pick: { list: "known_controls", drugEcId } } as never)
    const mixed = await seedRun(store.db, [TERI])
    assert.ok(await known(mixed.runId, "EC:01335"))
    const two = await seedRun(store.db, [])
    assert.ok(await known(two.runId, "EC:01335"))
    assert.ok(await known(two.runId, "EC:01336"))
    for (const runId of [mixed.runId, two.runId]) {
      await assert.rejects(startDossierRun(store.db, OWNER, runId, OPTIONS), isRunError("selector_input_mismatch"))
      const n = (await store.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM dossier_runs WHERE run_id = $1`, [runId])).rows[0].n
      assert.equal(n, 0)
    }
  })
})

describe("the donor review's retrieval edge is known_for (curated), not retrieved_for", () => {
  it("first edge: drug → the run's disease, candidate_field known_basis, value the stored row's; no retrieved_for edge", async () => {
    const d = await donorReviewed()
    const edges = await edgesOf(d.runId, d.first.reviewId)
    assert.ok(!edges.some((e: Obj) => e.edge.relation === "retrieved_for"))
    const k = edges[0].edge
    assert.deepEqual([k.relation, k.kind, k.from, k.to, k.stance], ["known_for", "curated", `drug:${UDCA}`, `disease:${PFIC10.mondo_id}`, "none"])
    assert.deepEqual(k.pointer, { kind: "candidate_field", record_id: d.candidateId, path: ["known_basis"] })
    assert.deepEqual(k.value, UDCA_ROW.known_basis)
    assert.equal(edges.filter((e: Obj) => e.edge.relation === "known_for").length, 1, "no transfer edge before a transfer exists")
    assert.ok(!edges.some((e: Obj) => e.edge.relation === "resembles"))
  })
})

describe("transfer edges, appended after saveTransfer", () => {
  it("refreshReview after saveTransfer appends a review: the earlier edges plus known_for and resembles into the transfer", async () => {
    const d = await donorReviewed()
    const before = await edgesOf(d.runId, d.first.reviewId)
    const t = (await transferOf(d))!
    const second = (await refreshReview(store.db, OWNER, d.runId, d.candidateId))!
    assert.equal(second.seq, 2)
    const after = await edgesOf(d.runId, second.reviewId)
    const card = cardAt(comparison(P932), 1)

    const transferEdges = after.filter((e: Obj) => e.edge.pointer.kind === "profile_field")
    assert.equal(transferEdges.length, 2)
    const known = transferEdges.find((e: Obj) => e.edge.relation === "known_for")!.edge
    assert.deepEqual([known.kind, known.from, known.to, known.stance], ["curated", `drug:${UDCA}`, DONOR_NODE, "none"])
    assert.deepEqual(known.pointer, { kind: "profile_field", record_id: t.transferId, path: ["card", "donor_drugs"] })
    assert.deepEqual(known.value, card.donor_drugs)
    const resembles = transferEdges.find((e: Obj) => e.edge.relation === "resembles")!.edge
    assert.deepEqual([resembles.kind, resembles.from, resembles.to, resembles.stance], ["predicted", PROFILE_NODE, DONOR_NODE, "none"])
    assert.deepEqual(resembles.pointer, { kind: "profile_field", record_id: t.transferId, path: ["card", "resemblance"] })
    assert.deepEqual(resembles.value, card.resemblance)
    for (const e of [known, resembles]) assert.deepEqual(e.lineage, [`profile_comparison:${comparisonSha(comparison(P932))}`])

    // the earlier edges are all still drawn (same relation, nodes, pointer and value), the transfer edges added
    const strip = (e: Obj) => ({ relation: e.relation, from: e.from, to: e.to, kind: e.kind, stance: e.stance, value: e.value, pointer: e.pointer })
    const rest = after.filter((e: Obj) => e.edge.pointer.kind !== "profile_field").map((e: Obj) => strip(e.edge))
    assert.deepEqual(rest, before.map((e: Obj) => strip(e.edge)))

    // each transfer edge's row names the transfer in its one pointer column
    const rows = (await store.pg.query<Obj>(`SELECT transfer_id, candidate_id FROM dossier_edges WHERE review_id = $1 AND transfer_id IS NOT NULL`, [second.reviewId])).rows
    assert.deepEqual(rows.map((r) => [r.transfer_id, r.candidate_id]), [[t.transferId, null], [t.transferId, null]])
    // the first review is unchanged
    assert.deepEqual((await edgesOf(d.runId, d.first.reviewId)).map((e: Obj) => e.edgeId), before.map((e: Obj) => e.edgeId))
  })

  it(`every node the review draws is at most DOSSIER_HOPS_MAX (${4}) hops from the profile; donor 1, drug 2`, async () => {
    assert.equal(DOSSIER_HOPS_MAX, 4)
    const d = await donorReviewed()
    await transferOf(d)
    const second = (await refreshReview(store.db, OWNER, d.runId, d.candidateId))!
    const edges = (await edgesOf(d.runId, second.reviewId)).map((e: Obj) => e.edge)
    const next = new Map<string, string[]>()
    for (const e of edges) {
      next.set(e.from, [...(next.get(e.from) ?? []), e.to])
      next.set(e.to, [...(next.get(e.to) ?? []), e.from])
    }
    const hops = new Map<string, number>([[PROFILE_NODE, 0]])
    const queue = [PROFILE_NODE]
    for (let i = 0; i < queue.length; i++) {
      for (const n of next.get(queue[i]) ?? []) {
        if (!hops.has(n)) {
          hops.set(n, hops.get(queue[i])! + 1)
          queue.push(n)
        }
      }
    }
    assert.equal(hops.get(DONOR_NODE), 1)
    assert.equal(hops.get(`drug:${UDCA}`), 2)
    assert.ok([...hops.keys()].some((n) => n.startsWith("study:")), "setup: a study is reachable")
    for (const [node, h] of hops) assert.ok(h <= DOSSIER_HOPS_MAX, `${node} is ${h} hops from the profile`)
  })

  it("the donor review's worst case fits: known_for + 2 transfer edges + studies_max + 2 × records_max ≤ edges_per_candidate_max", () => {
    const worst = 1 + 2 + OPTIONS.trials.studies_max + 2 * OPTIONS.literature.records_max
    assert.equal(worst, 63)
    assert.ok(worst <= OPTIONS.edges_per_candidate_max, `${worst} > ${OPTIONS.edges_per_candidate_max}`)
  })
})

describe("revision 1's export refuses a run holding a transfer", () => {
  it("the rejected first pick's run (a transfer, nothing else): unsupported_version naming analogue_transfers, nothing written", async () => {
    const { runId } = await donorRun(store.db, "MONDO:0009934")
    assert.ok(
      await saveTransfer(store.db, OWNER, runId, {
        candidateId: null,
        comparison: comparison(P9C24),
        choice: choiceOf(4, [NO]),
        transfer: rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED }),
      } as never)
    )
    const before = await exportCount(store.pg)
    await assert.rejects(
      exportDossier(store.db, OWNER, runId, exportOptions({ asOfSeq: 0 })),
      (e: unknown) => isKind("unsupported_version")(e) && /analogue_transfers/.test((e as Error).message)
    )
    assert.equal(await exportCount(store.pg), before)
  })
})

describe("dossier_edges: exactly one of six pointer columns; a transfer of the same run", () => {
  async function transferEdge() {
    const d = await donorReviewed()
    const t = (await transferOf(d))!
    const second = (await refreshReview(store.db, OWNER, d.runId, d.candidateId))!
    const row = (await store.pg.query<Obj>(`SELECT id FROM dossier_edges WHERE review_id = $1 AND transfer_id IS NOT NULL LIMIT 1`, [second.reviewId])).rows[0]
    return { ...d, transferId: t.transferId, edgeId: row.id as string }
  }

  it("a transfer edge also naming a candidate (two pointers) is refused by dossier_edges_ck", async () => {
    const e = await transferEdge()
    await assert.rejects(
      withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET candidate_id = $1 WHERE id = $2`, [e.candidateId, e.edgeId]),
      violates("dossier_edges_ck")
    )
  })

  it("a transfer edge with no pointer column is refused by dossier_edges_ck", async () => {
    const e = await transferEdge()
    await assert.rejects(withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET transfer_id = NULL WHERE id = $1`, [e.edgeId]), violates("dossier_edges_ck"))
  })

  it("a candidate edge also naming a transfer is refused by dossier_edges_ck", async () => {
    const e = await transferEdge()
    const k = (await store.pg.query<Obj>(`SELECT id FROM dossier_edges WHERE run_id = $1 AND candidate_id IS NOT NULL LIMIT 1`, [e.runId])).rows[0]
    await assert.rejects(withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET transfer_id = $1 WHERE id = $2`, [e.transferId, k.id]), violates("dossier_edges_ck"))
  })

  it("an edge naming another run's transfer is refused by the (transfer_id, run_id) foreign key", async () => {
    const a = await transferEdge()
    const b = await transferEdge()
    await assert.rejects(
      withUserTriggersOff(store.pg, "dossier_edges", `UPDATE dossier_edges SET transfer_id = $1 WHERE id = $2`, [b.transferId, a.edgeId]),
      violates("foreign key")
    )
  })
})

describe("migration 0017 on a fresh PGlite after 0000-0016", () => {
  it("adds analogue_transfers and dossier_edges.transfer_id to a database holding 0016's edges, changing no existing row", async () => {
    const dir = mkdtempSync(join(tmpdir(), "c3-migrations-"))
    const pg = new PGlite()
    try {
      const all = fileURLToPath(new URL("../drizzle", import.meta.url))
      cpSync(all, dir, { recursive: true })
      const journal = JSON.parse(readFileSync(join(dir, "meta/_journal.json"), "utf8")) as Obj
      const i17 = (journal.entries as Obj[]).findIndex((e) => String(e.tag).startsWith("0017_"))
      assert.ok(i17 > 0, "0017 is in the journal")
      assert.equal(i17, (journal.entries as Obj[]).length - 1, "0017 is the last migration")
      writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, i17) }))
      const db = drizzle(pg, { schema })
      await migrate(db, { migrationsFolder: dir })
      const has = async (table: string) => (await pg.query(`SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`, [table])).rows.length === 1
      const column = async () => (await pg.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'dossier_edges' AND column_name = 'transfer_id'`)).rows.length === 1
      assert.deepEqual([await has("analogue_transfers"), await column()], [false, false])

      // crafted: a 0016-era review and edge written by SQL before 0017 (today's writers read analogue_transfers, which
      // does not exist yet), pointing at a candidate saved through 007a's writer
      const seeded = await seedEvidence(db as never, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
      const review = (
        await pg.query<{ id: string }>(`INSERT INTO dossier_reviews (run_id, candidate_id, seq, review, review_sha256) VALUES ($1, $2, 1, '{}'::jsonb, $3) RETURNING id`, [seeded.runId, seeded.candidateId, "0".repeat(64)])
      ).rows[0].id
      await pg.query(
        `INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, pointer, lineage, edge, edge_sha256)
         VALUES ($1, $2, 0, 'retrieved_for', 'predicted', 'drug:EC:01600', 'disease:MONDO:0008383', $3, '{"path":["matrix","rank_among_candidates"]}'::jsonb, '{matrix:crafted}', '{}'::jsonb, $4)`,
        [seeded.runId, review, seeded.candidateId, "1".repeat(64)]
      )
      const snapshot = async () => (await pg.query(`SELECT id, review_id, edge_sha256, candidate_id, pointer FROM dossier_edges ORDER BY id`)).rows
      const before = await snapshot()
      assert.equal(before.length, 1)

      await migrate(db, { migrationsFolder: all })
      assert.deepEqual([await has("analogue_transfers"), await column()], [true, true])
      assert.deepEqual(await snapshot(), before)
      const withTransfer = (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM dossier_edges WHERE transfer_id IS NOT NULL`)).rows[0].n
      assert.equal(withTransfer, 0)
      const check = (await pg.query<{ def: string }>(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'dossier_edges_ck'`)).rows
      assert.equal(check.length, 1, "one exactly-one CHECK")
      assert.match(check[0].def, /num_nonnulls\(candidate_id, overlap_record_id, trial_search_id, literature_trace_id, evidence_id, transfer_id\) = 1/)

      // the migrated database takes today's writers: a dossier run and review, then a transfer
      const fresh = await seedEvidence(db as never, { support: { entails: ["28724365"] }, contrary: { entails: [] } })
      assert.ok(await startDossierRun(db as never, OWNER, fresh.runId, OPTIONS))
      assert.ok(await refreshReview(db as never, OWNER, fresh.runId, fresh.candidateId))
      assert.ok(await getDossierRun(db as never, OWNER, fresh.runId))

      const { runId } = await donorRun(db as never, "MONDO:0009934")
      assert.ok(
        await saveTransfer(db as never, OWNER, runId, {
          candidateId: null,
          comparison: comparison(P9C24),
          choice: choiceOf(4, [NO]),
          transfer: rejectedInput("donor_drug_not_scored", { whatWouldChange: NOT_SCORED }),
        } as never),
        "the new table takes a transfer"
      )
    } finally {
      await pg.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
