// For tests that call a paid route: those routes refuse to work without a run of the caller's
// (lib/runs.ts claimRunCall), so this signs in as user_test, points the app at a fresh in-process
// Postgres and creates one run. Not a test file.

import { setDb } from "../lib/db"
import { createRun } from "../lib/runs"
import { newTestDb } from "./_db"
import "./_signed-in"

export async function testRun(): Promise<{ runId: string; close: () => Promise<void> }> {
  const { db, close } = await newTestDb()
  setDb(db)
  const runId = await createRun(db, "user_test", "test disease")
  return {
    runId,
    close: async () => {
      setDb(null)
      await close()
    },
  }
}
