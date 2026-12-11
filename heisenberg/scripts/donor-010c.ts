// Slice 010c3's donor run: saves the borrowed drug's known_controls row of a recorded donor stage 1 result into an
// ordinary Deep disease_dossier run (created and approved as usual), through 007a's saveRecordedCandidate. The Gate B
// guard runs on the donor disease first, so nothing is written for a held-back disease. Then the existing
// POST /api/runs/<id>/dossiers starts the usual workflow, whose selection basis is `transfer`. Exit 0 when the row is
// saved, 1 on a refusal (the guard included), 2 on bad arguments or a fixture that does not read or fails 007a's validation.
//
//   OWNER_ID=<owner> node --import tsx scripts/donor-010c.ts <runId> <fixture> <drugEcId> [<pglite-data-dir>]   (without a dir: DATABASE_URL)
//
// The fixture: a recorded donor result wrapped like tests/fixtures/candidate-donor-0030810-raw.recorded.json.

import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { z } from "zod/v4"
import { CandidateRecordError, PinSchema, prepareCandidateRecords, saveRecordedCandidate, type Pin, type RunManifestV1 } from "../lib/candidate-records"
import { getDb, type Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { diseaseOfManifest } from "../lib/dossier-run"
import { requireRunPurpose } from "../lib/gate-b-guard"

const WEB_PIN: Pin = { state: "not_reported", reason: "donor-010c: the web code version is not recorded" }

// The result is validated in full by 007a (prepareCandidateRecords, saveRecordedCandidate); the wrapper's shape here.
const FixtureSchema = z.looseObject({
  request: z.strictObject({ query: z.string(), variant: z.enum(["transformed", "raw"]), top_k: z.number(), matrix_only: z.boolean() }),
  job_id: z.string(),
  recorded_at: z.string(),
  pins: z.looseObject({ stage1_code: PinSchema, policy: PinSchema, budget: PinSchema, parent_run_id: z.string().nullable() }),
  result: z.unknown(),
})

/** The fixture's manifest as 007a builds it, or exit 2: a result 007a refuses is a bad argument, not a refusal. */
function manifestOf(path: string, input: unknown): RunManifestV1 {
  try {
    return prepareCandidateRecords(input).manifest
  } catch (error) {
    if (!(error instanceof CandidateRecordError)) throw error
    console.error(`${path}: ${error.message}`)
    process.exit(2)
  }
}

/** The fixture, or exit 2: an unreadable or malformed file is a bad argument, not a refusal. */
function readFixture(path: string): z.output<typeof FixtureSchema> {
  try {
    return FixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")))
  } catch (error) {
    console.error(`${path}: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}

async function main(): Promise<void> {
  const [runId, path, drugEcId, dir] = process.argv.slice(2)
  const ownerId = process.env.OWNER_ID?.trim() ?? ""
  if (runId === undefined || path === undefined || drugEcId === undefined || ownerId === "") {
    console.error("usage: OWNER_ID=<owner> donor-010c.ts <runId> <fixture> <drugEcId> [<pglite-data-dir>]")
    process.exit(2)
  }
  const f = readFixture(path)
  const input = {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: structuredClone(f.result),
    code: { web: WEB_PIN, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  }
  // The guard first, on the validated manifest's disease: a held-back donor writes nothing.
  requireRunPurpose(diseaseOfManifest(manifestOf(path, input)), "product")
  // A PGlite client left open keeps the process alive: closed once the save ends.
  const pg = dir === undefined ? null : new PGlite(dir)
  const db: Db = pg === null ? getDb() : (drizzle(pg, { schema }) as unknown as Db)
  try {
    const saved = await saveRecordedCandidate(db, ownerId, runId, { ...input, pick: { list: "known_controls", drugEcId } })
    if (saved === null) throw new Error(`run ${runId}: not the owner's`)
    console.log(`${drugEcId}: candidate ${saved.candidateId} manifest ${saved.manifestId}`)
  } finally {
    await pg?.close()
  }
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
