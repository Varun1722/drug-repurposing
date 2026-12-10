// For tests that call a paid route: those routes refuse to work without a run of the caller's
// (lib/runs.ts claimRunCall), so this signs in as user_test, points the app at a fresh in-process
// Postgres and creates one run. Not a test file.

import { setDb } from "../lib/db"
import { lookupCache } from "../lib/db-schema"
import { createRun } from "../lib/runs"
import { newTestDb } from "./_db"
import "./_signed-in"

export async function testRun(): Promise<{
  runId: string
  close: () => Promise<void>
  /** Empty the shared lookup cache (lib/lookup-cache.ts), so a test that counts outside calls starts cold. */
  clearLookupCache: () => Promise<void>
}> {
  const { db, close } = await newTestDb()
  setDb(db)
  // 008c: a paid route needs an approved run; the browser approves on the researcher's behalf (run-session.ts).
  const runId = await createRun(db, "user_test", "test disease", undefined, { approve: true })
  return {
    runId,
    close: async () => {
      setDb(null)
      await close()
    },
    clearLookupCache: async () => {
      await db.delete(lookupCache)
    },
  }
}
