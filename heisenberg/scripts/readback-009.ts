// Slice 009's independent readback: open a file-backed PGlite, re-read every stored dossier revision of one run,
// rebuild each from the stored records at its pinned positions with its schema revision's builder (1: 009, 2: 010c4),
// and compare the bytes. Offline: no network.
// Exit 0 when every revision matches, 1 on any difference or refusal, 2 on bad arguments.
//
//   node --import tsx scripts/readback-009.ts <pglite-data-dir> <owner-id> <run-id>

import { createHash } from "node:crypto"
import { pathToFileURL } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { buildDossier, buildDossierV2, loadDossierRecords, loadDossierRecordsV2, readDossierExport } from "../lib/dossier-export"

/** Every difference found, one line each; [] when every revision reads back byte for byte. */
export async function readback(dataDir: string, ownerId: string, runId: string): Promise<string[]> {
  const pg = new PGlite(dataDir)
  const db = drizzle(pg, { schema }) as unknown as Db
  const problems: string[] = []
  try {
    const stored = (
      await pg.query<{ revision: number; body: string; body_sha256: string; body_bytes: number }>(
        `SELECT e.revision, e.body, e.body_sha256, e.body_bytes FROM dossier_exports e JOIN runs r ON r.id = e.run_id
         WHERE r.id = $1 AND r.owner_id = $2 ORDER BY e.revision`,
        [runId, ownerId]
      )
    ).rows
    if (stored.length === 0) return [`run ${runId}: no stored revision for ${ownerId}`]
    for (const row of stored) {
      const where = `revision ${row.revision}`
      if (createHash("sha256").update(row.body, "utf8").digest("hex") !== row.body_sha256) problems.push(`${where}: body sha256 differs from its column`)
      if (Buffer.byteLength(row.body, "utf8") !== row.body_bytes) problems.push(`${where}: body bytes differ from its column`)
      try {
        const read = await readDossierExport(db, ownerId, runId, row.revision)
        if (read === null) problems.push(`${where}: readDossierExport gave null`)
        else if (read.body !== row.body || read.bodySha256 !== row.body_sha256) problems.push(`${where}: readDossierExport bytes differ from the stored row`)
      } catch (error) {
        problems.push(`${where}: readDossierExport refused: ${String(error)}`)
      }
      // Our own rebuild, from the positions and options the stored body records.
      try {
        const body = JSON.parse(row.body)
        const pin = { asOfSeq: body.as_of_seq, recordsAsOf: body.records_as_of }
        const options = {
          asOfSeq: body.as_of_seq,
          ordering: body.options.ordering,
          rights: body.options.rights,
          bytesMax: body.options.bytes_max,
          entriesMax: body.options.entries_max,
          revision: body.revision,
        }
        let rebuilt: string | null
        if (body.schema_revision === 2) {
          const records = await loadDossierRecordsV2(db, ownerId, runId, pin)
          rebuilt = records === null ? null : buildDossierV2(records, { ...options, schemaRevision: 2 })
        } else {
          const records = await loadDossierRecords(db, ownerId, runId, pin)
          rebuilt = records === null ? null : buildDossier(records, { ...options, schemaRevision: body.schema_revision })
        }
        if (rebuilt === null) problems.push(`${where}: run not readable by ${ownerId}`)
        else if (rebuilt !== row.body) problems.push(`${where}: rebuilt bytes differ from the stored body`)
      } catch (error) {
        problems.push(`${where}: rebuild refused: ${String(error)}`)
      }
    }
    return problems
  } finally {
    await pg.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dataDir, ownerId, runId] = process.argv.slice(2)
  if (!dataDir || !ownerId || !runId) {
    console.error("usage: node --import tsx scripts/readback-009.ts <pglite-data-dir> <owner-id> <run-id>")
    process.exit(2)
  }
  globalThis.fetch = (() => {
    throw new Error("readback is offline")
  }) as typeof fetch
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
  readback(dataDir, ownerId, runId).then(
    (problems) => {
      for (const p of problems) console.error(p)
      console.log(problems.length === 0 ? `run ${runId}: every revision reads back byte for byte` : `run ${runId}: ${problems.length} difference(s)`)
      process.exit(problems.length === 0 ? 0 : 1)
    },
    (error: unknown) => {
      console.error(error)
      process.exit(1)
    }
  )
}
