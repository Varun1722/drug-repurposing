// 009 failure case (6), the formal check's property (fast-check): buildDossier gives identical bytes for every
// permutation of the rows it is given. The rows come from loadDossierRecords over the demo run (3 candidates
// under one manifest, 4 claims on 2 candidates, 5 evidence over 2 artifacts, a decision, an outcome and a
// correction); the property shuffles every array of rows inside that value (an array whose items each carry a
// UUID id) and every Map, never the stored JSON payloads (arrays of plain values or of id-less objects).
// Written from the slice contract by an independent author, without reading the implementation.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import fc from "fast-check"

import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import { buildDossier, exportDossier, loadDossierRecords, readDossierExport } from "../lib/dossier-export"
import {
  type NetworkBlock,
  OWNER,
  type Obj,
  type Seeded,
  type Store,
  blockNetwork,
  correction,
  correctionEntry,
  decisionEntry,
  exportOptions,
  lock,
  outcome,
  outcomeEntry,
  pgliteStore,
  saveOk,
  seedRun,
  unverifiedClaim,
} from "./_dossier"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isRow = (v: unknown) =>
  v !== null && typeof v === "object" && !Array.isArray(v) && Object.values(v as Obj).some((x) => typeof x === "string" && UUID.test(x))

/** A deterministic generator from a seed (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: T[], next: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** A copy of `value` with every array of rows and every Map in a shuffled order; counts what it shuffled. */
function permute(value: unknown, next: () => number, seen: { arrays: number; maps: number }): unknown {
  if (Array.isArray(value)) {
    const items = value.map((v) => permute(v, next, seen))
    if (items.length > 1 && items.every(isRow)) {
      seen.arrays++
      return shuffled(items, next)
    }
    return items
  }
  if (value instanceof Map) {
    seen.maps++
    return new Map(shuffled([...value.entries()].map(([k, v]) => [k, permute(v, next, seen)] as const), next))
  }
  if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value as Obj).map(([k, v]) => [k, permute(v, next, seen)]))
}

describe("buildDossier is independent of row order", () => {
  let s: Store
  let seeded: Seeded
  let network: NetworkBlock
  before(async () => {
    network = blockNetwork()
    s = await pgliteStore()
    seeded = await seedRun(s.db)
    await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.controlId, "a claim on the known control"))
    const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
    await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
    await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
  })
  after(async () => {
    await s.close()
    network.restore()
    assert.equal(network.calls(), 0)
  })

  it("gives the stored revision's bytes for every permutation of the loaded rows", async () => {
    const options = exportOptions({ asOfSeq: 3 })
    const got = await exportDossier(s.db, OWNER, seeded.runId, options)
    const stored = (await readDossierExport(s.db, OWNER, seeded.runId, got!.revision))!.body
    const records = await loadDossierRecords(s.db, OWNER, seeded.runId, { asOfSeq: 3, recordsAsOf: "head" })
    assert.ok(records)
    const opts = { ...options, revision: got!.revision }
    assert.equal(buildDossier(records, opts), stored, "the pure build of the loaded rows is the stored body")
    assert.equal(buildDossier(records, opts), stored, "building does not change the rows it is given")

    const probe = { arrays: 0, maps: 0 }
    permute(records, rng(1), probe)
    assert.ok(probe.arrays + probe.maps >= 3, `the rows hold arrays of rows to permute (found ${probe.arrays} arrays, ${probe.maps} maps)`)

    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const permuted = permute(records, rng(seed), { arrays: 0, maps: 0 }) as typeof records
        assert.equal(buildDossier(permuted, opts), stored)
      }),
      { numRuns: 200 }
    )
  })
})
