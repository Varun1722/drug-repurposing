// For the tests that read a database from before migration 0007 with the CURRENT reader (getRunDetail selects every
// column of `runs`): the columns migration 0012 (008c) added to `runs`, written from local://008c-interface.md, so an
// "old" database can carry them without the later tables 0007 to 0012 create. A build before 0007 never wrote them, so
// they hold their defaults. Not a test file.

import type { PGlite } from "@electric-sql/pglite"

const ADDED = [
  ["mode", "text NOT NULL DEFAULT 'deep'"],
  ["estimate", "jsonb"],
  ["estimate_sha256", "text"],
  ["approved_estimate_sha256", "text"],
  ["approved_at", "timestamptz"],
  ["approval_basis", "text"],
  ["deadline_at", "timestamptz"],
  ["cancelled_at", "timestamptz"],
  ["stop_reason", "text"],
  ["stopped_at", "timestamptz"],
  ["reserved_microusd", "integer NOT NULL DEFAULT 0"],
  ["spent_microusd", "integer NOT NULL DEFAULT 0"],
  ["reserved_tokens", "integer NOT NULL DEFAULT 0"],
  ["in_flight", "integer NOT NULL DEFAULT 0"],
  ["overrun_microusd", "integer NOT NULL DEFAULT 0"],
] as const

export const addRunColumnsOf0012 = (pg: PGlite) =>
  pg.exec(`ALTER TABLE runs ${ADDED.map(([name, type]) => `ADD COLUMN IF NOT EXISTS ${name} ${type}`).join(", ")}`)

/** Before the real migration 0012 runs on this database: it adds these columns itself. */
export const dropRunColumnsOf0012 = (pg: PGlite) => pg.exec(`ALTER TABLE runs ${ADDED.map(([name]) => `DROP COLUMN IF EXISTS ${name}`).join(", ")}`)
