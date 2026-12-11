// Slice 010c's confirmations: reads a recorded, human-approved confirmations file and, per candidate and claim, saves
// a new trace row from the newest trace of that claim (010b's mechanism: the same capture, judge and proposals, the
// confirmations so far plus the file's; no request is sent), then appends the candidate's review (refreshReview).
// Exit 0 when every confirmation is saved, 1 on a refusal, 2 on bad arguments or a file that does not read or parse.
//
//   node --import tsx scripts/confirm-010c.ts <confirmations.json> [<pglite-data-dir>]   (without a dir: DATABASE_URL)
//
// The file: { "run_id", "owner_id", "confirmed_by": Pin, "confirmations": [{ "candidate_id", "claim": "support" |
// "contrary", "pmid", "passage_index", "verdict": "entails" | "does_not_entail", "reason" }] }

import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { z } from "zod/v4"
import { PinSchema } from "../lib/candidate-records"
import { getDb, type Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { refreshReview } from "../lib/dossier-records"
import { claimTexts } from "../lib/dossier-run"
import { getLiteratureTrace, getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"

const FileSchema = z.strictObject({
  run_id: z.string(),
  owner_id: z.string().min(1),
  confirmed_by: PinSchema,
  confirmations: z
    .array(
      z.strictObject({
        candidate_id: z.string(),
        claim: z.enum(["support", "contrary"]),
        pmid: z.string(),
        passage_index: z.number().int().nonnegative(),
        verdict: z.enum(["entails", "does_not_entail"]),
        reason: z.string().min(1),
      })
    )
    .min(1),
})
type ConfirmationsFile = z.output<typeof FileSchema>

/** The confirmations file, or exit 2: an unreadable or malformed file is a bad argument, not a refusal. */
function readConfirmations(path: string): ConfirmationsFile {
  try {
    return FileSchema.parse(JSON.parse(readFileSync(path, "utf8")))
  } catch (error) {
    console.error(`${path}: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}

/** The PGlite data dir the demo wrote, or the configured Neon database. */
function openDb(dir: string | undefined): Db {
  return dir === undefined ? getDb() : (drizzle(new PGlite(dir), { schema }) as unknown as Db)
}

/** Saves one confirmed copy of the newest trace of one claim of one candidate; its trace id. */
async function confirmClaim(db: Db, file: ConfirmationsFile, candidateId: string, claim: "support" | "contrary"): Promise<string> {
  const traces = await getLiteratureTraces(db, file.owner_id, file.run_id, candidateId)
  if (traces === null) throw new Error(`candidate ${candidateId}: not in the run`)
  const newest = traces.filter((t) => t.trace.claim.text === claimTexts(t.trace.claim.subject.drug_name, t.trace.claim.disease.name)[claim]).at(-1)
  if (newest === undefined) throw new Error(`candidate ${candidateId}: no ${claim} trace`)
  const loaded = await getLiteratureTrace(db, file.owner_id, file.run_id, candidateId, newest.traceId)
  if (loaded === null) throw new Error(`trace ${newest.traceId}: not readable`)
  const added = file.confirmations
    .filter((c) => c.candidate_id === candidateId && c.claim === claim)
    .map(({ pmid, passage_index, verdict, reason }) => ({ pmid, passage_index, verdict, reason, confirmed_by: file.confirmed_by }))
  const { claim: tracedClaim, judge, proposals, confirmations } = loaded.saved.trace
  const saved = await saveLiteratureTrace(db, file.owner_id, file.run_id, {
    candidateId,
    capture: loaded.capture,
    claim: tracedClaim,
    judge,
    proposals,
    confirmations: [...confirmations, ...added],
  })
  if (saved === null) throw new Error(`candidate ${candidateId}: the run is not the owner's`)
  return saved.traceId
}

async function main(): Promise<void> {
  const [path, dir] = process.argv.slice(2)
  if (path === undefined) {
    console.error("usage: confirm-010c.ts <confirmations.json> [<pglite-data-dir>]")
    process.exit(2)
  }
  const file = readConfirmations(path)
  const db = openDb(dir)
  const groups = [...new Set(file.confirmations.map((c) => `${c.candidate_id}|${c.claim}`))]
  for (const group of groups) {
    const [candidateId, claim] = group.split("|") as [string, "support" | "contrary"]
    console.log(`${candidateId} ${claim}: trace ${await confirmClaim(db, file, candidateId, claim)}`)
  }
  for (const candidateId of new Set(file.confirmations.map((c) => c.candidate_id))) {
    const review = await refreshReview(db, file.owner_id, file.run_id, candidateId)
    if (review === null) throw new Error(`candidate ${candidateId}: the run is not the owner's`)
    console.log(`${candidateId}: review ${review.reviewId} seq ${review.seq}`)
  }
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
