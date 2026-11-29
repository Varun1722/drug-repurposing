// The shared cache of outside lookups (docs/upstream-rate-limits.md, layer 1), in the lookup_cache table.
// It only ever saves calls: when the database is missing or failing, reads find nothing and writes do
// nothing, so a run goes on with live lookups. Store answers only, never failures.

import { and, gt, inArray, lt, sql } from "drizzle-orm"
import { getDb } from "./db"
import { lookupCache } from "./db-schema"

export type CacheSource = "pubchem-name" | "chembl-stage"

const DAY_MS = 24 * 60 * 60 * 1000
const KEYS_PER_QUERY = 500
const PURGE_CHANCE = 0.01

/** The unexpired entries among `keys` (a null value is a stored "not found"). */
export async function readCache<T>(source: CacheSource, keys: string[]): Promise<Map<string, T>> {
  const hits = new Map<string, T>()
  if (keys.length === 0) return hits
  try {
    const db = getDb()
    for (let i = 0; i < keys.length; i += KEYS_PER_QUERY) {
      const rows = await db
        .select({ key: lookupCache.key, value: lookupCache.value })
        .from(lookupCache)
        .where(
          and(
            sql`${lookupCache.source} = ${source}`,
            inArray(lookupCache.key, keys.slice(i, i + KEYS_PER_QUERY)),
            gt(lookupCache.expiresAt, new Date())
          )
        )
      for (const row of rows) hits.set(row.key, row.value as T)
    }
  } catch (error) {
    console.error(`[lookup-cache] read failed (${source}), going on without the cache:`, error instanceof Error ? error.message : error)
  }
  return hits
}

/** Store answers for `ttlDays`; a later write for the same key replaces the old one. */
export async function writeCache(
  source: CacheSource,
  entries: { key: string; value: unknown; ttlDays: number }[]
): Promise<void> {
  // One row per key (Postgres refuses an upsert that names a key twice), in key order, so two requests
  // writing overlapping keys lock rows in the same order and cannot deadlock.
  entries = [...new Map(entries.map((e) => [e.key, e])).values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  if (entries.length === 0) return
  try {
    const db = getDb()
    const now = Date.now()
    for (let i = 0; i < entries.length; i += KEYS_PER_QUERY) {
      await db
        .insert(lookupCache)
        .values(
          entries.slice(i, i + KEYS_PER_QUERY).map((e) => ({
            source,
            key: e.key,
            value: e.value ?? null,
            expiresAt: new Date(now + e.ttlDays * DAY_MS),
          }))
        )
        .onConflictDoUpdate({
          target: [lookupCache.source, lookupCache.key],
          set: { value: sql`excluded.value`, expiresAt: sql`excluded.expires_at` },
        })
    }
    // Expired rows are only skipped by reads; about one write in a hundred clears them out.
    if (Math.random() < PURGE_CHANCE) await purgeExpiredCache()
  } catch (error) {
    console.error(`[lookup-cache] write failed (${source}):`, error instanceof Error ? error.message : error)
  }
}

/** Delete expired entries (any user's input becomes rows, so the table must not only grow). */
export async function purgeExpiredCache(): Promise<void> {
  try {
    await getDb().delete(lookupCache).where(lt(lookupCache.expiresAt, new Date()))
  } catch (error) {
    console.error("[lookup-cache] purge failed:", error instanceof Error ? error.message : error)
  }
}
