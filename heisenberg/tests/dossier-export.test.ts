// 009: one canonical, immutable, byte-reproducible JSON export of a run's stored records (lib/dossier-export.ts),
// the evidence pointer, writeExportFile and the independent readback (scripts/readback-009.ts). Written from the
// slice contract (docs/rolling-wave/heisenberg/slices/009-canonical-dossier-export.md, with the interface's
// Amendment 1) by an independent author: every expected body is built here from the stored rows (tests/_dossier.ts
// expectedDossier), never taken from the code under test. PGlite and the neon-http stand-in. Failure cases (1)
// interrupted export, (2) overwrite, (3) dangling on the stored side, (4) restricted, (5) oversized, (6) replay
// and immutability, (8) authorization, (9) versions, (10) report mode; invariants I1–I7 on the read side.

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import {
  DOSSIER_EXPORT_BYTES_MAX,
  DOSSIER_SCHEMA_REVISION,
  type ExportOptions,
  exportDossier,
  getEvidencePointer,
  readDossierExport,
  writeExportFile,
} from "../lib/dossier-export"
import { REDISTRIBUTABLE_LICENCES, saveClaim } from "../lib/evidence-records"
import { createRun, deleteRun } from "../lib/runs"
import { readback } from "../scripts/readback-009"
import {
  ARAVA_LABEL,
  AUBAGIO_LABEL,
  CANDIDATE_FIXTURE,
  CLAIMS,
  NOT_EXPORTED,
  OUTCOME,
  OWNER,
  OTHER,
  type NetworkBlock,
  type Obj,
  STORES,
  type Seeded,
  type Store,
  aravaClaim,
  assertsWith,
  at,
  blockNetwork,
  canonical,
  correction,
  correctionEntry,
  decisionEntry,
  dossierRows,
  editBody,
  editEntry,
  editExport,
  expectedDossier,
  exportCount,
  isKind,
  lock,
  outcome,
  outcomeEntry,
  pgliteStore,
  reset,
  saveCandidate,
  scalar,
  saveOk,
  seedRun,
  sha256,
  storedBody,
  unverifiedClaim,
  utf8Bytes,
  violates,
  withUserTriggersOff,
  exportOptions,
} from "./_dossier"

const decision = (s: Seeded) => decisionEntry(s, DECISION_POLICY_SHA256)
const ex = (s: Store, seeded: Seeded, o: ExportOptions, owner = OWNER) => exportDossier(s.db, owner, seeded.runId, o)
const MICROS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/

let network: NetworkBlock
before(() => void (network = blockNetwork()))
after(() => {
  network.restore()
  assert.equal(network.calls(), 0, "report mode: export, readback and pointer make no fetch in the whole file")
})

/** The export's result and the stored row agree with the body built here from the stored rows. */
async function assertRevision(s: Store, seeded: Seeded, got: Obj | null, o: ExportOptions, revision: number, recordsAsOf?: string | null) {
  assert.ok(got, "the export is the caller's")
  const want = canonical(await expectedDossier(s.pg, seeded.runId, { ...o, revision, recordsAsOf }))
  const row = await storedBody(s.pg, seeded.runId, revision)
  assert.ok(row, `revision ${revision} is stored`)
  assert.equal(row.body, want, `revision ${revision}: the stored body is the canonical export of the stored records`)
  assert.deepEqual(
    [got.exportId, got.revision, got.asOfSeq, got.bodySha256, got.bodyBytes],
    [row.id, revision, o.asOfSeq, sha256(want), utf8Bytes(want)]
  )
  assert.deepEqual([row.body_sha256, row.body_bytes, row.as_of_seq, row.schema_revision], [sha256(want), utf8Bytes(want), o.asOfSeq, 1])
  assert.equal(got.recordsAsOf, JSON.parse(want).records_as_of)
  const read = await readDossierExport(s.db, OWNER, seeded.runId, revision)
  assert.ok(read)
  assert.equal(read.body, want, "readback answers the stored bytes")
  assert.deepEqual(read.dossier, JSON.parse(want))
  assert.deepEqual(
    [read.exportId, read.revision, read.asOfSeq, read.schemaRevision, read.bodySha256, read.bodyBytes, read.recordsAsOf],
    [row.id, revision, o.asOfSeq, 1, sha256(want), utf8Bytes(want), JSON.parse(want).records_as_of]
  )
  return want
}

describe("pinned constants", () => {
  it("has the contract's export cap and schema revision", () => {
    assert.deepEqual([DOSSIER_EXPORT_BYTES_MAX, DOSSIER_SCHEMA_REVISION], [1024 * 1024, 1])
    assert.deepEqual([...REDISTRIBUTABLE_LICENCES], ["CC0-1.0", "ClinicalTrials.gov-terms-2023-01-31", "NLM-terms-2019-05-21", "PMC:CC BY", "PMC:CC0"])
  })
})

for (const [driver, open] of STORES) {
  describe(`(6) replay and immutability through ${driver}`, () => {
    let s: Store
    let seeded: Seeded
    before(async () => void (s = await open()))
    after(() => s.close())
    beforeEach(async () => {
      await reset(s.pg)
      seeded = await seedRun(s.db)
    })

    it("export twice, append the outcome, then the correction: revisions 1, 2, 3, earlier bytes never change", async () => {
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const o1 = exportOptions({ asOfSeq: 1 })
      const first = await ex(s, seeded, o1)
      const rev1 = await assertRevision(s, seeded, first, o1, 1)
      const body1 = JSON.parse(rev1)
      assert.deepEqual(body1.counts, { candidates: 3, claims: 3, evidence: 5, entries: 1, omitted: 0 })
      assert.deepEqual(body1.not_exported, NOT_EXPORTED)
      assert.equal(body1.manifests.length, 1)
      assert.deepEqual(body1.candidates.map((c: Obj) => c.list), ["candidates", "excluded", "known_controls"])
      assert.deepEqual(body1.entries[0].timing, null, "timing is null for a decision")
      assert.match(body1.entries[0].recorded_at, MICROS)

      assert.deepEqual(await ex(s, seeded, o1), first, "the same export again: the same revision")
      assert.equal(await exportCount(s.pg), 1)

      const o = await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
      assert.deepEqual(await ex(s, seeded, o1), first, "the old as_of_seq after the outcome: revision 1, byte-identical")
      assert.equal((await storedBody(s.pg, seeded.runId, 1))!.body, rev1)
      assert.ok(!rev1.includes(o!.entryId), "an entry with seq > as_of_seq never appears in that revision")

      const o2 = exportOptions({ asOfSeq: 2 })
      const rev2 = await assertRevision(s, seeded, await ex(s, seeded, o2), o2, 2)
      const outcomeItem = JSON.parse(rev2).entries[1]
      assert.deepEqual([outcomeItem.entry_id, outcomeItem.kind, outcomeItem.refers_to, outcomeItem.timing], [o!.entryId, "outcome", d!.entryId, "before_lock"])

      await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
      const o3 = exportOptions({ asOfSeq: 3 })
      const rev3 = await assertRevision(s, seeded, await ex(s, seeded, o3), o3, 3)
      assert.equal(canonical(JSON.parse(rev3).entries[0]), canonical(body1.entries[0]), "the prediction's entry is unchanged")
      assert.equal((await readDossierExport(s.db, OWNER, seeded.runId, 1))!.body, rev1)
      assert.equal((await readDossierExport(s.db, OWNER, seeded.runId, 2))!.body, rev2)
      assert.deepEqual(JSON.parse(rev3).counts.entries, 3)
      assert.equal(await exportCount(s.pg), 3)
      assert.equal((await ex(s, seeded, o2))!.revision, 2, "as_of 2 still answers revision 2")
    })

    it("a run with no entries exports at as_of_seq 0", async () => {
      const o0 = exportOptions({ asOfSeq: 0 })
      const body = JSON.parse(await assertRevision(s, seeded, await ex(s, seeded, o0), o0, 1))
      assert.deepEqual([body.entries, body.counts.entries], [[], 0])
    })

    it("a claim saved after revision 1 without a new entry: the export at head is a new revision; revision 1 is unchanged", async () => {
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const o1 = exportOptions({ asOfSeq: 1 })
      const rev1 = await assertRevision(s, seeded, await ex(s, seeded, o1), o1, 1)
      const recordsAsOf1 = JSON.parse(rev1).records_as_of
      const late = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim saved after revision 1"))
      const rev2 = await assertRevision(s, seeded, await ex(s, seeded, o1), o1, 2)
      assert.ok(rev2.includes(late.claimId) && !rev1.includes(late.claimId))
      assert.ok(JSON.parse(rev2).records_as_of > recordsAsOf1)
      assert.deepEqual((await ex(s, seeded, o1))!.revision, 2, "the same records again: revision 2")
      const read1 = await readDossierExport(s.db, OWNER, seeded.runId, 1)
      assert.equal(read1!.body, rev1, "revision 1 rebuilds with its own records_as_of")
      assert.equal(read1!.recordsAsOf, recordsAsOf1)
    })

    it("as_of_seq below the head returns the latest revision with it", async () => {
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const o1 = exportOptions({ asOfSeq: 1 })
      await ex(s, seeded, o1)
      await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "late claim"))
      const second = await ex(s, seeded, o1)
      assert.equal(second!.revision, 2)
      await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
      assert.deepEqual(await ex(s, seeded, o1), second)
      assert.equal(await exportCount(s.pg), 2)
    })

    it("refuses as_of_seq above the head, or below it without a revision for these options (invalid, nothing written)", async () => {
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      await assert.rejects(ex(s, seeded, exportOptions({ asOfSeq: 2 })), isKind("invalid"))
      await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
      await assert.rejects(ex(s, seeded, exportOptions({ asOfSeq: 1 })), isKind("invalid"), "no revision at as_of 1 yet")
      await ex(s, seeded, exportOptions({ asOfSeq: 2 }))
      await assert.rejects(ex(s, seeded, exportOptions({ asOfSeq: 1, rights: { licences: [] } })), isKind("invalid"), "other options at an old as_of")
      assert.equal(await exportCount(s.pg), 1)
    })

    it("(1) interrupted before the insert: no row; a retry gives revision 1 with the expected bytes", async () => {
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const o1 = exportOptions({ asOfSeq: 1 })
      if (s.hook) {
        s.hook.before = (sql) => {
          if (/insert\s+into\s+"?dossier_exports/i.test(sql)) throw new Error("the process stopped before the insert")
        }
      } else {
        await s.pg.exec(`CREATE FUNCTION abort_export() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'aborted by test'; END $$;
          CREATE TRIGGER abort_export BEFORE INSERT ON dossier_exports FOR EACH ROW EXECUTE FUNCTION abort_export();`)
      }
      try {
        await assert.rejects(ex(s, seeded, o1))
        assert.equal(await exportCount(s.pg), 0)
      } finally {
        if (s.hook) s.hook.before = null
        else await s.pg.exec(`DROP TRIGGER abort_export ON dossier_exports; DROP FUNCTION abort_export();`)
      }
      await assertRevision(s, seeded, await ex(s, seeded, o1), o1, 1)
    })

    it("(1) interrupted after the insert commits: a retry returns the same revision, no second one", async () => {
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const o1 = exportOptions({ asOfSeq: 1 })
      let inserted = false
      if (s.hook) {
        s.hook.before = (sql) => {
          if (inserted) throw new Error("the response was lost after the insert committed")
          if (/insert\s+into\s+"?dossier_exports/i.test(sql)) inserted = true
        }
      }
      try {
        await ex(s, seeded, o1).catch(() => null) // the caller never sees the answer
      } finally {
        if (s.hook) s.hook.before = null
      }
      if (s.hook) assert.ok(inserted, "the insert was sent")
      assert.equal(await exportCount(s.pg), 1, "the insert committed")
      const committed = await storedBody(s.pg, seeded.runId, 1)
      const retry = await ex(s, seeded, o1)
      assert.equal(retry!.exportId, committed!.id)
      await assertRevision(s, seeded, retry, o1, 1)
      assert.equal(await exportCount(s.pg), 1)
    })

    it("reads the run's records in a fixed number of statements, however many candidates it holds", async () => {
      if (!s.counter) return
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const small = await seedRun(s.db, OWNER)
      const count = async (runId: string, asOfSeq: number) => {
        s.counter!.calls = 0
        await exportDossier(s.db, OWNER, runId, exportOptions({ asOfSeq }))
        const exportCalls = s.counter!.calls
        s.counter!.calls = 0
        await readDossierExport(s.db, OWNER, runId, 1)
        return [exportCalls, s.counter!.calls]
      }
      const big = await count(seeded.runId, 1)
      for (let i = 0; i < 4; i++) await saveOk(s.db, OWNER, small.runId, unverifiedClaim(small.controlId, `extra ${i}`))
      assert.deepEqual(await count(small.runId, 0), big)
      assert.ok(big[0] <= 8 && big[1] <= 8, `export ${big[0]}, read ${big[1]} statements`)
    })

    it("(8) another user's run, a missing run or a non-UUID id: null, nothing written", async () => {
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      await ex(s, seeded, exportOptions({ asOfSeq: 1 }))
      const evidenceId = seeded.linked.evidenceIds[0]
      const rights = { licences: ["CC0-1.0"] }
      assert.equal(await exportDossier(s.db, OTHER, seeded.runId, exportOptions({ asOfSeq: 1 })), null)
      assert.equal(await readDossierExport(s.db, OTHER, seeded.runId, 1), null)
      assert.equal(await getEvidencePointer(s.db, OTHER, seeded.runId, evidenceId, rights), null)
      for (const run of [randomUUID(), "not-a-uuid"]) {
        assert.equal(await exportDossier(s.db, OWNER, run, exportOptions({ asOfSeq: 0 })), null)
        assert.equal(await readDossierExport(s.db, OWNER, run, 1), null)
        assert.equal(await getEvidencePointer(s.db, OWNER, run, evidenceId, rights), null)
      }
      assert.equal(await getEvidencePointer(s.db, OWNER, seeded.runId, "not-a-uuid", rights), null)
      assert.equal(await getEvidencePointer(s.db, OWNER, seeded.runId, randomUUID(), rights), null)
      const other = await seedRun(s.db, OWNER)
      assert.equal(await getEvidencePointer(s.db, OWNER, seeded.runId, other.linked.evidenceIds[0], rights), null, "evidence of the caller's other run")
      assert.equal(await readDossierExport(s.db, OWNER, seeded.runId, 2), null, "a revision that does not exist")
      assert.equal(await exportCount(s.pg), 1)
    })

    it("(T8) an empty run exported twice at asOfSeq 0: the same export, one row, records_as_of null", async () => {
      const empty = await createRun(s.db, OWNER, "lupus")
      const a = await exportDossier(s.db, OWNER, empty, exportOptions({ asOfSeq: 0 }))
      const b = await exportDossier(s.db, OWNER, empty, exportOptions({ asOfSeq: 0 }))
      assert.ok(a && b)
      assert.deepEqual(b, a)
      assert.equal(a.recordsAsOf, null)
      assert.equal(await scalar(s.pg, `SELECT count(*)::int AS n FROM dossier_exports WHERE run_id = $1`, [empty]), 1)
      const body = (await readDossierExport(s.db, OWNER, empty, 1))!.dossier as Obj
      assert.deepEqual([body.records_as_of, body.counts], [null, { candidates: 0, claims: 0, evidence: 0, entries: 0, omitted: 0 }])
    })

    it("(T11) upper-case run and evidence ids: the same export id, bytes and pointer; the body's run_id is lower case", async () => {
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const upper = seeded.runId.toUpperCase()
      const first = await exportDossier(s.db, OWNER, upper, exportOptions({ asOfSeq: 1 }))
      assert.ok(first)
      const lower = await ex(s, seeded, exportOptions({ asOfSeq: 1 }))
      assert.deepEqual(lower, first)
      const a = await readDossierExport(s.db, OWNER, upper, 1)
      const b = await readDossierExport(s.db, OWNER, seeded.runId, 1)
      assert.equal(a!.body, b!.body)
      assert.equal(a!.exportId, first.exportId)
      assert.equal((a!.dossier as Obj).run.run_id, seeded.runId.toLowerCase())
      const evidenceId = seeded.linked.evidenceIds[0]
      const rights = { licences: ["CC0-1.0"] }
      const p = await getEvidencePointer(s.db, OWNER, upper, evidenceId.toUpperCase(), rights)
      assert.deepEqual(p, await getEvidencePointer(s.db, OWNER, seeded.runId, evidenceId, rights))
      assert.equal(p!.evidenceId, evidenceId.toLowerCase())
      assert.equal(await exportCount(s.pg), 1)
    })

    it("(T2, C2) a claim committed between the loads and the insert, dated within records_as_of: conflict, no row; a retry exports it", async () => {
      if (!s.hook) return
      await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      let sneaked: string | null = null
      s.hook.before = async (sql) => {
        if (sneaked !== null || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
        // Inside the hook the stand-in sends statements straight to Postgres (no recursion).
        sneaked = (await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim committed during the export"))).claimId
        await s.pg.query(`UPDATE claim_records SET created_at = (SELECT min(created_at) FROM claim_records WHERE run_id = $1) WHERE id = $2`, [seeded.runId, sneaked])
      }
      try {
        await assert.rejects(ex(s, seeded, exportOptions({ asOfSeq: 1 })), isKind("conflict"))
      } finally {
        s.hook.before = null
      }
      assert.ok(sneaked, "the claim was saved between the loads and the insert")
      assert.equal(await exportCount(s.pg), 0)
      const o1 = exportOptions({ asOfSeq: 1 })
      const body = await assertRevision(s, seeded, await ex(s, seeded, o1), o1, 1)
      assert.ok(body.includes(sneaked))
    })

    it("(Amendment 5, decided) a manifest no candidate uses, saved before the export, is carried; counts as the contract says", async () => {
      const m = (await s.pg.query<Obj>(`SELECT manifest FROM run_manifests WHERE run_id = $1`, [seeded.runId])).rows[0]
      const unused = { ...m.manifest, job_id: "a-job-whose-rows-were-none" }
      const id = (
        await s.pg.query<{ id: string }>(`INSERT INTO run_manifests (run_id, manifest, manifest_sha256) VALUES ($1, $2::jsonb, $3) RETURNING id`, [
          seeded.runId,
          JSON.stringify(unused),
          sha256(canonical(unused)),
        ])
      ).rows[0].id
      const o0 = exportOptions({ asOfSeq: 0 })
      const body = JSON.parse(await assertRevision(s, seeded, await ex(s, seeded, o0), o0, 1))
      assert.equal(body.manifests.length, 2)
      const carried = body.manifests.find((x: Obj) => x.manifest_id === id)
      assert.ok(carried, "the unused manifest is in the revision")
      assert.deepEqual([carried.manifest_sha256, canonical(carried.manifest)], [sha256(canonical(unused)), canonical(unused)])
      assert.ok(body.candidates.every((c: Obj) => c.manifest_id !== id))
      assert.deepEqual(body.counts, { candidates: 3, claims: 3, evidence: 5, entries: 0, omitted: 0 })
      assert.equal((await ex(s, seeded, o0))!.revision, 1, "a repeat returns the same revision")
      assert.equal(await exportCount(s.pg), 1)
    })

    it("(Amendment 5d, C2) a late CANDIDATE committed between the loads and the insert, dated within records_as_of: conflict, no row", async () => {
      if (!s.hook) return
      const runId = await createRun(s.db, OWNER, "rheumatoid arthritis")
      for (const list of ["candidates", "known_controls"] as const) {
        await saveCandidate(s.db, OWNER, runId, { list, drugEcId: CANDIDATE_FIXTURE.result[list][0].drug_ec_id })
      }
      let late: string | null = null
      s.hook.before = async (sql) => {
        if (late !== null || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
        late = await saveCandidate(s.db, OWNER, runId, { list: "excluded", drugEcId: CANDIDATE_FIXTURE.result.excluded[0].drug_ec_id })
        await s.pg.query(`UPDATE candidate_hypotheses SET created_at = (SELECT min(created_at) FROM candidate_hypotheses WHERE run_id = $1) WHERE id = $2`, [runId, late])
      }
      try {
        await assert.rejects(exportDossier(s.db, OWNER, runId, exportOptions({ asOfSeq: 0 })), isKind("conflict"))
      } finally {
        s.hook.before = null
      }
      assert.ok(late, "the candidate was saved between the loads and the insert")
      assert.equal(await scalar(s.pg, `SELECT count(*)::int AS n FROM run_manifests WHERE run_id = $1`, [runId]), 1, "the same manifest: only the candidate is late")
      assert.equal(await exportCount(s.pg), 0)
    })

    it("(Amendment 5d, C2) a late MANIFEST committed between the loads and the insert, dated within records_as_of: conflict, no row", async () => {
      if (!s.hook) return
      const runId = await createRun(s.db, OWNER, "rheumatoid arthritis")
      await saveCandidate(s.db, OWNER, runId, { list: "candidates", drugEcId: CANDIDATE_FIXTURE.result.candidates[0].drug_ec_id })
      let inserted = false
      s.hook.before = async (sql) => {
        if (inserted || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
        inserted = true
        const m = (await s.pg.query<Obj>(`SELECT manifest, created_at FROM run_manifests WHERE run_id = $1`, [runId])).rows[0]
        const manifest = { ...m.manifest, job_id: "a-second-job" }
        await s.pg.query(`INSERT INTO run_manifests (run_id, manifest, manifest_sha256, created_at) VALUES ($1, $2::jsonb, $3, $4)`, [
          runId,
          JSON.stringify(manifest),
          sha256(canonical(manifest)),
          m.created_at,
        ])
      }
      try {
        await assert.rejects(exportDossier(s.db, OWNER, runId, exportOptions({ asOfSeq: 0 })), isKind("conflict"))
      } finally {
        s.hook.before = null
      }
      assert.ok(inserted)
      assert.equal(await scalar(s.pg, `SELECT count(*)::int AS n FROM candidate_hypotheses WHERE run_id = $1`, [runId]), 1, "only the manifest is late")
      assert.equal(await exportCount(s.pg), 0)
    })

    for (const [what, competing, same] of [
      ["other options", exportOptions({ asOfSeq: 1, entriesMax: 50 }), false],
      ["the same options", exportOptions({ asOfSeq: 1 }), true],
    ] as const) {
      it(`(T7) a competing export with ${what} commits before this one's insert: ${same ? "the same export" : "conflict, one row"}`, async () => {
        if (!s.hook) return
        await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
        let theirs: Obj | null | undefined
        s.hook.before = async (sql) => {
          if (theirs !== undefined || !/insert\s+into\s+"?dossier_exports/i.test(sql)) return
          theirs = await ex(s, seeded, competing)
        }
        let mine: unknown
        try {
          mine = await ex(s, seeded, exportOptions({ asOfSeq: 1 })).catch((e: unknown) => e)
        } finally {
          s.hook.before = null
        }
        assert.ok(theirs, "the competing export committed")
        assert.equal(theirs.revision, 1)
        assert.equal(await exportCount(s.pg), 1)
        if (same) assert.equal((mine as Obj).exportId, theirs.exportId)
        else isKind("conflict")(mine)
      })
    }
  })
}

describe("(6) reopened through a new database connection on the same files", () => {
  let dataDir: string
  before(() => void (dataDir = mkdtempSync(join(tmpdir(), "dossier-export-"))))
  after(() => rmSync(dataDir, { recursive: true, force: true }))

  it("reads the same bytes, re-exports the same revisions, and the readback script agrees", async () => {
    const first = await pgliteStore(dataDir)
    const seeded = await seedRun(first.db)
    const d = await lock(first.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
    await ex(first, seeded, exportOptions({ asOfSeq: 1 }))
    await outcome(first.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
    await ex(first, seeded, exportOptions({ asOfSeq: 2 }))
    await correction(first.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
    await ex(first, seeded, exportOptions({ asOfSeq: 3 }))
    const bodies = [1, 2, 3].map(async (r) => (await storedBody(first.pg, seeded.runId, r))!.body)
    const before = await Promise.all(bodies)
    await first.close()

    const second = await pgliteStore(dataDir)
    try {
      for (const [n, body] of before.entries()) {
        assert.equal((await readDossierExport(second.db, OWNER, seeded.runId, n + 1))!.body, body)
        const again = await ex(second, seeded, exportOptions({ asOfSeq: n + 1 }))
        assert.deepEqual([again!.revision, again!.bodySha256], [n + 1, sha256(body)])
      }
      assert.equal(await exportCount(second.pg), 3)
    } finally {
      await second.close()
    }

    assert.deepEqual(await readback(dataDir, OWNER, seeded.runId), [])
    const script = fileURLToPath(new URL("../scripts/readback-009.ts", import.meta.url))
    const cwd = fileURLToPath(new URL("..", import.meta.url))
    const ok = spawnSync(process.execPath, ["--import", "tsx", script, dataDir, OWNER, seeded.runId], { cwd, encoding: "utf8" })
    assert.equal(ok.status, 0, ok.stderr)

    const third = await pgliteStore(dataDir)
    await editBody(third.pg, seeded.runId, 2, (b) => ({ ...b, run: { ...b.run, disease: "lupus" } }))
    await third.close()
    assert.ok((await readback(dataDir, OWNER, seeded.runId)).some((p) => p.startsWith("revision 2")))
    const bad = spawnSync(process.execPath, ["--import", "tsx", script, dataDir, OWNER, seeded.runId], { cwd, encoding: "utf8" })
    assert.notEqual(bad.status, 0)
    const wrongOwner = spawnSync(process.execPath, ["--import", "tsx", script, dataDir, OTHER, seeded.runId], { cwd, encoding: "utf8" })
    assert.notEqual(wrongOwner.status, 0)
  })
})

describe("options, caps and versions (PGlite)", () => {
  let s: Store
  let seeded: Seeded
  before(async () => void (s = await pgliteStore()))
  after(() => s.close())
  beforeEach(async () => {
    await reset(s.pg)
    seeded = await seedRun(s.db)
    const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
    await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
    await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
  })
  const head = (over: Partial<ExportOptions>) => exportOptions({ asOfSeq: 3, ...over })

  const invalid: [string, Partial<ExportOptions> | Obj][] = [
    ["ordering v2", { ordering: "v2" }],
    ["a licence outside REDISTRIBUTABLE_LICENCES (an export cannot widen the allowlist)", { rights: { licences: ["CC-BY-4.0"] } }],
    ["a licence outside the allowlist next to an allowed one", { rights: { licences: ["CC-BY-NC-4.0", "CC0-1.0"] } }],
    ["a duplicated licence", { rights: { licences: ["CC0-1.0", "CC0-1.0"] } }],
    ["bytesMax 0", { bytesMax: 0 }],
    ["bytesMax over 1 MiB", { bytesMax: DOSSIER_EXPORT_BYTES_MAX + 1 }],
    ["bytesMax not an integer", { bytesMax: 1000.5 }],
    ["entriesMax -1", { entriesMax: -1 }],
    ["entriesMax 101", { entriesMax: 101 }],
    ["entriesMax not an integer", { entriesMax: 2.5 }],
    ["asOfSeq -1", { asOfSeq: -1 }],
    ["asOfSeq not an integer", { asOfSeq: 2.5 }],
    ["asOfSeq above the head", { asOfSeq: 4 }],
  ]
  for (const [what, over] of invalid) {
    it(`invalid: ${what}, nothing written`, async () => {
      await assert.rejects(ex(s, seeded, head(over as Partial<ExportOptions>)), isKind("invalid"))
      assert.equal(await exportCount(s.pg), 0)
    })
  }

  it("(9) schemaRevision 3 is unsupported_version, nothing written", async () => {
    await assert.rejects(ex(s, seeded, head({ schemaRevision: 3 as 1 })), isKind("unsupported_version"))
    assert.equal(await exportCount(s.pg), 0)
  })

  it("(5) more entries than entriesMax: over_cap, never truncated, nothing written; exactly entriesMax exports", async () => {
    await assert.rejects(ex(s, seeded, head({ entriesMax: 2 })), isKind("over_cap"))
    assert.equal(await exportCount(s.pg), 0)
    assert.equal(JSON.parse((await readDossierExport(s.db, OWNER, seeded.runId, (await ex(s, seeded, head({ entriesMax: 3 })))!.revision))!.body).entries.length, 3)
  })

  it("(5) a body over bytesMax: over_cap, nothing written; a body of exactly bytesMax exports", async () => {
    const o = head({})
    const size = utf8Bytes(canonical(await expectedDossier(s.pg, seeded.runId, { ...o, revision: 1 })))
    const bytesMaxLen = String(o.bytesMax).length
    // bytes_max is inside the body, so a body capped at `n` carries `n`: pick n with the same digit count.
    const exact = size - bytesMaxLen + String(size).length
    assert.equal(utf8Bytes(canonical(await expectedDossier(s.pg, seeded.runId, { ...head({ bytesMax: exact }), revision: 1 }))), exact)
    await assert.rejects(ex(s, seeded, head({ bytesMax: exact - 1 })), isKind("over_cap"))
    await assert.rejects(ex(s, seeded, head({ bytesMax: 1000 })), isKind("over_cap"))
    assert.equal(await exportCount(s.pg), 0)
    const got = await ex(s, seeded, head({ bytesMax: exact }))
    assert.equal(got!.bodyBytes, exact)
  })

  it("other options at the head are a new revision; each option set returns its own", async () => {
    const a = await ex(s, seeded, head({}))
    const b = await ex(s, seeded, head({ entriesMax: 50 }))
    const c = await ex(s, seeded, head({ bytesMax: 500_000 }))
    assert.deepEqual([a!.revision, b!.revision, c!.revision], [1, 2, 3])
    assert.deepEqual(await ex(s, seeded, head({ entriesMax: 50 })), b)
    await assertRevision(s, seeded, b, head({ entriesMax: 50 }), 2)
  })

  it("(2) a renamed or starred run exports the same bytes (no mutable run field is exported)", async () => {
    const a = await ex(s, seeded, head({}))
    await s.pg.query(`UPDATE runs SET title = 'renamed', favorite = true WHERE id = $1`, [seeded.runId])
    assert.deepEqual(await ex(s, seeded, head({})), a)
    assert.equal(await exportCount(s.pg), 1)
  })

  it("(6) a microsecond lock time round-trips, and an outcome first available after the lock day is after_lock", async () => {
    const ids = (await s.pg.query<{ id: string }>(`SELECT id FROM dossier_entries ORDER BY seq`)).rows.map((r) => r.id)
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET recorded_at = '2026-01-01 08:09:10.123456+00' WHERE id = $1`, [ids[0]])
    const o = head({})
    const got = await ex(s, seeded, o)
    const body = JSON.parse(await assertRevision(s, seeded, got, o, 1))
    assert.equal(body.entries[0].recorded_at, "2026-01-01T08:09:10.123456Z")
    assert.equal(body.entries[1].timing, "after_lock", "2026-02-25 is after 2026-01-01")
    assert.equal(body.entries[2].timing, null)
  })

  it("(7) an outcome first available on the lock's own UTC day is before_lock; an unpinned one is unknown", async () => {
    const ids = (await s.pg.query<{ id: string }>(`SELECT id FROM dossier_entries ORDER BY seq`)).rows.map((r) => r.id)
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET recorded_at = '2026-02-25 00:00:00.000001+00' WHERE id = $1`, [ids[0]])
    // C3b: an unpinned date only on an outcome whose cited evidence has none pinned.
    const undated = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "an undated public record"))
    const unknown = {
      ...outcomeEntry(seeded),
      result: "null_result",
      cites: { claim_ids: [undated.claimId] },
      first_available: { state: "not_reported", reason: "no date in the record" },
    }
    const u = await outcome(s.db, OWNER, seeded.runId, ids[0], unknown)
    const o = exportOptions({ asOfSeq: 4 })
    const body = JSON.parse(await assertRevision(s, seeded, await ex(s, seeded, o), o, 1))
    assert.equal(body.entries[1].timing, "before_lock")
    assert.deepEqual([body.entries[3].entry_id, body.entries[3].timing], [u!.entryId, "unknown"])
  })
})

describe("(4) restricted content", () => {
  for (const [driver, open] of STORES) {
    it(`rights {licences: []} omits every passage with its licence, ids kept, counted (${driver})`, async () => {
      const s = await open()
      try {
        const seeded = await seedRun(s.db)
        await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
        await ex(s, seeded, exportOptions({ asOfSeq: 1 }))
        const o = exportOptions({ asOfSeq: 1, rights: { licences: [] } })
        const got = await ex(s, seeded, o)
        assert.equal(got!.revision, 2, "a new rights policy is a new revision")
        const read = await readDossierExport(s.db, OWNER, seeded.runId, 2)
        const body = read!.dossier as Obj
        const evidence = body.candidates.flatMap((c: Obj) => c.claims.flatMap((cl: Obj) => cl.evidence))
        const all = [...seeded.linked.evidenceIds, ...seeded.outcomeClaim.evidenceIds]
        assert.deepEqual(evidence.map((e: Obj) => e.evidence_id).sort(), [...all].sort(), "every evidence id kept")
        for (const e of evidence) {
          assert.equal(e.record, null, "no record text")
          assert.deepEqual(e.omitted, { reason: "licence_not_in_rights_policy: CC0-1.0" })
          assert.match(e.record_sha256, /^[0-9a-f]{64}$/)
        }
        assert.deepEqual(
          [...body.omitted].sort((a: Obj, b: Obj) => (a.evidence_id < b.evidence_id ? -1 : 1)),
          all.map((id) => ({ evidence_id: id, reason: "licence_not_in_rights_policy: CC0-1.0" })).sort((a, b) => (a.evidence_id < b.evidence_id ? -1 : 1))
        )
        assert.deepEqual(body.counts, { candidates: 3, claims: 3, evidence: 5, entries: 1, omitted: 5 })
        for (const e of CLAIMS.claims[0].evidence) assert.ok(!read!.body.includes(e.passage), "no passage text in the body")
        for (const e of OUTCOME.claim.evidence) assert.ok(!read!.body.includes(e.passage))
        // The omitted list's order is not pinned by the contract; everything else must equal the expected bytes.
        const want = await expectedDossier(s.pg, seeded.runId, { ...o, revision: 2 })
        assert.equal(canonical({ ...body, omitted: null }), canonical({ ...want, omitted: null }))
        assert.equal(read!.body, canonical(body))
      } finally {
        await s.close()
      }
    })
  }

  describe("the evidence pointer", () => {
    let s: Store
    let seeded: Seeded
    before(async () => {
      s = await pgliteStore()
      seeded = await seedRun(s.db)
    })
    after(() => s.close())

    it("opens the stored artifact and shows the whole field at the locator and the passage", async () => {
      for (const [n, evidenceId] of seeded.linked.evidenceIds.entries()) {
        const p = await getEvidencePointer(s.db, OWNER, seeded.runId, evidenceId, { licences: [...REDISTRIBUTABLE_LICENCES] })
        const e = CLAIMS.claims[0].evidence[n]
        assert.ok(p)
        assert.deepEqual([p.evidenceId, p.claimId, p.candidateId], [evidenceId, seeded.linked.claimId, seeded.candidateId])
        assert.deepEqual(p.source, CLAIMS.source)
        assert.deepEqual(p.terms, CLAIMS.terms)
        assert.deepEqual(p.artifact, { sha256: CLAIMS.provenance.artifact_sha256, bytes: CLAIMS.provenance.artifact_bytes, media_type: "application/json" })
        assert.deepEqual(p.locator, e.locator)
        assert.equal(p.field, at({ results: [ARAVA_LABEL] }, e.locator.path))
        assert.equal(p.passage, e.passage)
        assert.equal(p.field!.slice(e.locator.start, e.locator.end), p.passage)
        assert.equal(p.omitted, null)
      }
      const o = await getEvidencePointer(s.db, OWNER, seeded.runId, seeded.outcomeClaim.evidenceIds[1], { licences: ["CC0-1.0"] })
      assert.equal(o!.field, AUBAGIO_LABEL.indications_and_usage[0])
    })

    for (const [what, licences] of [
      ["a licence outside REDISTRIBUTABLE_LICENCES", ["CC-BY-4.0"]],
      ["an outside licence next to an allowed one", ["CC-BY-NC-4.0", "CC0-1.0"]],
      ["a duplicated licence", ["CC0-1.0", "CC0-1.0"]],
    ] as const) {
      it(`(Amendment 4b) rights with ${what} are invalid, as for exportDossier`, async () => {
        await assert.rejects(getEvidencePointer(s.db, OWNER, seeded.runId, seeded.linked.evidenceIds[0], { licences: [...licences] }), isKind("invalid"))
      })
    }

    it("a rights policy without the licence: the reason, not the text", async () => {
      const p = await getEvidencePointer(s.db, OWNER, seeded.runId, seeded.linked.evidenceIds[0], { licences: [] })
      assert.ok(p)
      assert.deepEqual(p.omitted, { reason: "licence_not_in_rights_policy: CC0-1.0" })
      assert.deepEqual([p.passage, p.field], [null, null])
      assert.ok(!JSON.stringify(p).includes(CLAIMS.claims[0].evidence[0].passage))
    })
  })

  it("an outcome whose source is restricted is saved through 007b as unverified with the reason, and exports as unverified", async () => {
    const s = await pgliteStore()
    try {
      const seeded = await seedRun(s.db)
      const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
      const restricted = aravaClaim(0, seeded.candidateId)
      Object.assign(restricted, { text: "A trial registry entry under a non-commercial licence." })
      for (const e of restricted.evidence) e.terms = { licence: "CC-BY-NC-4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/" }
      await assert.rejects(saveClaim(s.db, OWNER, seeded.runId, restricted), (e) => e instanceof Error && (e as Obj).kind === "restricted")
      const reason = "source licence CC-BY-NC-4.0 is not redistributable"
      const saved = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, restricted.text, reason))
      const o = await outcome(s.db, OWNER, seeded.runId, d!.entryId, { ...outcomeEntry(seeded), cites: { claim_ids: [saved.claimId] } })
      const got = await ex(s, seeded, exportOptions({ asOfSeq: 2 }))
      const body = (await readDossierExport(s.db, OWNER, seeded.runId, got!.revision))!.dossier as Obj
      const claim = body.candidates[0].claims.find((c: Obj) => c.claim_id === saved.claimId)
      assert.deepEqual([claim.claim.state, claim.claim.unverified_reason, claim.evidence], ["unverified", reason, []])
      assert.deepEqual(body.entries[1].entry.cites.claim_ids, [saved.claimId])
      assert.ok(o)
    } finally {
      await s.close()
    }
  })
})

describe("(2) the database refuses overwrites of an export; run deletion removes everything", () => {
  let s: Store
  let seeded: Seeded
  before(async () => void (s = await pgliteStore()))
  after(() => s.close())
  beforeEach(async () => {
    await reset(s.pg)
    seeded = await seedRun(s.db)
    await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
    await ex(s, seeded, exportOptions({ asOfSeq: 1 }))
  })
  const immutable = (e: unknown) => e instanceof Error && /immutable_row/.test(e.message)

  it("an UPDATE or DELETE of an export row is refused with immutable_row", async () => {
    const before = await storedBody(s.pg, seeded.runId, 1)
    await assert.rejects(s.pg.query(`UPDATE dossier_exports SET body = body`), immutable)
    await assert.rejects(s.pg.query(`UPDATE dossier_exports SET revision = 7`), immutable)
    await assert.rejects(s.pg.query(`DELETE FROM dossier_exports`), immutable)
    assert.deepEqual(await storedBody(s.pg, seeded.runId, 1), before)
  })

  it("(T9) an insert whose body does not match its hash or byte count is refused by dossier_exports_body_ck", async () => {
    const row = (await s.pg.query<Obj>(`SELECT * FROM dossier_exports`)).rows[0]
    // The next revision and another options hash, so neither unique key speaks: only the CHECK can refuse.
    const base: Obj = { ...row, revision: 2, options_sha256: sha256("other options") }
    const cols = Object.keys(base).filter((k) => !["id", "created_at"].includes(k))
    const insert = (over: Obj) =>
      s.pg.query(`INSERT INTO dossier_exports (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})`, cols.map((c) => (c in over ? over[c] : base[c])))
    await assert.rejects(insert({ body_sha256: "0".repeat(64) }), violates("dossier_exports_body_ck"))
    await assert.rejects(insert({ body_bytes: row.body_bytes + 1 }), violates("dossier_exports_body_ck"))
    assert.equal(await exportCount(s.pg), 1)
    await insert({}) // the same row with its own hash and byte count is accepted
    assert.equal(await exportCount(s.pg), 2)
  })

  it("deleting the run removes its entries and exports", async () => {
    assert.equal(await deleteRun(s.db, OWNER, seeded.runId), true)
    assert.deepEqual(await dossierRows(s.pg), [0, 0])
  })
})

describe("stored records changed by hand: export and readback refuse (PGlite)", () => {
  let s: Store
  let seeded: Seeded
  let ids: string[]
  before(async () => void (s = await pgliteStore()))
  after(() => s.close())
  beforeEach(async () => {
    await reset(s.pg)
    seeded = await seedRun(s.db)
    const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decision(seeded))
    const o = await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
    const c = await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
    ids = [d!.entryId, o!.entryId, c!.entryId]
    await ex(s, seeded, exportOptions({ asOfSeq: 3 }))
  })
  /** Both read paths: a new export at the head, and the readback of revision 1. */
  async function bothRefuse(check: (e: unknown) => boolean) {
    await assert.rejects(ex(s, seeded, exportOptions({ asOfSeq: 3, entriesMax: 99 })), check)
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), check)
    assert.equal(await exportCount(s.pg), 1, "nothing written")
  }

  it("(I1) an entry_sha256 that is not its entry's: dossier entry hash:", async () => {
    await editEntry(s.pg, ids[0], (e) => e, "f".repeat(64))
    await bothRefuse(assertsWith("dossier entry hash:"))
  })

  it("a stored entry that fails its schema, hash recomputed: dossier entry schema:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, result: "null" }))
    await bothRefuse(assertsWith("dossier entry schema:"))
  })

  it("(I6) a stored registration whose result is not registration_only, hash recomputed: dossier entry schema:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, observation_kind: "trial_registration", addresses: "registration" }))
    await bothRefuse(assertsWith("dossier entry schema:"))
  })

  it("(3, I4) a cited claim row deleted by hand: dossier citation:, naming the claim", async () => {
    await s.pg.query(`DELETE FROM claim_records WHERE id = $1`, [seeded.unverified.claimId])
    await bothRefuse(assertsWith("dossier citation:", seeded.unverified.claimId))
  })

  it("(I4) a stored decision citing an evidence id not in its claims, hash recomputed: dossier citation:", async () => {
    const foreign = seeded.outcomeClaim.evidenceIds[0]
    await editEntry(s.pg, ids[0], (e) => ({ ...e, cites: { ...e.cites, evidence_ids: [...e.cites.evidence_ids, foreign] } }))
    await bothRefuse(assertsWith("dossier citation:", foreign))
  })

  it("(T10, I4) a stored decision citing a carried claim of another candidate, hash recomputed: dossier citation:", async () => {
    const theirs = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim on the control"))
    const rev = (await ex(s, seeded, exportOptions({ asOfSeq: 3 })))!.revision
    assert.equal(rev, 2, "a revision whose records_as_of carries the control's claim")
    await editEntry(s.pg, ids[0], (e) => ({ ...e, cites: { ...e.cites, claim_ids: [...e.cites.claim_ids, theirs.claimId] } }))
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, rev), assertsWith("dossier citation:", theirs.claimId))
  })

  it("(T10, I4) a stored decision citing a claim of its candidate that the revision does not carry: dossier citation:", async () => {
    const later = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, "a claim saved after revision 1"))
    await editEntry(s.pg, ids[0], (e) => ({ ...e, cites: { ...e.cites, claim_ids: [...e.cites.claim_ids, later.claimId] } }))
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier citation:", later.claimId))
  })

  it("(T10, I4) an outcome whose refers_to is an EARLIER entry that is not a decision: dossier citation:", async () => {
    const second = await outcome(s.db, OWNER, seeded.runId, ids[0], { ...outcomeEntry(seeded), result: "positive" })
    const rev = (await ex(s, seeded, exportOptions({ asOfSeq: 4 })))!.revision
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET refers_to = $1 WHERE id = $2`, [ids[1], second!.entryId])
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, rev), assertsWith("dossier citation:"))
  })

  it("(T10, I4) an outcome referring to another candidate's (earlier) decision: dossier citation:", async () => {
    const run = await seedRun(s.db)
    const control = await saveOk(s.db, OWNER, run.runId, unverifiedClaim(run.controlId, "a claim on the control"))
    const c = CANDIDATE_FIXTURE.result.known_controls[0]
    const theirs = await lock(s.db, OWNER, run.runId, run.controlId, {
      ...decision(run),
      candidate: { drug_ec_id: c.drug_ec_id, list: "known_controls" },
      cites: { claim_ids: [control.claimId], evidence_ids: [] },
    })
    const d = await lock(s.db, OWNER, run.runId, run.candidateId, decision(run))
    const o = await outcome(s.db, OWNER, run.runId, d!.entryId, outcomeEntry(run))
    const rev = (await exportDossier(s.db, OWNER, run.runId, exportOptions({ asOfSeq: 3 })))!.revision
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET refers_to = $1 WHERE id = $2`, [theirs!.entryId, o!.entryId])
    await assert.rejects(readDossierExport(s.db, OWNER, run.runId, rev), assertsWith("dossier citation:"))
  })

  it("(T10, I4) a correction whose target is a later entry, not an earlier one: dossier citation:", async () => {
    const second = await outcome(s.db, OWNER, seeded.runId, ids[0], { ...outcomeEntry(seeded), result: "positive" })
    const rev = (await ex(s, seeded, exportOptions({ asOfSeq: 4 })))!.revision
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET refers_to = $1 WHERE id = $2`, [second!.entryId, ids[2]])
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, rev), assertsWith("dossier citation:"))
  })

  it("(T10, Amendment 4a) a correction whose refers_to is null on read (the CHECK dropped for the edit): dossier entry schema:", async () => {
    const def = (await s.pg.query<{ def: string }>(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'dossier_entries_ck'`)).rows[0]?.def
    assert.ok(def, "dossier_entries_ck exists")
    await s.pg.exec(`ALTER TABLE dossier_entries DROP CONSTRAINT dossier_entries_ck`)
    try {
      await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET refers_to = NULL WHERE id = $1`, [ids[2]])
    } finally {
      await s.pg.exec(`ALTER TABLE dossier_entries ADD CONSTRAINT dossier_entries_ck ${def} NOT VALID`)
    }
    await bothRefuse(assertsWith("dossier entry schema:"))
  })

  it("(Amendment 5b, C3c) a cited evidence record's first_available edited to \"June 2025\", hashes recomputed: dossier citation:", async () => {
    const rows = (await s.pg.query<Obj>(`SELECT id, record FROM evidence_records WHERE claim_id = $1 ORDER BY ordinal`, [seeded.outcomeClaim.claimId])).rows
    const records = rows.map((r, n) => (n === 0 ? { ...r.record, dates: { ...r.record.dates, first_available: { state: "pinned", value: "June 2025" } } } : r.record))
    const claim = (await s.pg.query<Obj>(`SELECT claim FROM claim_records WHERE id = $1`, [seeded.outcomeClaim.claimId])).rows[0].claim
    await s.pg.query(`UPDATE evidence_records SET record = $1::jsonb, record_sha256 = $2 WHERE id = $3`, [JSON.stringify(records[0]), sha256(canonical(records[0])), rows[0].id])
    // 007b's claim hash, as its tests read it: the canonical JSON of the claim and its evidence records in order.
    await s.pg.query(`UPDATE claim_records SET claim_sha256 = $1 WHERE id = $2`, [sha256(canonical({ claim, evidence: records })), seeded.outcomeClaim.claimId])
    await bothRefuse(assertsWith("dossier citation:"))
  })

  it("(Amendment 5c) a stored outcome edited to first_available not_reported while its evidence is pinned, hash recomputed: dossier citation:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, first_available: { state: "not_reported", reason: "not checked" } }))
    await bothRefuse(assertsWith("dossier citation:"))
  })

  it("(T3, C3b) a stored outcome dated after its evidence's pinned first_available, hash recomputed: dossier citation:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, first_available: { state: "pinned", value: "2027-01-01" } }))
    await bothRefuse(assertsWith("dossier citation:"))
  })

  it("(T10, I6) a stored outcome citing the prediction's evidence-less claim, hash recomputed: dossier independence:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, cites: { claim_ids: [seeded.unverified.claimId] } }))
    await bothRefuse(assertsWith("dossier independence:"))
  })

  it("(T10, Amendment 4c) the options_sha256 column edited alone: dossier export rebuild:", async () => {
    await editExport(s.pg, seeded.runId, 1, `options_sha256 = $1`, [sha256("other options")])
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier export rebuild:"))
  })

  it("(I4) an outcome whose refers_to is a correction, not a decision: dossier citation:", async () => {
    await withUserTriggersOff(s.pg, "dossier_entries", `UPDATE dossier_entries SET refers_to = $1 WHERE id = $2`, [ids[2], ids[1]])
    await bothRefuse(assertsWith("dossier citation:"))
  })

  it("(I6) a stored outcome citing the prediction's own claim, hash recomputed: dossier independence:", async () => {
    await editEntry(s.pg, ids[1], (e) => ({ ...e, cites: { claim_ids: [seeded.linked.claimId] } }))
    await bothRefuse(assertsWith("dossier independence:"))
  })

  it("(I6) a stored outcome citing a claim over the prediction's artifact, hash recomputed: dossier independence:", async () => {
    const i = aravaClaim(0, seeded.candidateId)
    i.text = "The ARAVA label again, under another claim."
    i.evidence = [i.evidence[1]]
    const same = await saveOk(s.db, OWNER, seeded.runId, i)
    await editEntry(s.pg, ids[1], (e) => ({ ...e, cites: { claim_ids: [same.claimId] } }))
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier independence:"))
  })

  it("(I5) 21 claims on a candidate stored past the trigger: dossier cap:", async () => {
    await s.pg.exec(`ALTER TABLE claim_records DISABLE TRIGGER USER`)
    try {
      for (let i = 3; i <= 20; i++) await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, `past the cap ${i}`))
    } finally {
      await s.pg.exec(`ALTER TABLE claim_records ENABLE TRIGGER USER`)
    }
    await assert.rejects(ex(s, seeded, exportOptions({ asOfSeq: 3, entriesMax: 99 })), assertsWith("dossier cap:"))
    assert.equal(await exportCount(s.pg), 1)
  })

  it("(I5) a decision on a run whose mode allows none (deep changed to fast by hand): dossier cap:", async () => {
    await s.pg.query(`UPDATE runs SET mode = 'fast' WHERE id = $1`, [seeded.runId])
    await bothRefuse(assertsWith("dossier cap:"))
  })

  it("(I1) a stored body_sha256 that is not the body's: dossier export hash:", async () => {
    await editExport(s.pg, seeded.runId, 1, `body_sha256 = $1`, ["0".repeat(64)])
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier export hash:"))
  })

  it("(I1) a stored body_bytes that is not the body's: dossier export hash:", async () => {
    await editExport(s.pg, seeded.runId, 1, `body_bytes = body_bytes + 1`, [])
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier export hash:"))
  })

  it("(I1) a body edited with its hash recomputed (another disease): dossier export rebuild:", async () => {
    await editBody(s.pg, seeded.runId, 1, (b) => ({ ...b, run: { ...b.run, disease: "lupus" } }))
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier export rebuild:"))
  })

  it("(I1) a body with an uncited claim dropped, counts and hash recomputed: dossier export rebuild:", async () => {
    const extra = await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.excludedId, "a claim on the excluded drug"))
    const rev = (await ex(s, seeded, exportOptions({ asOfSeq: 3 })))!.revision
    await editBody(s.pg, seeded.runId, rev, (b) => {
      for (const c of b.candidates) c.claims = c.claims.filter((cl: Obj) => cl.claim_id !== extra.claimId)
      return { ...b, counts: { ...b.counts, claims: b.counts.claims - 1 } }
    })
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, rev), assertsWith("dossier export rebuild:"))
  })

  it("a body that fails the DossierV1 schema, hash recomputed: dossier export schema:", async () => {
    await editBody(s.pg, seeded.runId, 1, (b) => {
      const { counts: _counts, ...rest } = b
      return rest
    })
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), assertsWith("dossier export schema:"))
  })

  it("(9) a stored body of schema_revision 2, hash recomputed: unsupported_version", async () => {
    await editBody(s.pg, seeded.runId, 1, (b) => ({ ...b, schema_revision: 2 }))
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), isKind("unsupported_version"))
  })

  it("(9) a stored schema_revision column of 2: unsupported_version", async () => {
    await editExport(s.pg, seeded.runId, 1, `schema_revision = 2`, [])
    await assert.rejects(readDossierExport(s.db, OWNER, seeded.runId, 1), isKind("unsupported_version"))
  })

  it("(9) a stored entry of schema_version 2, hash recomputed: unsupported_version on export and readback", async () => {
    await editEntry(s.pg, ids[2], (e) => ({ ...e, schema_version: 2 }))
    await bothRefuse(isKind("unsupported_version"))
  })

  it("(I3) a candidate row hash changed by hand: AssertionError on export and readback", async () => {
    await s.pg.query(`UPDATE candidate_hypotheses SET row_sha256 = $1 WHERE id = $2`, ["0".repeat(64), seeded.excludedId])
    await bothRefuse((e) => e instanceof AssertionError)
  })

  it("(I3) artifact bytes changed by hand: AssertionError on export, readback and the pointer", async () => {
    const checks = (await s.pg.query<{ conname: string; def: string }>(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'evidence_artifacts'::regclass AND contype = 'c'`
    )).rows
    for (const c of checks) await s.pg.exec(`ALTER TABLE evidence_artifacts DROP CONSTRAINT "${c.conname}"`)
    try {
      await s.pg.query(`UPDATE evidence_artifacts SET content = set_byte(content, 0, 32) WHERE sha256 = $1`, [CLAIMS.provenance.artifact_sha256])
    } finally {
      for (const c of checks) await s.pg.exec(`ALTER TABLE evidence_artifacts ADD CONSTRAINT "${c.conname}" ${c.def} NOT VALID`)
    }
    await bothRefuse((e) => e instanceof AssertionError)
    await assert.rejects(getEvidencePointer(s.db, OWNER, seeded.runId, seeded.linked.evidenceIds[0], { licences: ["CC0-1.0"] }), (e) => e instanceof AssertionError)
  })
})

describe("(1, 2) writeExportFile", () => {
  let dir: string
  let path: string
  const body = canonical({ schema: "heisenberg.dossier", note: "bytes for the file tests", n: 1 })
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dossier-file-"))
    path = join(dir, "dossier.json")
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const fileSha = (p: string) => sha256(readFileSync(p))

  it("writes the body; the file's sha256 is the body's; no partial file is left", async () => {
    assert.equal(await writeExportFile(path, body, sha256(body)), "written")
    assert.equal(fileSha(path), sha256(body))
    assert.equal(readFileSync(path, "utf8"), body)
    assert.equal(existsSync(`${path}.partial`), false)
  })

  it("(1) a leftover .partial from an interrupted write is replaced and the write completes", async () => {
    writeFileSync(`${path}.partial`, body.slice(0, 10))
    assert.equal(await writeExportFile(path, body, sha256(body)), "written")
    assert.equal(fileSha(path), sha256(body))
    assert.equal(existsSync(`${path}.partial`), false)
  })

  it("(1) a write that fails partway leaves no file at the path; a retry completes", async () => {
    mkdirSync(`${path}.partial`)
    writeFileSync(join(`${path}.partial`, "x"), "in the way")
    const first = await writeExportFile(path, body, sha256(body)).catch((e: unknown) => e)
    if (first instanceof Error) assert.equal(existsSync(path), false, "never a partial file at the path")
    else assert.equal(fileSha(path), sha256(body))
    rmSync(`${path}.partial`, { recursive: true, force: true })
    const retry = await writeExportFile(path, body, sha256(body))
    assert.ok(retry === "written" || retry === "unchanged")
    assert.equal(fileSha(path), sha256(body))
  })

  it("refuses a body whose sha256 is not the one given (invalid); nothing at the path", async () => {
    await assert.rejects(writeExportFile(path, body, sha256(`${body} `)), isKind("invalid"))
    assert.equal(existsSync(path), false)
  })

  it("an identical existing file is unchanged, and a leftover .partial is removed", async () => {
    writeFileSync(path, body)
    writeFileSync(`${path}.partial`, "leftover")
    assert.equal(await writeExportFile(path, body, sha256(body)), "unchanged")
    assert.equal(readFileSync(path, "utf8"), body)
    assert.equal(existsSync(`${path}.partial`), false)
  })

  it("(2) a different existing file is a conflict, and the file is unchanged", async () => {
    const other = canonical({ other: true })
    writeFileSync(path, other)
    await assert.rejects(writeExportFile(path, body, sha256(body)), isKind("conflict"))
    assert.equal(readFileSync(path, "utf8"), other)
  })

  it("writes a stored revision's body byte for byte (UTF-8, non-ASCII passage text)", async () => {
    const s = await pgliteStore()
    try {
      const seeded = await seedRun(s.db)
      const got = await exportDossier(s.db, OWNER, seeded.runId, exportOptions({ asOfSeq: 0 }))
      const read = await readDossierExport(s.db, OWNER, seeded.runId, got!.revision)
      assert.ok(read!.body.includes("®"), "the AUBAGIO passage carries a non-ASCII character")
      assert.equal(await writeExportFile(path, read!.body, read!.bodySha256), "written")
      assert.equal(fileSha(path), got!.bodySha256)
      assert.equal(readFileSync(path).length, got!.bodyBytes)
      assert.equal(await writeExportFile(path, read!.body, read!.bodySha256), "unchanged")
    } finally {
      await s.close()
    }
  })
})
