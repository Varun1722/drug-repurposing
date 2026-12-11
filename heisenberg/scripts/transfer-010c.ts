// Slice 010c3's analogue transfer: reads a recorded, human-approved transfer file, saves the transfer into the donor
// run (lib/analogue-transfer.ts saveTransfer, against the recorded family_withheld comparison of the file's profile),
// then appends the donor candidate's review with the transfer's two edges (refreshReview). A run with no donor
// candidate (the drug has no known_controls row) holds the rejected transfer only. A replay returns the same transfer.
// Exit 0 when saved, 1 on a refusal, 2 on bad arguments or a file that does not read or parse.
//
//   OWNER_ID=<owner> node --import tsx scripts/transfer-010c.ts <runId> <transfer.json> [<pglite-data-dir>]   (without a dir: DATABASE_URL)
//
// The file: { "candidate_id": uuid | null, "profile_id", "choice": { "kind": "use_as_analogue", "rank",
// "borrow": [ec id] | [] }, "transfer": TransferInput (donor_endpoint, support, counter, missing_link, decision, decided_by) }

import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { z } from "zod/v4"
import { saveTransfer, TransferChoiceSchema, TransferInputSchema } from "../lib/analogue-transfer"
import { getDb, type Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { refreshReview } from "../lib/dossier-records"

const FileSchema = z.strictObject({
  candidate_id: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    .nullable(),
  profile_id: z.string().regex(/^[0-9a-f]{16}$/),
  choice: TransferChoiceSchema,
  transfer: TransferInputSchema,
})

/** The file and its profile's recorded comparison, or exit 2: an unreadable or malformed file is a bad argument, not a refusal. */
function readInput(path: string): { file: z.output<typeof FileSchema>; comparison: unknown } {
  try {
    const file = FileSchema.parse(JSON.parse(readFileSync(path, "utf8")))
    const comparison: unknown = JSON.parse(readFileSync(new URL(`../lib/recorded/profile-comparison.${file.profile_id}.family_withheld.json`, import.meta.url), "utf8"))
    return { file, comparison }
  } catch (error) {
    console.error(`${path}: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}

async function main(): Promise<void> {
  const [runId, path, dir] = process.argv.slice(2)
  const ownerId = process.env.OWNER_ID?.trim() ?? ""
  if (runId === undefined || path === undefined || ownerId === "") {
    console.error("usage: OWNER_ID=<owner> transfer-010c.ts <runId> <transfer.json> [<pglite-data-dir>]")
    process.exit(2)
  }
  const { file, comparison } = readInput(path)
  // A PGlite client left open keeps the process alive: closed once the save and refresh end.
  const pg = dir === undefined ? null : new PGlite(dir)
  const db: Db = pg === null ? getDb() : (drizzle(pg, { schema }) as unknown as Db)
  try {
    const saved = await saveTransfer(db, ownerId, runId, { candidateId: file.candidate_id, comparison, choice: file.choice, transfer: file.transfer })
    if (saved === null) throw new Error(`run ${runId}: not the owner's`)
    const { decision } = saved.transfer
    console.log(`transfer ${saved.transferId}: ${decision.state}${decision.rejection === null ? "" : ` (${decision.rejection})`}`)
    if (file.candidate_id === null) return
    const review = await refreshReview(db, ownerId, runId, file.candidate_id)
    if (review === null) throw new Error(`run ${runId}: not the owner's`)
    console.log(`${file.candidate_id}: review ${review.reviewId} seq ${review.seq}`)
  } finally {
    await pg?.close()
  }
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
