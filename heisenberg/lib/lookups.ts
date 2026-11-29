// Compound and stage lookups for one request (docs/upstream-rate-limits.md, layer 1). Each distinct drug
// name or InChIKey is asked once, the shared cache answers first, every answer is cached as soon as it
// arrives (so a request cut off later still leaves its work behind), ChEMBL is asked in batches, and
// failures are never cached. A failure comes back as { error } for the names or keys it concerns.

import { CHEMBL_BATCH, lookupStages } from "./chembl"
import { readCache, writeCache } from "./lookup-cache"
import { lookupSmiles, type PubChemCompound } from "./pubchem"
import type { Lookup, Stage } from "./types"

export type { Lookup }

const FOUND_DAYS = 30
const NOT_FOUND_DAYS = 7
/** Live PubChem lookups in flight at once for one request. */
const PUBCHEM_SLOTS = 3
/**
 * Each slot takes at least this long per lookup, so one request makes at most 4 lookups/s (PubChem allows 5
 * requests/s). A lookup of an unknown name can try up to 4 spellings 250 ms apart, so requests can briefly run higher.
 */
const PUBCHEM_MIN_MS = 750

// shortcut: pacing is per request; requests from many users together can still exceed PubChem's limit.
// Layer 2 of docs/upstream-rate-limits.md (one shared limiter) fixes that.

// Compatibility-normalized first, so look-alike characters (a full-width letter, the Kelvin sign) fold to
// the plain form before lowercasing; the result is both the cache key and the name sent to PubChem.
const nameKey = (name: string) => name.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** At most `slots` of the wrapped calls run at a time. */
function limiter(slots: number) {
  let running = 0
  const waiting: (() => void)[] = []
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= slots) await new Promise<void>((resolve) => waiting.push(resolve))
    else running++
    try {
      return await work()
    } finally {
      // Hand the slot straight to the next waiter, so the limit holds.
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}

export interface CompoundResolver {
  (name: string): Promise<Lookup<PubChemCompound | null>>
  /** Read the cache for many names in one query, before asking for them one by one. */
  prefetch(names: string[]): Promise<void>
}

/** PubChem compound by drug name (null: PubChem does not know it), for one request. */
export function compoundResolver(): CompoundResolver {
  const known = new Map<string, Promise<Lookup<PubChemCompound | null>>>()
  const slot = limiter(PUBCHEM_SLOTS)

  async function live(key: string): Promise<Lookup<PubChemCompound | null>> {
    return slot(async () => {
      const started = Date.now()
      try {
        // Exactly the key, never the spelling as sent: a cached answer is shared by all users, so every
        // spelling that maps to this key must get the same answer (case folding, odd Unicode, spacing).
        // PubChem name search and lookupSmiles's CID_ check both ignore case.
        const value = await lookupSmiles(key)
        await writeCache("pubchem-name", [{ key, value, ttlDays: value ? FOUND_DAYS : NOT_FOUND_DAYS }])
        return { value }
      } catch (error) {
        return { error }
      } finally {
        await delay(Math.max(0, PUBCHEM_MIN_MS - (Date.now() - started)))
      }
    })
  }

  const resolve = ((name: string) => {
    const key = nameKey(name)
    if (!key) return Promise.resolve({ value: null })
    let found = known.get(key)
    if (!found) {
      found = readCache<PubChemCompound | null>("pubchem-name", [key]).then((hits) =>
        hits.has(key) ? { value: hits.get(key) ?? null } : live(key)
      )
      known.set(key, found)
    }
    return found
  }) as CompoundResolver

  resolve.prefetch = async (names) => {
    const fresh = [...new Set(names.map(nameKey).filter((k) => k && !known.has(k)))]
    const hits = await readCache<PubChemCompound | null>("pubchem-name", fresh)
    for (const [key, value] of hits) known.set(key, Promise.resolve({ value }))
  }
  return resolve
}

/**
 * ChEMBL development stage by InChIKey, for one request ("unknown" for a key ChEMBL does not hold or a
 * value that is not an InChIKey). Each call sends the keys not asked before as batches; after a failed
 * batch no more are sent (an outage must not use up the route's time).
 */
export function stageResolver(): (inchiKeys: string[]) => Promise<Map<string, Lookup<Stage>>> {
  const known = new Map<string, Promise<Lookup<Stage>>>()
  let failure: { error: unknown } | undefined

  async function ask(keys: string[]): Promise<Map<string, Lookup<Stage>>> {
    const byKey = new Map<string, Lookup<Stage>>()
    for (const [key, value] of await readCache<Stage>("chembl-stage", keys)) byKey.set(key, { value })
    const missing = keys.filter((k) => !byKey.has(k))
    for (let i = 0; i < missing.length; i += CHEMBL_BATCH) {
      const batch = missing.slice(i, i + CHEMBL_BATCH)
      if (failure) {
        for (const key of batch) byKey.set(key, failure)
        continue
      }
      try {
        const stages = await lookupStages(batch)
        const toStore: { key: string; value: unknown; ttlDays: number }[] = []
        for (const key of batch) {
          const found = stages.get(key) ?? { value: "unknown" as Stage }
          byKey.set(key, found)
          if ("value" in found) toStore.push({ key, value: found.value, ttlDays: found.value === "unknown" ? NOT_FOUND_DAYS : FOUND_DAYS })
        }
        await writeCache("chembl-stage", toStore)
      } catch (error) {
        failure = { error }
        for (const key of batch) byKey.set(key, failure)
      }
    }
    return byKey
  }

  return async (inchiKeys) => {
    const fresh = [...new Set(inchiKeys.filter((k) => k && !known.has(k)))]
    if (fresh.length > 0) {
      const asked = ask(fresh)
      for (const key of fresh) known.set(key, asked.then((m) => m.get(key) ?? { value: "unknown" }))
    }
    const out = new Map<string, Lookup<Stage>>()
    for (const key of inchiKeys) out.set(key, key ? await known.get(key)! : { value: "unknown" })
    return out
  }
}

/** Every name at once (one cache read), keyed by the names as given. */
export async function resolveCompounds(names: string[]): Promise<Map<string, Lookup<PubChemCompound | null>>> {
  const resolve = compoundResolver()
  await resolve.prefetch(names)
  const results = await Promise.all(names.map((name) => resolve(name)))
  return new Map(names.map((name, i) => [name, results[i]]))
}

/** Every key at once, in ChEMBL batches. */
export function resolveStages(inchiKeys: string[]): Promise<Map<string, Lookup<Stage>>> {
  return stageResolver()(inchiKeys)
}
