// Fewer outside calls (docs/upstream-rate-limits.md, layer 1): the shared lookup cache in Postgres
// (lib/lookup-cache.ts), and PubChem and ChEMBL lookups that ask once per name or key and batch ChEMBL
// (lib/lookups.ts). PubChem and ChEMBL are faked; the cache runs on a real Postgres (PGlite).

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { setDb, type Db } from "../lib/db"
import { purgeExpiredCache, readCache, writeCache } from "../lib/lookup-cache"
import { compoundResolver, resolveCompounds, resolveStages } from "../lib/lookups"
import { instantTimers, mockFetch, res } from "./_fetch"
import { newTestDb } from "./_db"

let db: Db
let close: () => Promise<void>
let http: ReturnType<typeof mockFetch>
let timers: ReturnType<typeof instantTimers>
before(async () => void ({ db, close } = await newTestDb()))
after(() => close())
beforeEach(async () => {
  const { lookupCache } = await import("../lib/db-schema")
  await db.delete(lookupCache)
  setDb(db)
  timers = instantTimers()
  http = mockFetch({})
  console.log = () => {}
  console.error = () => {}
})
afterEach(() => {
  http.restore()
  timers.restore()
  setDb(null)
})

const KEY = (i: number) => `${String.fromCharCode(65 + (i % 26)).repeat(14)}-${String(i).padStart(10, "A").replace(/\d/g, (d) => "ABCDEFGHIJ"[Number(d)])}-N`
const props = (name: string, cid: number) => ({ CID: cid, CanonicalSMILES: `C${cid}`, IUPACName: name, MolecularFormula: "C", InChIKey: KEY(cid) })
/** PubChem by name: names in `known` are found (CID = their index + 1), "broken" fails, the rest are not found. */
function pubchem(known: string[]) {
  return ({ url }: { url: string }) => {
    const name = decodeURIComponent(url.split("compound/name/")[1].split("/")[0]).toLowerCase()
    if (name === "broken") return res(500)
    const i = known.indexOf(name)
    return i < 0 ? res(404, { Fault: { Code: "PUGREST.NotFound" } }) : res(200, { PropertyTable: { Properties: [props(name, i + 1)] } })
  }
}
/** ChEMBL batch lookup: every key is approved, except keys in `unknown` (not in ChEMBL) and `withdrawn` (flagged); `fail` makes the call 503. */
function chembl(opts: { unknown?: string[]; withdrawn?: string[]; fail?: boolean } = {}) {
  return ({ url }: { url: string }) => {
    if (opts.fail) return res(503)
    const keys = (new URL(url).searchParams.get("molecule_structures__standard_inchi_key__in") ?? "").split(",").filter(Boolean)
    const molecules = keys
      .filter((k) => !opts.unknown?.includes(k))
      .map((k) => ({ molecule_chembl_id: `CHEMBL_${k}`, max_phase: "4.0", withdrawn_flag: !!opts.withdrawn?.includes(k), molecule_structures: { standard_inchi_key: k } }))
    return res(200, { molecules, page_meta: { limit: 100, next: null, offset: 0, previous: null, total_count: molecules.length } })
  }
}

describe("lookup cache", () => {
  it("reads back what was written, including a 'not found' (null), per source", async () => {
    await writeCache("pubchem-name", [
      { key: "metformin", value: { cid: 4091 }, ttlDays: 30 },
      { key: "nothing", value: null, ttlDays: 7 },
    ])
    const hits = await readCache("pubchem-name", ["metformin", "nothing", "missing"])
    assert.deepEqual([...hits.entries()], [["metformin", { cid: 4091 }], ["nothing", null]])
    assert.equal((await readCache("chembl-stage", ["metformin"])).size, 0, "another source does not see it")
  })

  it("does not return an expired entry, and a later write replaces the old one", async () => {
    await writeCache("pubchem-name", [{ key: "old", value: 1, ttlDays: -1 }, { key: "x", value: 1, ttlDays: 30 }])
    await writeCache("pubchem-name", [{ key: "x", value: 2, ttlDays: 30 }])
    const hits = await readCache("pubchem-name", ["old", "x"])
    assert.deepEqual([...hits.entries()], [["x", 2]])
  })

  it("purging removes expired entries only", async () => {
    await writeCache("pubchem-name", [{ key: "old", value: 1, ttlDays: -1 }, { key: "new", value: 2, ttlDays: 30 }])
    await purgeExpiredCache()
    const { lookupCache } = await import("../lib/db-schema")
    assert.deepEqual((await db.select().from(lookupCache)).map((r) => r.key), ["new"])
  })

  it("with the database down, reads find nothing and writes do nothing, without throwing", async () => {
    setDb(null)
    delete process.env.DATABASE_URL
    assert.equal((await readCache("pubchem-name", ["a"])).size, 0)
    await writeCache("pubchem-name", [{ key: "a", value: 1, ttlDays: 30 }])
  })
})

describe("resolveCompounds", () => {
  it("asks PubChem once per distinct name (any case), and the next request finds the answers in the cache", async () => {
    http.restore()
    http = mockFetch({ "compound/name/": pubchem(["metformin", "aspirin"]) })
    const first = await resolveCompounds(["Metformin", "metformin", "ASPIRIN", "Unfindium"])
    const asked = (name: string) => http.calls.filter((c) => c.url.toLowerCase().includes(`compound/name/${name}`)).length
    assert.equal(asked("metformin"), 1, "Metformin and metformin are one lookup")
    assert.equal(asked("aspirin"), 1)
    assert.equal((first.get("Metformin") as { value: { cid: number } }).value.cid, 1)
    assert.deepEqual(first.get("metformin"), first.get("Metformin"))
    assert.deepEqual(first.get("Unfindium"), { value: null }, "not found is an answer, not an error")

    const callsBefore = http.calls.length
    const second = await resolveCompounds(["metformin", "aspirin", "unfindium"])
    assert.equal(http.calls.length, callsBefore, "all from the cache, including the not-found")
    assert.equal((second.get("aspirin") as { value: { cid: number } }).value.cid, 2)
  })

  it("a failed lookup is an error for that name only, and is not cached (the next request asks again)", async () => {
    http.restore()
    http = mockFetch({ "compound/name/": pubchem(["metformin"]) })
    const out = await resolveCompounds(["broken", "metformin"])
    assert.ok("error" in out.get("broken")!)
    assert.ok("value" in out.get("metformin")!)
    const before = http.count("compound/name/broken")
    await resolveCompounds(["broken"])
    assert.ok(http.count("compound/name/broken") > before)
  })

  it("stores each answer as soon as it arrives, so a request cut off later still leaves its answers cached", async () => {
    http.restore()
    http = mockFetch({ "compound/name/": pubchem(["metformin"]) })
    const lookup = compoundResolver()
    await lookup("metformin")
    assert.ok((await readCache("pubchem-name", ["metformin"])).has("metformin"))
  })

  it("sends PubChem the name as written: a CID_ name is looked up by CID, not cached as 'not found'", async () => {
    http.restore()
    http = mockFetch({
      "compound/cid/2244/": res(200, { PropertyTable: { Properties: [props("aspirin", 2244)] } }),
      "compound/name/": pubchem([]),
    })
    const out = await resolveCompounds(["CID_2244"])
    assert.equal((out.get("CID_2244") as { value: { cid: number } }).value.cid, 2244)
    assert.equal(http.count("compound/name/"), 0)
  })

  it("names that share a cache key get the same answer: a lowercase cid_ name cannot store 'not found' for CID_", async () => {
    http.restore()
    http = mockFetch({
      "compound/cid/2244/": res(200, { PropertyTable: { Properties: [props("aspirin", 2244)] } }),
      "compound/name/": pubchem([]),
    })
    const first = await resolveCompounds(["cid_2244"]) // sent first, by anyone
    assert.equal((first.get("cid_2244") as { value: { cid: number } }).value.cid, 2244)
    const later = await resolveCompounds(["CID_2244"])
    assert.equal((later.get("CID_2244") as { value: { cid: number } }).value.cid, 2244)
    assert.equal(http.count("compound/name/"), 0)
  })

  it("PubChem is sent exactly the cache key, so no spelling can store an answer that another spelling of the key would not get", async () => {
    http.restore()
    // Answers only the exact key; any other spelling sent to it would come back "not found" and be cached for everyone.
    http = mockFetch({
      "compound/name/": ({ url }) =>
        decodeURIComponent(url.split("compound/name/")[1].split("/")[0]) === "metformin"
          ? res(200, { PropertyTable: { Properties: [props("metformin", 4091)] } })
          : res(404, { Fault: { Code: "PUGREST.NotFound" } }),
    })
    const first = await resolveCompounds(["  METFORMIN  "])
    assert.equal((first.get("  METFORMIN  ") as { value: { cid: number } }).value.cid, 4091)
  })

  it("still works with the database down (no cache, live lookups)", async () => {
    setDb(null)
    delete process.env.DATABASE_URL
    http.restore()
    http = mockFetch({ "compound/name/": pubchem(["metformin"]) })
    assert.equal(((await resolveCompounds(["metformin"])).get("metformin") as { value: { cid: number } }).value.cid, 1)
  })
})

describe("resolveStages", () => {
  it("asks ChEMBL in batches of 50 for the distinct keys, and the next request finds them in the cache", async () => {
    http.restore()
    http = mockFetch({ "molecule.json": chembl({ unknown: [KEY(7)] }) })
    const keys = Array.from({ length: 120 }, (_, i) => KEY(i))
    const out = await resolveStages([...keys, KEY(0), KEY(1)])
    assert.equal(http.count("molecule.json"), 3, "120 keys: 50 + 50 + 20")
    assert.deepEqual(out.get(KEY(0)), { value: "approved" })
    assert.deepEqual(out.get(KEY(7)), { value: "unknown" }, "not in ChEMBL")
    const callsBefore = http.calls.length
    await resolveStages(keys)
    assert.equal(http.calls.length, callsBefore)
  })

  it("a failed batch is an error for its keys and is not cached; after a failure no more batches are sent", async () => {
    http.restore()
    http = mockFetch({ "molecule.json": chembl({ fail: true }) })
    const keys = Array.from({ length: 120 }, (_, i) => KEY(i))
    const out = await resolveStages(keys)
    assert.ok(keys.every((k) => "error" in out.get(k)!))
    const tried = http.count("molecule.json")
    assert.ok(tried >= 1 && tried <= 4, `one batch tried (with its retries), not all three: ${tried} calls`)
    http.restore()
    http = mockFetch({ "molecule.json": chembl() })
    await resolveStages([KEY(0)])
    assert.equal(http.count("molecule.json"), 1, "the failure was not cached")
  })

  it("a failed withdrawal check costs only that compound its stage; its batch and later batches still count", async () => {
    http.restore()
    http = mockFetch({ "molecule.json": chembl({ withdrawn: [KEY(1)] }), "drug_warning.json": res(500) })
    const keys = Array.from({ length: 60 }, (_, i) => KEY(i))
    const out = await resolveStages(keys)
    assert.ok("error" in out.get(KEY(1))!)
    assert.deepEqual(out.get(KEY(2)), { value: "approved" }, "same batch")
    assert.deepEqual(out.get(KEY(55)), { value: "approved" }, "later batch")
    assert.equal(http.count("molecule.json"), 2)
    assert.equal((await readCache("chembl-stage", [KEY(1)])).size, 0, "the failure is not cached")
  })

  it("ignores keys that are not InChIKeys (answer: unknown, no call)", async () => {
    const out = await resolveStages(["not-a-key"])
    assert.deepEqual(out.get("not-a-key"), { value: "unknown" })
    assert.equal(http.calls.length, 0)
  })
})
