// A real Postgres (PGlite, in-process) with the real migrations applied, for the run-storage tests.
// Not a test file (no .test suffix).

import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { fileURLToPath } from "node:url"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"

export async function newTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite()
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) })
  return { db: db as unknown as Db, close: () => client.close() }
}
