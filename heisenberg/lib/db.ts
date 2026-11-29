// The database client. neon-http sends each statement as one HTTP request, which suits Vercel
// functions (no connection to keep open) but has no interactive transactions: write statements
// that are safe to repeat, or use db.batch. DATABASE_URL is Neon's pooled connection string.

import { neon } from "@neondatabase/serverless"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"
import { drizzle } from "drizzle-orm/neon-http"
import * as schema from "./db-schema"

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set")
    this.name = "DatabaseNotConfiguredError"
  }
}

let current: Db | undefined

/** The shared client, created on first use. Throws DatabaseNotConfiguredError without DATABASE_URL. */
export function getDb(): Db {
  if (current) return current
  const url = process.env.DATABASE_URL
  if (!url) throw new DatabaseNotConfiguredError()
  current = drizzle({ client: neon(url), schema })
  return current
}

/** Test seam: use another Drizzle Postgres database (PGlite in tests). Null goes back to Neon. */
export function setDb(db: Db | null): void {
  current = db ?? undefined
}
