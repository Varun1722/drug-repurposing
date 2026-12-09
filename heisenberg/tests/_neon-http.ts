// drizzle's production driver (neon-http) over an in-process Postgres (PGlite with the real migrations).
// Each client call stands for one Neon HTTP request, so a test can count what a save costs, and the client
// has no transactions. `counter.statements` keeps every statement and its parameters, so a test can scan what a
// code path wrote (Neon's HTTP `transaction` is a batch; drizzle's neon-http throws on `transaction()`).
// Not a test file.

import { PGlite } from "@electric-sql/pglite"
import type { NeonQueryFunction } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-http"
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { fileURLToPath } from "node:url"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"

export async function newNeonHttpTestDb(): Promise<{ db: Db; pglite: PGlite; counter: { calls: number; statements: { sql: string; params: unknown[] }[] }; close: () => Promise<void> }> {
  const pglite = new PGlite()
  await migrate(pgliteDrizzle(pglite, { schema }), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) })
  const counter = { calls: 0, statements: [] as { sql: string; params: unknown[] }[] }
  const query = async (sql: string, params: unknown[] = [], opts?: { arrayMode?: boolean }) => {
    counter.calls++
    counter.statements.push({ sql, params })
    const r = await pglite.query(sql, params, { rowMode: opts?.arrayMode ? "array" : "object" })
    return { rows: r.rows, fields: r.fields, rowCount: r.affectedRows ?? r.rows.length, command: sql.trim().split(/\s+/)[0].toUpperCase() }
  }
  const client = Object.assign(query, {
    transaction: () => {
      throw new Error("no transactions over Neon HTTP in this test")
    },
  })
  const db = drizzle({ client: client as unknown as NeonQueryFunction<false, false>, schema })
  return { db: db as unknown as Db, pglite, counter, close: () => pglite.close() }
}
