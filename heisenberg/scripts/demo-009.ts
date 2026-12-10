// The 009 sign-off demo: one recorded run's dossier, exported, replayed and reopened offline. Local only: a
// file-backed PGlite in a temp dir with the real migrations, the committed fixtures, and `fetch` replaced by a
// function that throws and counts. Every claim it prints is checked first: any mismatch exits non-zero.
//
//   cd heisenberg && node --import tsx scripts/demo-009.ts

import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { fileURLToPath } from "node:url"
import { saveRecordedCandidate, type CandidateList, type Pin } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import {
  appendCorrection,
  appendOutcome,
  DECISION_POLICY_SHA256,
  DECISION_POLICY_V1,
  getRunRegistry,
  lockPrediction,
  type CorrectionV1,
  type DecisionV1,
  type OutcomeV1,
} from "../lib/dossier-registry"
import {
  DOSSIER_EXPORT_BYTES_MAX,
  exportDossier,
  getEvidencePointer,
  readDossierExport,
  writeExportFile,
  type ExportOptions,
} from "../lib/dossier-export"
import { saveClaim, type SaveClaimInput } from "../lib/evidence-records"
import { createRun } from "../lib/runs"

type Obj = Record<string, any>
const FIXTURES = fileURLToPath(new URL("../tests/fixtures/", import.meta.url))
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const fixture = (name: string): Obj => JSON.parse(readFileSync(join(FIXTURES, name), "utf8"))
const OWNER = "user_demo_009"
const WEB_PIN: Pin = { state: "not_reported", reason: "demo-009: the web code version is not recorded" }
const say = (line = "") => console.log(line)
const head = (title: string) => say(`\n=== ${title} ${"=".repeat(Math.max(0, 76 - title.length))}`)
const sha = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex")

function check(condition: unknown, claim: string): asserts condition {
  if (!condition) throw new Error(`MISMATCH: ${claim}`)
  say(`  ok  ${claim}`)
}

let fetchCalls = 0
globalThis.fetch = (() => {
  fetchCalls++
  throw new Error("demo-009: no network")
}) as typeof fetch

async function openDb(dir: string): Promise<{ db: Db; pg: PGlite }> {
  const pg = new PGlite(dir)
  const db = drizzle(pg, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  return { db: db as unknown as Db, pg }
}

/** The three candidates of the recorded stage 1 result, saved through 007a; ids by drug. */
async function saveCandidates(db: Db, runId: string): Promise<Map<string, string>> {
  const f = fixture("candidate-ra.recorded.json")
  const ids = new Map<string, string>()
  for (const list of ["candidates", "known_controls", "excluded"] as CandidateList[]) {
    for (const row of f.result[list] as Obj[]) {
      const saved = await saveRecordedCandidate(db, OWNER, runId, {
        request: f.request,
        jobId: f.job_id,
        recordedAt: f.recorded_at,
        result: structuredClone(f.result),
        pick: { list, drugEcId: row.drug_ec_id },
        code: { web: WEB_PIN, stage1: f.pins.stage1_code },
        policy: f.pins.policy,
        budget: f.pins.budget,
        parentRunId: f.pins.parent_run_id,
      })
      check(saved !== null, `candidate ${row.drug_ec_id} (${list}) saved`)
      ids.set(row.drug_ec_id, saved.candidateId)
    }
  }
  return ids
}

/** One fixture claim as saveClaim input, its passages located in `bytes`. */
function claimInput(candidateId: string, record: Obj, claim: Obj, bytes: Uint8Array): SaveClaimInput {
  return {
    candidateId,
    text: claim.text,
    state: claim.state,
    unverifiedReason: claim.unverified_reason,
    evidence: (claim.evidence as Obj[]).map((e) => ({
      source: record.source,
      artifact: { bytes, mediaType: "application/json" },
      terms: record.terms,
      dates: record.dates,
      normalizer: record.normalizer,
      locator: e.locator,
      passage: e.passage,
      conditions: e.conditions,
      direction: e.direction,
      units: e.units,
    })),
  }
}

async function saveFixtureClaims(db: Db, runId: string, candidateId: string): Promise<{ claimId: string; evidenceIds: string[] }[]> {
  const f = fixture("claim-teriflunomide.recorded.json")
  const bytes = new Uint8Array(readFileSync(join(FIXTURES, "openfda-arava-label.raw.json")))
  const saved = []
  for (const claim of f.claims as Obj[]) {
    const ids = await saveClaim(db, OWNER, runId, claimInput(candidateId, f, claim, bytes))
    check(ids !== null, `007b claim saved (${claim.state}, ${claim.evidence.length} evidence)`)
    saved.push(ids)
  }
  return saved
}

function decisionEntry(claims: { claimId: string; evidenceIds: string[] }[]): DecisionV1 {
  const f = fixture("decision-teriflunomide.recorded.json")
  const cited = f.cites.claims as { index: number; evidence_ordinals: number[] }[]
  return {
    ...f.entry,
    candidate: f.candidate,
    disease: f.disease,
    cites: {
      claim_ids: cited.map((c) => claims[c.index].claimId),
      evidence_ids: cited.flatMap((c) => c.evidence_ordinals.map((n) => claims[c.index].evidenceIds[n])),
    },
    policy: { id: DECISION_POLICY_V1.id, sha256: DECISION_POLICY_SHA256 },
  }
}

const options = (asOfSeq: number): ExportOptions => ({
  schemaRevision: 1,
  asOfSeq,
  ordering: "v1",
  rights: { licences: ["CC0-1.0"] },
  bytesMax: DOSSIER_EXPORT_BYTES_MAX,
  entriesMax: 100,
})

async function exportTwice(db: Db, runId: string, asOfSeq: number, revision: number): Promise<string> {
  const first = await exportDossier(db, OWNER, runId, options(asOfSeq))
  const again = await exportDossier(db, OWNER, runId, options(asOfSeq))
  check(first !== null && again !== null, `exported as_of_seq ${asOfSeq}`)
  check(first.revision === revision && again.exportId === first.exportId, `revision ${revision}, the same row both times`)
  const stored = await readDossierExport(db, OWNER, runId, revision)
  check(stored !== null && sha(stored.body) === first.bodySha256, `revision ${revision} reads back: ${first.bodyBytes} bytes, sha256 ${first.bodySha256}`)
  return stored.body
}

async function interruptedFile(dir: string, body: string): Promise<void> {
  const path = join(dir, "dossier-r1.json")
  writeFileSync(`${path}.partial`, body.slice(0, body.length / 2)) // a writer stopped half way
  check(!existsSync(path), "after the interruption: no file at the final path, a leftover .partial")
  check((await writeExportFile(path, body, sha(body))) === "written", "the retry writes the file")
  check(!existsSync(`${path}.partial`) && sha(readFileSync(path)) === sha(body), "final file sha256 equals the body's; no .partial left")
  check((await writeExportFile(path, body, sha(body))) === "unchanged", "a second write finds the same bytes: unchanged")
}

async function appendOutcomeAndClaim(db: Db, runId: string, candidateId: string, decisionId: string) {
  const f = fixture("outcome-teriflunomide.recorded.json")
  const bytes = new Uint8Array(readFileSync(join(FIXTURES, "openfda-aubagio-label.raw.json")))
  const claim = await saveClaim(db, OWNER, runId, claimInput(candidateId, f, f.claim, bytes))
  check(claim !== null, "the outcome's claim saved through 007b (AUBAGIO label, 2 passages)")
  const entry: OutcomeV1 = { ...f.entry, cites: { claim_ids: [claim.claimId] } }
  const outcome = await appendOutcome(db, OWNER, runId, { decisionId, entry })
  check(outcome !== null && outcome.seq === 2, `outcome appended: entry 2, recorded ${outcome?.recordedAt}`)
  return { correction: f.correction.entry as CorrectionV1, evidenceId: claim.evidenceIds[0] }
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "demo-009-"))
  const dataDir = join(dir, "pgdata")
  try {
    head("1. a Deep run, its 3 candidates (007a) and 2 claims (007b)")
    let { db, pg } = await openDb(dataDir)
    const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep" })
    const candidates = await saveCandidates(db, runId)
    const teriflunomide = candidates.get("EC:01600")
    check(teriflunomide !== undefined, "Teriflunomide EC:01600 is a saved candidate")
    const claims = await saveFixtureClaims(db, runId, teriflunomide)

    head("2. lock the prediction (decision-teriflunomide.recorded.json)")
    const decision = decisionEntry(claims)
    const locked = await lockPrediction(db, OWNER, runId, { candidateId: teriflunomide, entry: decision })
    check(locked !== null && locked.seq === 1, `prediction locked: entry 1, recorded ${locked?.recordedAt}`)
    const replay = await lockPrediction(db, OWNER, runId, { candidateId: teriflunomide, entry: decision })
    check(replay?.entryId === locked.entryId && replay.recordedAt === locked.recordedAt, "an identical replay returns the same entry")

    head("3. export revision 1 twice, and an interrupted file export")
    const r1 = await exportTwice(db, runId, 1, 1)
    await interruptedFile(dir, r1)

    head("4. append the outcome; revision 2; the old as_of_seq still gives revision 1")
    const { correction, evidenceId } = await appendOutcomeAndClaim(db, runId, teriflunomide, locked.entryId)
    const r2 = await exportTwice(db, runId, 2, 2)
    const old = await exportDossier(db, OWNER, runId, options(1))
    const oldBody = await readDossierExport(db, OWNER, runId, 1)
    check(old?.revision === 1 && oldBody?.body === r1, "re-export at as_of_seq 1 returns revision 1, byte-identical")
    const outcome = JSON.parse(r2).entries[1]
    check(outcome.kind === "outcome" && outcome.entry.result === "inconclusive", "revision 2 holds the observation: result inconclusive")
    check(outcome.timing === "before_lock", "its timing: available before the prediction was locked: not a test of it")
    check(!r1.includes(outcome.entry_id), "revision 1 does not mention the outcome")

    head("5. append the correction; revision 3; the prediction unchanged")
    const corrected = await appendCorrection(db, OWNER, runId, { refersTo: locked.entryId, entry: correction })
    check(corrected !== null && corrected.seq === 3, "correction appended: entry 3, refers to the prediction")
    const r3 = await exportTwice(db, runId, 3, 3)
    const entryOf = (body: string) => JSON.stringify(JSON.parse(body).entries[0])
    check(entryOf(r1) === entryOf(r3), "the prediction's entry is the same in revisions 1 and 3")
    const registry = await getRunRegistry(db, OWNER, runId)
    check(registry?.[0].entrySha256 === JSON.parse(r1).entries[0].entry_sha256, "the stored prediction's hash is unchanged")

    head("6. reopen through a new PGlite on the same files")
    await pg.close()
    ;({ db, pg } = await openDb(dataDir))
    for (const [revision, body] of [r1, r2, r3].entries()) {
      const stored = await readDossierExport(db, OWNER, runId, revision + 1)
      check(stored?.body === body, `revision ${revision + 1} reopened: sha256 ${sha(body)}`)
    }

    head("7. follow an evidence pointer to its stored passage")
    const pointer = await getEvidencePointer(db, OWNER, runId, evidenceId, { licences: ["CC0-1.0"] })
    check(pointer !== null && pointer.passage !== null && pointer.field !== null, `evidence ${evidenceId} resolves`)
    say(`      artifact ${pointer.artifact.sha256} (${pointer.artifact.bytes} bytes), ${JSON.stringify(pointer.locator.path)} [${pointer.locator.start}, ${pointer.locator.end})`)
    say(`      passage: “${pointer.passage}”`)
    check(pointer.field.slice(pointer.locator.start, pointer.locator.end) === pointer.passage, "the passage is at its locator in the stored field")
    await pg.close()

    head("8. network")
    check(fetchCalls === 0, `fetch calls: ${fetchCalls} (search, model, GPU and stage 1 all go through fetch)`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().then(
  () => say("\nDEMO OK"),
  (error: unknown) => {
    process.stderr.write(`DEMO FAILED: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  }
)
