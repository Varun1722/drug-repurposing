// Slice 010c's decisions: reads a recorded, human-approved decisions file and locks each decision (v2, citing a
// dossier review of its candidate and edges of that review; a verdict other than the review's proposal needs a
// rationale starting "Override:"). A replay returns the same entry. Exit 0 when every decision is locked, 1 on a
// refusal, 2 on bad arguments or a file that does not read or parse (a v1 entry included).
//
//   OWNER_ID=<owner> node --import tsx scripts/decide-010c.ts <decisions.json> [<pglite-data-dir>]   (without a dir: DATABASE_URL)
//
// The file (no owner: the owner comes from OWNER_ID, never from the file): { "run_id", "decisions": [{ "candidate_id", "entry": DecisionV2 }] }

import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { z } from "zod/v4"
import { getDb, type Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { lockPrediction, type DecisionV2 } from "../lib/dossier-registry"

// The entry is checked in full by lockPrediction; the file's shape here, and a v2 entry (010c).
const FileSchema = z.strictObject({
  run_id: z.string(),
  decisions: z.array(z.strictObject({ candidate_id: z.string(), entry: z.looseObject({ schema_version: z.literal(2) }) })).min(1),
})

/** The decisions file, or exit 2: an unreadable or malformed file is a bad argument, not a refusal. */
function readDecisions(path: string): z.output<typeof FileSchema> {
  try {
    return FileSchema.parse(JSON.parse(readFileSync(path, "utf8")))
  } catch (error) {
    console.error(`${path}: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}

async function main(): Promise<void> {
  const [path, dir] = process.argv.slice(2)
  const ownerId = process.env.OWNER_ID?.trim() ?? ""
  if (path === undefined || ownerId === "") {
    console.error("usage: OWNER_ID=<owner> decide-010c.ts <decisions.json> [<pglite-data-dir>]")
    process.exit(2)
  }
  const file = readDecisions(path)
  // A PGlite client left open keeps the process alive: closed once the locks end.
  const pg = dir === undefined ? null : new PGlite(dir)
  const db: Db = pg === null ? getDb() : (drizzle(pg, { schema }) as unknown as Db)
  try {
    for (const d of file.decisions) {
      // Validated by lockPrediction (DecisionV2's schema, policy, review, edges and override rule) before any write.
      const locked = await lockPrediction(db, ownerId, file.run_id, { candidateId: d.candidate_id, entry: d.entry as unknown as DecisionV2 })
      if (locked === null) throw new Error(`run ${file.run_id}: not the owner's`)
      console.log(`${d.candidate_id}: entry ${locked.entryId} seq ${locked.seq} at ${locked.recordedAt}`)
    }
  } finally {
    await pg?.close()
  }
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
