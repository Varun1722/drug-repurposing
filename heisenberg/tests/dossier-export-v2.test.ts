// 010c4: dossier export schema revision 2 (lib/dossier-export.ts). Revision 2 carries every record kind of a dossier
// run whole, with created_at and sha256 (trial searches, literature traces with each passage's text, licence and
// attribution or its omission reason, overlap records, the dossier run, reviews, edges, transfers, and per candidate
// support { independent_observations }); records_as_of is the greatest created_at over every carried kind and the
// guarded insert counts every kind at that pin; two exports at the same pins are one row; the readback rebuilds the
// body through a new connection with fetch throwing; an edited body fails; caps refuse over_cap with nothing written;
// the Gate B guard refuses a held-out disease (I5); revision 1 is unchanged. Failure cases 8 and 12. Written from the
// slice contract and the 010c4 brief by an independent author who never read the implementation; the exported names
// came from its implementer. Expected rows are read here from Postgres, never from the code under test.

import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import {
  DOSSIER_EXPORT_BYTES_MAX,
  DOSSIER_EXPORT_V2_BYTES_MAX,
  EXPORT_V2_TRACES_MAX,
  EXPORT_V2_TRIAL_SEARCHES_MAX,
  buildDossierV2,
  exportDossier,
  loadDossierRecordsV2,
  readDossierExport,
} from "../lib/dossier-export"
import { refreshReview, startDossierRun } from "../lib/dossier-records"
import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import { LICENCES_BY_SOURCE } from "../lib/evidence-records"
import { GateBGuardError } from "../lib/gate-b-guard"
import { saveTransfer } from "../lib/analogue-transfer"
import { readFileSync } from "node:fs"
import {
  ARAVA_RAW,
  AUBAGIO_RAW,
  blockNetwork,
  canonical,
  decisionEntry,
  editBody,
  exportOptions,
  expectedDossier,
  isKind,
  lock,
  neonStore,
  outcome,
  outcomeEntry,
  pgliteStore,
  seedRun as seed009Run,
  sha256,
  storedBody,
  withUserTriggersOff,
  type NetworkBlock,
  type Obj,
  type Store,
} from "./_dossier"
import { INTERFERON, OPTIONS, OWNER, TERI, THAL, drugOf, litCapture, saveSpecTrace, saveTrace, saveTrials, seedEvidence, seedOverlap, seedRun, trialCapture } from "./_dossier-010c"
import {
  ALL_LICENCES,
  MESAL,
  NO_CC_BY,
  PEG,
  createdOf,
  donorWorld,
  exportV2,
  greatestCreated,
  raWorld,
  rejectedWorld,
  rowsOf,
  runWithResult,
  v2Options,
  type ExportedV2,
  type RaWorld,
} from "./_export-010c4"
import { COUNTER, P932, SUPPORT, UDCA, choiceOf, comparison, donorDesign, donorEvidence, investigateInput, passageText, udcaRun } from "./_transfer-010c"

const BLOCKED = (JSON.parse(readFileSync(new URL("../lib/recorded/gate-b-v3-blocked.json", import.meta.url), "utf8")) as Obj).cases as Obj[]
const HELD_OUT = BLOCKED.find((c) => c.partition === "held_out")!
const CALIBRATION = BLOCKED.find((c) => c.partition === "calibration")!
const PUBMED_ATTRIBUTION = LICENCES_BY_SOURCE.pubmed_record.attribution
const OMITTED = "licence_not_in_rights_policy: PMC:CC BY"
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const exportsOf = async (s: Store, runId: string) =>
  Number((await s.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM dossier_exports WHERE run_id = $1`, [runId])).rows[0].n)
/** A readback refused by the stored-body check (hash, schema or rebuild), never answered. */
const readbackRefuses = (e: unknown) => {
  assert.ok(e instanceof AssertionError, `AssertionError, got ${String(e)}`)
  assert.match((e as Error).message, /^dossier export (rebuild|schema):/)
  return true
}
const overCap = (what: RegExp) => (e: unknown) => isKind("over_cap")(e) && (assert.match((e as Error).message, what), true)
const guardRefuses = (e: unknown) => {
  assert.ok(e instanceof GateBGuardError, `GateBGuardError, got ${String(e)}`)
  assert.equal(e.kind, "held_out_disease")
  return true
}

/** The passages a carried trace must list: every passage of every available record, PMID then index order. */
const expectedPassages = (trace: Obj, licences: string[]) =>
  (trace.records as Obj[])
    .filter((r) => r.state === "available")
    .flatMap((r) => (r.passages as Obj[]).map((p) => ({ pmid: r.pmid as string, index: p.index as number })))
    .sort((a, b) => cmp(a.pmid, b.pmid) || a.index - b.index)
    .map(({ pmid, index }) => {
      const shown = licences.includes("PMC:CC BY")
      return { pmid, passage_index: index, text: shown ? passageText(pmid, index) : null, licence: "PMC:CC BY", attribution: PUBMED_ATTRIBUTION, omitted: shown ? null : OMITTED }
    })

let network: NetworkBlock
let store: Store
let ra: RaWorld
let raExport: ExportedV2
before(async () => {
  network = blockNetwork()
  store = await pgliteStore()
  ra = await raWorld(store.db)
  raExport = await exportV2(store.db, ra.runId, { asOfSeq: 1 })
})
after(async () => {
  await store.close()
  network.restore()
  assert.equal(network.calls(), 0, "export and readback make no fetch in the whole file")
})

describe("pinned constants", () => {
  it("revision 2's caps are the contract's; revision 1's byte cap is unchanged", () => {
    assert.equal(DOSSIER_EXPORT_V2_BYTES_MAX, 16 * 1024 * 1024)
    assert.equal(EXPORT_V2_TRIAL_SEARCHES_MAX, 16)
    assert.equal(EXPORT_V2_TRACES_MAX, 64)
    assert.equal(DOSSIER_EXPORT_BYTES_MAX, 1024 * 1024)
  })
})

describe("revision 2 carries every kind whole, with created_at and sha256", () => {
  it("header, options and run", () => {
    const d = raExport.dossier
    assert.deepEqual([d.schema, d.schema_revision, d.revision, d.as_of_seq], ["heisenberg.dossier", 2, raExport.revision, 1])
    assert.equal(d.run.run_id, ra.runId)
    assert.deepEqual(d.options, { ordering: "v2", rights: { licences: ALL_LICENCES }, bytes_max: DOSSIER_EXPORT_V2_BYTES_MAX, entries_max: 100 })
    assert.equal(raExport.body, canonical(d), "the body is canonical JSON")
    assert.equal(raExport.bodySha256, sha256(raExport.body))
  })

  it("trial_searches: every stored search, whole, its created_at and sha256", async () => {
    const want = (await rowsOf(store.pg, "trial_searches", ra.runId))
      .sort((a, b) => cmp(a.created, b.created) || cmp(a.id, b.id))
      .map((r) => ({ search_id: r.id, candidate_id: r.candidate_id, created_at: r.created, search_sha256: r.search_sha256, search: r.search }))
    assert.equal(want.length, 2, "setup: Teriflunomide's and Thalidomide's searches")
    assert.deepEqual(raExport.dossier.trial_searches, want)
    for (const t of raExport.dossier.trial_searches) assert.equal(t.search_sha256, sha256(canonical(t.search)))
  })

  it("literature_traces: every stored trace, whole, with each available record's passages, licence and attribution", async () => {
    const rows = await rowsOf(store.pg, "literature_traces", ra.runId)
    assert.equal(rows.length, 6, "setup: support and contrary for three candidates")
    const got = raExport.dossier.literature_traces as Obj[]
    assert.deepEqual(got.map((t) => t.trace_id).sort(), rows.map((r) => r.id).sort())
    for (const r of rows) {
      const t = got.find((x) => x.trace_id === r.id)!
      assert.deepEqual([t.candidate_id, t.created_at, t.trace_sha256], [r.candidate_id, r.created, r.trace_sha256])
      assert.deepEqual(t.trace, r.trace)
      assert.equal(t.trace_sha256, sha256(canonical(t.trace)))
      assert.deepEqual(t.passages, expectedPassages(r.trace, ALL_LICENCES), `trace ${r.id}: passages`)
    }
    const thalContrary = got.find((t) => t.trace_id === ra.traceIds[THAL].contrary)!
    assert.ok(!(thalContrary.passages as Obj[]).some((p) => p.pmid === "34721377"), "an unread (not_in_pmc) record has no passage")
  })

  it("overlap_records, dossier_run, dossier_reviews and edges: whole, with their ids, times and hashes", async () => {
    const d = raExport.dossier
    const [ov] = await rowsOf(store.pg, "overlap_records", ra.runId)
    assert.deepEqual(d.overlap_records, [{ overlap_record_id: ra.overlapId, created_at: ov.created, record_sha256: ov.record_sha256, record: ov.record }])
    const [dr] = await rowsOf(store.pg, "dossier_runs", ra.runId)
    assert.deepEqual(d.dossier_run, { dossier_run_id: dr.id, created_at: dr.created, dossier_run_sha256: dr.dossier_run_sha256, dossier_run: dr.dossier_run })
    const reviews = (await rowsOf(store.pg, "dossier_reviews", ra.runId))
      .sort((a, b) => cmp(a.candidate_id, b.candidate_id) || a.seq - b.seq)
      .map((r) => ({ review_id: r.id, candidate_id: r.candidate_id, seq: r.seq, created_at: r.created, review_sha256: r.review_sha256, review: r.review }))
    assert.equal(reviews.length, 4)
    assert.deepEqual(d.dossier_reviews, reviews)
    const position = new Map(reviews.map((r, i) => [r.review_id, i]))
    const edges = (await rowsOf(store.pg, "dossier_edges", ra.runId))
      .sort((a, b) => position.get(a.review_id)! - position.get(b.review_id)! || a.ordinal - b.ordinal)
      .map((e) => ({ edge_id: e.id, review_id: e.review_id, ordinal: e.ordinal, edge_sha256: e.edge_sha256, edge: e.edge }))
    assert.ok(edges.length > 10, "setup: the run draws edges")
    assert.deepEqual(d.edges, edges)
    for (const e of d.edges) assert.equal(e.edge_sha256, sha256(canonical(e.edge)))
  })

  it("candidates carry support { independent_observations } in studies; a candidate with no review null", () => {
    const support = Object.fromEntries((raExport.dossier.candidates as Obj[]).map((c) => [c.drug_ec_id, c.support]))
    assert.deepEqual(support, {
      [INTERFERON]: { independent_observations: 0 },
      [TERI]: { independent_observations: 1 },
      [PEG]: { independent_observations: 0 },
      [THAL]: { independent_observations: 1 },
      [MESAL]: { independent_observations: null },
    })
  })

  it("entries carry the v2 decision as stored; not_exported names the revision 2 list; counts match the sections", async () => {
    const d = raExport.dossier
    const [row] = (await store.pg.query<Obj>(`SELECT entry, entry_sha256 FROM dossier_entries WHERE id = $1`, [ra.decisionId])).rows
    assert.deepEqual(d.entries.map((e: Obj) => [e.entry_id, e.entry, e.entry_sha256]), [[ra.decisionId, row.entry, row.entry_sha256]])
    assert.deepEqual(
      d.not_exported.map((n: Obj) => n.records),
      ["stage_results", "stage_jobs", "spend_reservations", "docking_results", "chat_messages", "evidence_artifacts", "judge prompts and replies beyond the stored trace", "runs.title, runs.favorite, runs.status"]
    )
    const passages = (d.literature_traces as Obj[]).flatMap((t) => t.passages)
    assert.deepEqual(
      [d.counts.trial_searches, d.counts.literature_traces, d.counts.passages, d.counts.passages_omitted, d.counts.overlap_records, d.counts.dossier_reviews, d.counts.edges, d.counts.transfers],
      [2, 6, passages.length, 0, 1, 4, d.edges.length, 0]
    )
  })

  it("transfers: the donor run's transfer whole; a rejected transfer has no candidate", async () => {
    const w = await donorWorld(store.db)
    const d = (await exportV2(store.db, w.runId)).dossier
    const [t] = await rowsOf(store.pg, "analogue_transfers", w.runId)
    assert.deepEqual(d.transfers, [{ transfer_id: w.transferId, candidate_id: w.candidateId, created_at: t.created, transfer_sha256: t.transfer_sha256, transfer: t.transfer, omitted: [] }])
    assert.ok(d.edges.some((e: Obj) => e.edge.pointer.kind === "profile_field" && e.edge.pointer.record_id === w.transferId), "the transfer edges are carried")
    const r = await rejectedWorld(store.db)
    const rd = (await exportV2(store.db, r.runId)).dossier
    assert.deepEqual(rd.transfers.map((x: Obj) => [x.transfer_id, x.candidate_id, x.transfer.decision.rejection]), [[r.transferId, null, "no_donor_drug"]])
  })
})

describe("records_as_of over every kind", () => {
  it("is the greatest created_at over every carried kind", async () => {
    assert.equal(raExport.dossier.records_as_of, await greatestCreated(store.pg, ra.runId))
    assert.equal(raExport.recordsAsOf, raExport.dossier.records_as_of)
  })

  it("each kind saved last moves records_as_of to its own created_at and is carried by the next revision; earlier revisions never change", async () => {
    const { runId, ids } = await seedRun(store.db, [TERI])
    const bodies: [number, string][] = []
    const step = async (table: string, id: string, carried: (d: Obj) => boolean) => {
      const out = await exportV2(store.db, runId)
      assert.equal(out.dossier.records_as_of, await createdOf(store.pg, table, id), `${table}: records_as_of is its created_at`)
      assert.ok(carried(out.dossier), `${table}: carried`)
      bodies.push([out.revision, out.body])
    }
    await step("candidate_hypotheses", ids[TERI], (d) => d.candidates.some((c: Obj) => c.candidate_id === ids[TERI]))
    const overlapId = await seedOverlap(store.db, runId)
    await step("overlap_records", overlapId, (d) => d.overlap_records.some((o: Obj) => o.overlap_record_id === overlapId))
    const searchId = await saveTrials(store.db, runId, ids[TERI], trialCapture(drugOf(TERI), "matched"))
    await step("trial_searches", searchId, (d) => d.trial_searches.some((t: Obj) => t.search_id === searchId))
    const traceId = await saveSpecTrace(store.db, runId, ids[TERI], TERI, "support", { entails: ["28724365"] })
    await step("literature_traces", traceId, (d) => d.literature_traces.some((t: Obj) => t.trace_id === traceId))
    const started = (await startDossierRun(store.db, OWNER, runId, OPTIONS))!
    await step("dossier_runs", started.dossierRunId, (d) => d.dossier_run?.dossier_run_id === started.dossierRunId)
    const review = (await refreshReview(store.db, OWNER, runId, ids[TERI]))!
    await step("dossier_reviews", review.reviewId, (d) => d.dossier_reviews.some((r: Obj) => r.review_id === review.reviewId) && review.edgeIds.every((e) => d.edges.some((x: Obj) => x.edge_id === e)))
    assert.deepEqual(bodies.map(([r]) => r), [1, 2, 3, 4, 5, 6], "each step is a new revision")
    for (const [revision, body] of bodies) assert.equal((await readDossierExport(store.db, OWNER, runId, revision))!.body, body, `revision ${revision} unchanged`)
  })

  it("a transfer saved last moves records_as_of to its created_at", async () => {
    const { runId, candidateId } = await udcaRun(store.db)
    const ev = await donorEvidence(store.db, runId, candidateId!)
    assert.ok(await startDossierRun(store.db, OWNER, runId, OPTIONS))
    await refreshReview(store.db, OWNER, runId, candidateId!)
    const design = await donorDesign(store.db, runId, candidateId!, ev.traceIds)
    const t = (await saveTransfer(store.db, OWNER, runId, { candidateId, comparison: comparison(P932), choice: choiceOf(1, [UDCA]), transfer: investigateInput(design) } as never))!
    const out = await exportV2(store.db, runId)
    assert.equal(out.dossier.records_as_of, await createdOf(store.pg, "analogue_transfers", t.transferId))
    assert.deepEqual(out.dossier.transfers.map((x: Obj) => x.transfer_id), [t.transferId])
  })
})

describe("the guarded insert counts every kind at records_as_of (neon-http stand-in)", () => {
  let n: Store
  before(async () => void (n = await neonStore()))
  after(() => n.close())

  const sneaks: [string, string, (runId: string, ids: Record<string, string>) => Promise<string>][] = [
    ["a trial search", "trial_searches", (runId, ids) => saveTrials(n.db, runId, ids[THAL], trialCapture(drugOf(THAL), "matched"))],
    ["a literature trace", "literature_traces", (runId, ids) => saveSpecTrace(n.db, runId, ids[THAL], THAL, "support", { entails: [] })],
    ["a review (with its edges)", "dossier_reviews", async (runId, ids) => (await refreshReview(n.db, OWNER, runId, ids[THAL]))!.reviewId],
    ["an overlap record", "overlap_records", (runId) => seedOverlap(n.db, runId)],
  ]
  for (const [what, table, sneak] of sneaks) {
    it(`${what} committed between the loads and the insert, dated within records_as_of: conflict, no row; a retry carries it`, async () => {
      const { runId, ids } = await seedRun(n.db, [TERI, THAL])
      await saveTrials(n.db, runId, ids[TERI], trialCapture(drugOf(TERI), "matched"))
      assert.ok(await startDossierRun(n.db, OWNER, runId, OPTIONS))
      await refreshReview(n.db, OWNER, runId, ids[TERI])
      let sneaked: string | null = null
      n.hook!.before = async (sql) => {
        if (sneaked !== null || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
        sneaked = await sneak(runId, ids)
        await withUserTriggersOff(n.pg, table, `UPDATE ${table} SET created_at = (SELECT min(created_at) FROM candidate_hypotheses WHERE run_id = $1) WHERE id = $2`, [runId, sneaked])
      }
      try {
        await assert.rejects(exportDossier(n.db, OWNER, runId, v2Options()), isKind("conflict"))
      } finally {
        n.hook!.before = null
      }
      assert.ok(sneaked, "setup: the row was saved between the loads and the insert")
      assert.equal(await exportsOf(n, runId), 0, "nothing written")
      const retry = await exportDossier(n.db, OWNER, runId, v2Options())
      assert.ok(retry)
      assert.ok((await storedBody(n.pg, runId, retry.revision))!.body.includes(sneaked))
    })
  }
})

describe("replay: two exports at the same pins are one row, byte for byte", () => {
  it("the same export id, revision and bytes; other options are a new revision", async () => {
    const again = await exportV2(store.db, ra.runId, { asOfSeq: 1 })
    assert.deepEqual([again.exportId, again.revision, again.bodySha256], [raExport.exportId, raExport.revision, raExport.bodySha256])
    assert.equal(again.body, raExport.body)
    const before = await exportsOf(store, ra.runId)
    const narrow = await exportV2(store.db, ra.runId, { asOfSeq: 1, rights: { licences: NO_CC_BY } })
    assert.notEqual(narrow.revision, raExport.revision)
    assert.equal(await exportsOf(store, ra.runId), before + 1)
    assert.equal((await exportV2(store.db, ra.runId, { asOfSeq: 1, rights: { licences: NO_CC_BY } })).revision, narrow.revision)
    const first = await exportV2(store.db, ra.runId, { asOfSeq: 1 })
    assert.deepEqual([first.exportId, first.body], [raExport.exportId, raExport.body], "the first options still return their own row after another's")
    assert.equal(await exportsOf(store, ra.runId), before + 1)
  })

  it("the readback dispatches on schema_revision: a 009 run's revision 1 and revision 2 read back each with its own builder", async () => {
    const s = await seed009Run(store.db)
    await lock(store.db, OWNER, s.runId, s.candidateId, decisionEntry(s, DECISION_POLICY_SHA256))
    const r1 = (await exportDossier(store.db, OWNER, s.runId, exportOptions({ asOfSeq: 1 })))!
    const r2 = (await exportDossier(store.db, OWNER, s.runId, v2Options({ asOfSeq: 1 })))!
    const [a, b] = [await readDossierExport(store.db, OWNER, s.runId, r1.revision), await readDossierExport(store.db, OWNER, s.runId, r2.revision)]
    assert.deepEqual([a!.schemaRevision, a!.dossier.schema_revision, b!.schemaRevision, b!.dossier.schema_revision], [1, 1, 2, 2])
    assert.deepEqual((b!.dossier as Obj).trial_searches, [])
    assert.deepEqual((b!.dossier as Obj).entries.map((e: Obj) => e.entry), (a!.dossier as Obj).entries.map((e: Obj) => e.entry))
  })
})

describe("rebuilt through a new connection with fetch throwing", () => {
  let dataDir: string
  before(() => void (dataDir = mkdtempSync(join(tmpdir(), "dossier-export-v2-"))))
  after(() => rmSync(dataDir, { recursive: true, force: true }))

  it("the readback, a re-export and loadDossierRecordsV2 + buildDossierV2 each equal the stored bytes", async () => {
    const first = await pgliteStore(dataDir)
    const seeded = await seedEvidence(first.db, { overlap: true, support: { entails: ["28724365"] }, contrary: { entails: ["34721377"] } })
    assert.ok(await startDossierRun(first.db, OWNER, seeded.runId, OPTIONS))
    await refreshReview(first.db, OWNER, seeded.runId, seeded.candidateId)
    const out = (await exportDossier(first.db, OWNER, seeded.runId, v2Options()))!
    const body = (await storedBody(first.pg, seeded.runId, out.revision))!.body as string
    await first.close()

    const calls = network.calls()
    const second = await pgliteStore(dataDir)
    try {
      assert.equal((await readDossierExport(second.db, OWNER, seeded.runId, out.revision))!.body, body)
      const again = (await exportDossier(second.db, OWNER, seeded.runId, v2Options()))!
      assert.deepEqual([again.revision, again.bodySha256], [out.revision, sha256(body)])
      const records = await loadDossierRecordsV2(second.db, OWNER, seeded.runId, { asOfSeq: 0, recordsAsOf: JSON.parse(body).records_as_of })
      assert.ok(records)
      assert.equal(buildDossierV2(records, { ...v2Options(), revision: out.revision }), body, "the pure builder over the reloaded records")
      assert.equal(await exportsOf(second, seeded.runId), 1)
    } finally {
      await second.close()
    }
    assert.equal(network.calls(), calls, "no fetch")
  })
})

describe("an edited body fails the readback (failure case 8), hash and counts recomputed", () => {
  async function exported() {
    const seeded = await seedEvidence(store.db, { support: { entails: ["28724365"] }, contrary: { entails: ["34721377"] } })
    assert.ok(await startDossierRun(store.db, OWNER, seeded.runId, OPTIONS))
    await refreshReview(store.db, OWNER, seeded.runId, seeded.candidateId)
    const out = (await exportDossier(store.db, OWNER, seeded.runId, v2Options()))!
    return { runId: seeded.runId, revision: out.revision }
  }
  const edits: [string, (b: Obj) => Obj][] = [
    ["an edge dropped", (b) => ({ ...b, edges: b.edges.slice(1), counts: { ...b.counts, edges: b.counts.edges - 1 } })],
    [
      "a passage dropped",
      (b) => {
        b.literature_traces[0].passages = b.literature_traces[0].passages.slice(1)
        return { ...b, counts: { ...b.counts, passages: b.counts.passages - 1 } }
      },
    ],
    ["a trace dropped", (b) => ({ ...b, literature_traces: b.literature_traces.slice(1), counts: { ...b.counts, literature_traces: b.counts.literature_traces - 1 } })],
    [
      "an edge's value changed",
      (b) => {
        b.edges[0].edge.value = 999
        return b
      },
    ],
    [
      "a passage's text changed",
      (b) => {
        b.literature_traces[0].passages[0].text += " crafted"
        return b
      },
    ],
    [
      "independent_observations changed",
      (b) => {
        b.candidates[0].support.independent_observations += 1
        return b
      },
    ],
  ]
  for (const [what, edit] of edits) {
    it(`${what}: the readback refuses`, async () => {
      const { runId, revision } = await exported()
      await readDossierExport(store.db, OWNER, runId, revision)
      await editBody(store.pg, runId, revision, edit)
      await assert.rejects(readDossierExport(store.db, OWNER, runId, revision), readbackRefuses)
    })
  }
})

describe("caps refuse over_cap with nothing written", () => {
  it(`trial searches: exactly ${16} export; the 17th refuses`, async () => {
    const ecs = [INTERFERON, TERI, PEG, THAL, MESAL]
    const { runId, ids } = await seedRun(store.db, ecs)
    const kinds = ["matched", "zero", "timeout", "study_cap"] as const
    for (const ec of ecs.slice(0, 4)) for (const k of kinds) await saveTrials(store.db, runId, ids[ec], trialCapture(drugOf(ec), k))
    assert.ok(await exportDossier(store.db, OWNER, runId, v2Options()), "16 searches export")
    await saveTrials(store.db, runId, ids[MESAL], trialCapture(drugOf(MESAL), "matched"))
    await assert.rejects(exportDossier(store.db, OWNER, runId, v2Options()), overCap(/trial_searches: 17 > 16/))
    assert.equal(await exportsOf(store, runId), 1)
  })

  it(`literature traces: exactly ${64} export; the 65th refuses`, { timeout: 120_000 }, async () => {
    const ecs = [INTERFERON, TERI, PEG, THAL, MESAL, "EC:00606", "EC:01262", "EC:00897", "EC:01090"]
    const { runId, ids } = await seedRun(store.db, ecs)
    const save = async (ec: string, i: number) => {
      const drug = drugOf(ec)
      await saveTrace(store.db, runId, ids[ec], { capture: await litCapture(`(${drug}) AND (crafted)`, null), text: `crafted claim ${i} about ${drug}`, drug })
    }
    for (const ec of ecs.slice(0, 8)) for (let i = 0; i < 8; i++) await save(ec, i)
    assert.ok(await exportDossier(store.db, OWNER, runId, v2Options()), "64 traces export")
    await save(ecs[8], 0)
    await assert.rejects(exportDossier(store.db, OWNER, runId, v2Options()), overCap(/literature_traces: 65 > 64/))
    assert.equal(await exportsOf(store, runId), 1)
  })

  it("a body over bytesMax: over_cap; bytesMax above 16 MiB or entriesMax above 100: invalid; nothing written", async () => {
    const before = await exportsOf(store, ra.runId)
    await assert.rejects(exportDossier(store.db, OWNER, ra.runId, v2Options({ asOfSeq: 1, bytesMax: 1000 })), overCap(/body/))
    await assert.rejects(exportDossier(store.db, OWNER, ra.runId, v2Options({ asOfSeq: 1, bytesMax: DOSSIER_EXPORT_V2_BYTES_MAX + 1 })), isKind("invalid"))
    await assert.rejects(exportDossier(store.db, OWNER, ra.runId, v2Options({ asOfSeq: 1, entriesMax: 101 })), isKind("invalid"))
    await assert.rejects(exportDossier(store.db, OWNER, ra.runId, v2Options({ asOfSeq: 1, ordering: "v1" })), isKind("invalid"))
    await assert.rejects(exportDossier(store.db, OWNER, ra.runId, v2Options({ asOfSeq: 1, schemaRevision: 3 })), isKind("unsupported_version"))
    assert.equal(await exportsOf(store, ra.runId), before)
  })

  it("an exact bytesMax exports", async () => {
    // bytes_max is in the body, so try the stored size at each digit count until it fits itself.
    const { runId } = await seedRun(store.db, [TERI])
    const size = (await exportV2(store.db, runId)).bodyBytes
    const shrink = size - (String(DOSSIER_EXPORT_V2_BYTES_MAX).length - String(size).length)
    const out = await exportV2(store.db, runId, { bytesMax: shrink })
    assert.equal(out.bodyBytes, shrink)
  })
})

describe("licences by source (failure case 12)", () => {
  it("a rights policy without PMC:CC BY omits every PMC:CC BY passage with the reason, keeping its licence, attribution, ids and edges", async () => {
    const narrow = await exportV2(store.db, ra.runId, { asOfSeq: 1, rights: { licences: NO_CC_BY } })
    const d = narrow.dossier
    const rows = await rowsOf(store.pg, "literature_traces", ra.runId)
    for (const t of d.literature_traces as Obj[]) {
      assert.deepEqual(t.passages, expectedPassages(rows.find((r) => r.id === t.trace_id)!.trace, NO_CC_BY))
      assert.deepEqual(t.trace, rows.find((r) => r.id === t.trace_id)!.trace, "the trace record itself is whole")
    }
    const all = (d.literature_traces as Obj[]).flatMap((t) => t.passages)
    assert.ok(all.length > 0)
    assert.deepEqual([d.counts.passages, d.counts.passages_omitted], [all.length, all.length])
    assert.deepEqual(d.edges.map((e: Obj) => e.edge_id), raExport.dossier.edges.map((e: Obj) => e.edge_id), "every edge still carried")
    assert.ok(!narrow.body.includes(passageText("28724365", 1)), "no omitted text anywhere in the body")
    assert.equal((await readDossierExport(store.db, OWNER, ra.runId, narrow.revision))!.body, narrow.body)
  })

  it("each passage carries its source's attribution (LICENCES_BY_SOURCE.pubmed_record), never another source's", () => {
    const all = (raExport.dossier.literature_traces as Obj[]).flatMap((t) => t.passages)
    assert.ok(all.length > 0)
    for (const p of all) assert.deepEqual([p.licence, p.attribution], ["PMC:CC BY", PUBMED_ATTRIBUTION])
  })

  it("a policy without the terms of a whole carried record (ClinicalTrials.gov, NLM) is restricted, nothing written", async () => {
    const before = await exportsOf(store, ra.runId)
    for (const lacking of ["ClinicalTrials.gov-terms-2023-01-31", "NLM-terms-2019-05-21"]) {
      await assert.rejects(exportDossier(store.db, OWNER, ra.runId, v2Options({ asOfSeq: 1, rights: { licences: ALL_LICENCES.filter((l) => l !== lacking) } })), isKind("restricted"))
    }
    assert.equal(await exportsOf(store, ra.runId), before)
  })
})

describe("the Gate B guard (I5)", () => {
  const held: [string, (r: Obj) => void][] = [
    ["a held-out MONDO id", (r) => void (r.disease.mondo_id = r.txgnn.node.member_mondo_ids[0] = HELD_OUT.case_id)],
    ["a calibration MONDO id", (r) => void (r.disease.mondo_id = r.txgnn.node.member_mondo_ids[0] = CALIBRATION.case_id)],
    ["a development disease whose PrimeKG node is in a held-out family", (r) => void (r.txgnn.node.node_id = (HELD_OUT.family_ids as string[])[0].slice("primekg:".length))],
  ]
  for (const [what, edit] of held) {
    it(`${what}: revision 2 refuses held_out_disease, nothing written`, async () => {
      const runId = await runWithResult(store.db, edit)
      await assert.rejects(exportDossier(store.db, OWNER, runId, v2Options()), guardRefuses)
      assert.equal(await exportsOf(store, runId), 0)
    })
  }
})

describe("revision 1 is unchanged", () => {
  it("a 009 run's revision 1 bytes are the 009 contract's, before and after this change; replay and readback answer them", async () => {
    const s = await seed009Run(store.db)
    const d = await lock(store.db, OWNER, s.runId, s.candidateId, decisionEntry(s, DECISION_POLICY_SHA256))
    await outcome(store.db, OWNER, s.runId, d!.entryId, outcomeEntry(s))
    const o = exportOptions({ asOfSeq: 2 })
    const out = (await exportDossier(store.db, OWNER, s.runId, o))!
    const want = canonical(await expectedDossier(store.pg, s.runId, { ...o, revision: out.revision }))
    const row = (await storedBody(store.pg, s.runId, out.revision))!
    assert.deepEqual([row.body, row.schema_revision], [want, 1])
    assert.equal((await readDossierExport(store.db, OWNER, s.runId, out.revision))!.body, want)
    assert.equal((await exportDossier(store.db, OWNER, s.runId, o))!.exportId, out.exportId)
  })

  const holds: [string, RegExp, (runId: string, ids: Record<string, string>) => Promise<unknown>][] = [
    ["a trial search", /trial_searches/, (runId, ids) => saveTrials(store.db, runId, ids[TERI], trialCapture(drugOf(TERI), "matched"))],
    ["a literature trace", /literature_traces/, (runId, ids) => saveSpecTrace(store.db, runId, ids[TERI], TERI, "support", {})],
    [
      "a dossier run with a review and edges",
      /dossier_runs/,
      async (runId, ids) => {
        await startDossierRun(store.db, OWNER, runId, OPTIONS)
        await refreshReview(store.db, OWNER, runId, ids[TERI])
      },
    ],
  ]
  for (const [what, names, add] of holds) {
    it(`revision 1 still refuses a run holding ${what}: unsupported_version, nothing written; revision 2 exports it`, async () => {
      const { runId, ids } = await seedRun(store.db, [TERI])
      await add(runId, ids)
      await assert.rejects(exportDossier(store.db, OWNER, runId, exportOptions()), (e) => isKind("unsupported_version")(e) && (assert.match((e as Error).message, names), true))
      assert.equal(await exportsOf(store, runId), 0)
      assert.ok(await exportDossier(store.db, OWNER, runId, v2Options()))
    })
  }
})

// ---------- review round: races (m1, conflict between reads), transfer contexts (C-F3), revision 1 bytes (case 8) ----------

describe("review round: records saved during an export (neon-http stand-in)", () => {
  let n: Store
  before(async () => void (n = await neonStore()))
  after(() => n.close())

  it("m1: a transfer committed between the loads and the insert, dated within records_as_of: conflict, no row; a retry carries it", async () => {
    const { runId, candidateId } = await udcaRun(n.db)
    const ev = await donorEvidence(n.db, runId, candidateId!)
    assert.ok(await startDossierRun(n.db, OWNER, runId, OPTIONS))
    await refreshReview(n.db, OWNER, runId, candidateId!)
    const design = await donorDesign(n.db, runId, candidateId!, ev.traceIds)
    let sneaked: string | null = null
    n.hook!.before = async (sql) => {
      if (sneaked !== null || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
      const t = await saveTransfer(n.db, OWNER, runId, { candidateId, comparison: comparison(P932), choice: choiceOf(1, [UDCA]), transfer: investigateInput(design) } as never)
      sneaked = t!.transferId
      await withUserTriggersOff(n.pg, "analogue_transfers", `UPDATE analogue_transfers SET created_at = (SELECT min(created_at) FROM candidate_hypotheses WHERE run_id = $1) WHERE id = $2`, [runId, sneaked])
    }
    try {
      await assert.rejects(exportDossier(n.db, OWNER, runId, v2Options()), isKind("conflict"))
    } finally {
      n.hook!.before = null
    }
    assert.ok(sneaked, "setup: the transfer was saved between the loads and the insert")
    assert.equal(await exportsOf(n, runId), 0, "nothing written")
    const retry = (await exportDossier(n.db, OWNER, runId, v2Options()))!
    assert.ok((await storedBody(n.pg, runId, retry.revision))!.body.includes(sneaked))
  })

  it("a candidate, the dossier run and the candidate's review saved between the export's reads: conflict (never an assert), no row; a retry carries them", async () => {
    const { runId, ids } = await seedRun(n.db, [TERI])
    let review: string | null = null
    n.hook!.before = async (sql) => {
      // Before the dossier run read (the statement selecting its stored sha256), after the candidate read.
      if (review !== null || !/dossier_run_sha256/.test(sql)) return
      const { saveRecordedCandidate } = await import("../lib/candidate-records")
      const { recordedInput } = await import("./_dossier-010c")
      const saved = (await saveRecordedCandidate(n.db, OWNER, runId, { ...recordedInput(), pick: { list: "candidates", drugEcId: THAL } } as never))!
      assert.ok(await startDossierRun(n.db, OWNER, runId, OPTIONS))
      review = (await refreshReview(n.db, OWNER, runId, saved.candidateId))!.reviewId
    }
    try {
      await assert.rejects(exportDossier(n.db, OWNER, runId, v2Options()), isKind("conflict"))
    } finally {
      n.hook!.before = null
    }
    assert.ok(review, "setup: saved between the candidate read and the dossier run read")
    assert.equal(await exportsOf(n, runId), 0, "nothing written")
    const retry = (await exportDossier(n.db, OWNER, runId, v2Options()))!
    const body = JSON.parse((await storedBody(n.pg, runId, retry.revision))!.body)
    assert.ok(body.dossier_reviews.some((r: Obj) => r.review_id === review))
    assert.ok(body.candidates.some((c: Obj) => c.candidate_id !== ids[TERI]))
  })
})

describe("review round: transfer contexts under the rights policy (C-F3)", () => {
  it("without PMC:CC BY, the contexts quoting a passage are omitted with the licence reason; with full rights the stored transfer verbatim", async () => {
    const w = await donorWorld(store.db)
    const [row] = await rowsOf(store.pg, "analogue_transfers", w.runId)
    const full = await exportV2(store.db, w.runId)
    assert.deepEqual([full.dossier.transfers[0].transfer, full.dossier.transfers[0].omitted], [row.transfer, []])
    const narrow = await exportV2(store.db, w.runId, { rights: { licences: NO_CC_BY } })
    const item = narrow.dossier.transfers[0]
    for (const quoted of [SUPPORT.population, SUPPORT.endpoint, COUNTER.population, COUNTER.endpoint]) assert.ok(!narrow.body.includes(quoted), `no quoted text: ${quoted}`)
    const reason = "licence_not_in_rights_policy: PMC:CC BY"
    for (const side of ["support", "counter"]) {
      assert.equal(item.transfer[side].context.population, null)
      assert.deepEqual(item.transfer[side].context.endpoint, { state: "not_reported", reason })
    }
    assert.deepEqual(
      (item.omitted as Obj[]).map((o) => [o.path.join("."), o.reason]).sort(),
      ["counter.context.endpoint", "counter.context.population", "support.context.endpoint", "support.context.population"].map((p) => [p, reason])
    )
    assert.equal(item.transfer_sha256, row.transfer_sha256, "the stored transfer's hash")
    assert.equal((await readDossierExport(store.db, OWNER, w.runId, narrow.revision))!.body, narrow.body)
  })
})

describe("revision 1 bytes recorded before 010c4 (failure case 8)", () => {
  const FIXTURES = new URL("./fixtures/", import.meta.url)
  // Recorded with the code at c1174ab (before 010c4): the 009 seeded run (decision, outcome, correction) exported as
  // revision 1 at as_of_seq 3, rights CC0-1.0; the body, and the run's stored rows (artifact content from the fixtures).
  const BODY = readFileSync(new URL("dossier-export-rev1-009.recorded.json", FIXTURES), "utf8")
  const RECORD = JSON.parse(readFileSync(new URL("dossier-export-rev1-009.rows.recorded.json", FIXTURES), "utf8")) as Obj
  const ORDER = ["runs", "run_manifests", "candidate_hypotheses", "claim_records", "evidence_records", "dossier_entries", "dossier_exports"]

  /** A fresh database holding the recorded run's rows as stored (with or without its stored export row). */
  async function restored(withExport: boolean): Promise<Store> {
    const s = await pgliteStore()
    for (const a of RECORD.rows.evidence_artifacts as Obj[]) {
      const content = [ARAVA_RAW, AUBAGIO_RAW].find((b) => sha256(b) === a.sha256)
      assert.ok(content, `artifact ${a.sha256} is a recorded fixture`)
      await s.pg.query(`INSERT INTO evidence_artifacts (sha256, bytes, media_type, content, created_at) VALUES ($1, $2, $3, $4, $5)`, [a.sha256, a.bytes, a.media_type, content, a.created_at])
    }
    for (const table of ORDER) {
      if (table === "dossier_exports" && !withExport) continue
      await withUserTriggersOff(s.pg, table, `INSERT INTO ${table} OVERRIDING SYSTEM VALUE SELECT * FROM json_populate_recordset(NULL::${table}, $1::json)`, [JSON.stringify(RECORD.rows[table])])
    }
    return s
  }

  it("the stored body reads back byte for byte, and an export at the same pins returns it", async () => {
    const s = await restored(true)
    try {
      const o = exportOptions({ asOfSeq: 3, rights: { licences: ["CC0-1.0"] } })
      assert.equal((await readDossierExport(s.db, OWNER, RECORD.run_id, 1))!.body, BODY)
      const again = (await exportDossier(s.db, OWNER, RECORD.run_id, o))!
      assert.deepEqual([again.exportId, again.revision, again.bodySha256], [RECORD.export.exportId, 1, sha256(BODY)])
    } finally {
      await s.close()
    }
  })

  it("the same stored records exported now as revision 1 give the recorded bytes", async () => {
    const s = await restored(false)
    try {
      const o = exportOptions({ asOfSeq: 3, rights: { licences: ["CC0-1.0"] } })
      const out = (await exportDossier(s.db, OWNER, RECORD.run_id, o))!
      assert.equal(out.revision, 1)
      assert.equal((await storedBody(s.pg, RECORD.run_id, 1))!.body, BODY)
    } finally {
      await s.close()
    }
  })
})
