// 010c1, the Gate B guard (lib/gate-b-guard.ts; D7, failure case 6 at the guard): calibration and held-out dossier
// cases are refused for a product run by MONDO id or by PrimeKG family, unless the run is a locked evaluation; and the
// committed extract equals the frozen v3 manifest. Written from the slice contract by an independent author: the
// manifest sweep and the extract comparison are this file's own code.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { GateBGuardError, primekgGroupIdOf, requireRunPurpose } from "../lib/gate-b-guard"
import { CANDIDATE_FIXTURE, type Obj } from "./_dossier"

const readJson = (url: URL): Obj => JSON.parse(readFileSync(url, "utf8"))
const EXTRACT = readJson(new URL("../lib/recorded/gate-b-v3-blocked.json", import.meta.url))
const MANIFEST = readJson(new URL("../../services/stage1/gate_b/protocol_manifest.v3.json", import.meta.url))
const DOSSIER = (MANIFEST.cases as Obj[]).filter((c) => c.track === "dossier")
const BLOCKED = DOSSIER.filter((c) => c.partition !== "development")
const DEVELOPMENT = DOSSIER.filter((c) => c.partition === "development")
const RA = { mondoId: "MONDO:0008383", primekgGroupId: "8383" }

/** Every difference between an extract and the manifest's calibration and held-out dossier cases (empty: equal). */
function compareExtract(extract: Obj, manifest: Obj): string[] {
  const diffs: string[] = []
  const want = new Map<string, Obj>()
  for (const c of manifest.cases as Obj[]) if (c.track === "dossier" && c.partition !== "development") want.set(c.case_id, c)
  if (extract.manifest_hash !== manifest.manifest_hash) diffs.push("manifest_hash")
  if (extract.protocol_version !== manifest.protocol_version) diffs.push("protocol_version")
  const seen = new Set<string>()
  for (const c of extract.cases as Obj[]) {
    if (seen.has(c.case_id)) diffs.push(`${c.case_id}: listed twice`)
    seen.add(c.case_id)
    const m = want.get(c.case_id)
    if (!m) {
      diffs.push(`${c.case_id}: not a blocked dossier case`)
      continue
    }
    if (c.partition !== m.partition) diffs.push(`${c.case_id}: partition`)
    if (JSON.stringify([...c.family_ids].sort()) !== JSON.stringify([...m.family_ids].sort())) diffs.push(`${c.case_id}: family_ids`)
  }
  for (const id of want.keys()) if (!seen.has(id)) diffs.push(`${id}: missing`)
  return diffs
}

const refusedAs = (caseId: string, partition: string, via: "mondo_id" | "family") => (e: unknown) => {
  assert.ok(e instanceof GateBGuardError, `GateBGuardError, got ${String(e)}`)
  assert.deepEqual([e.kind, e.caseId, e.partition, e.via], ["held_out_disease", caseId, partition, via])
  return true
}

describe("the extract equals the frozen v3 manifest", () => {
  it("45 blocked dossier cases (5 calibration, 40 held out), the same ids, partitions, family ids and manifest hash", () => {
    assert.deepEqual(compareExtract(EXTRACT, MANIFEST), [])
    assert.equal(EXTRACT.cases.length, 45, "the sweep saw 45 cases")
    assert.equal(BLOCKED.length, 45)
    assert.deepEqual(
      [BLOCKED.filter((c) => c.partition === "calibration").length, BLOCKED.filter((c) => c.partition === "held_out").length],
      [5, 40]
    )
    assert.equal(EXTRACT.protocol_version, 3)
    assert.match(EXTRACT.manifest_hash, /^[0-9a-f]{64}$/)
  })
  it("the comparison flags a planted development case, a moved partition, a dropped family id and a changed hash", () => {
    const planted = structuredClone(EXTRACT)
    planted.cases.push({ case_id: DEVELOPMENT[0].case_id, partition: "held_out", family_ids: DEVELOPMENT[0].family_ids })
    assert.deepEqual(compareExtract(planted, MANIFEST), [`${DEVELOPMENT[0].case_id}: not a blocked dossier case`])
    const moved = structuredClone(EXTRACT)
    moved.cases[0].partition = moved.cases[0].partition === "held_out" ? "calibration" : "held_out"
    assert.deepEqual(compareExtract(moved, MANIFEST), [`${moved.cases[0].case_id}: partition`])
    const dropped = structuredClone(EXTRACT)
    dropped.cases[1].family_ids.pop()
    assert.deepEqual(compareExtract(dropped, MANIFEST), [`${dropped.cases[1].case_id}: family_ids`])
    const missing = structuredClone(EXTRACT)
    const gone = missing.cases.pop()
    assert.deepEqual(compareExtract(missing, MANIFEST), [`${gone.case_id}: missing`])
    assert.deepEqual(compareExtract({ ...structuredClone(EXTRACT), manifest_hash: "0".repeat(64) }, MANIFEST), ["manifest_hash"])
  })
  it("(D7) no development dossier case shares a PrimeKG family with a blocked one", () => {
    const blockedFamilies = new Set(BLOCKED.flatMap((c) => c.family_ids as string[]))
    assert.equal(DEVELOPMENT.length, 20)
    for (const d of DEVELOPMENT) for (const f of d.family_ids as string[]) assert.ok(!blockedFamilies.has(f), `${d.case_id} shares ${f}`)
  })
})

describe("requireRunPurpose", () => {
  it("refuses each of the 45 blocked case ids for a product run, via mondo_id (with and without a PrimeKG group)", () => {
    let n = 0
    for (const c of BLOCKED) {
      assert.throws(() => requireRunPurpose({ mondoId: c.case_id, primekgGroupId: null }, "product"), refusedAs(c.case_id, c.partition, "mondo_id"))
      // The id check comes first, even when the group would also match.
      const own = (c.family_ids as string[])[0].slice("primekg:".length)
      assert.throws(() => requireRunPurpose({ mondoId: c.case_id, primekgGroupId: own }, "product"), refusedAs(c.case_id, c.partition, "mondo_id"))
      n++
    }
    assert.equal(n, 45)
  })
  it("the error is an Error named for its kind", () => {
    const c = BLOCKED[0]
    try {
      requireRunPurpose({ mondoId: c.case_id, primekgGroupId: null }, "product")
      assert.fail("refused")
    } catch (e) {
      assert.ok(e instanceof Error)
      assert.ok(e instanceof GateBGuardError)
      assert.ok(!(e instanceof AssertionError))
    }
  })
  it("a development disease passes: rheumatoid arthritis (D1) with the recorded run's PrimeKG group, and every development case", () => {
    // The recorded result's primekg_group is null; its TxGNN node is RA's PrimeKG node.
    assert.equal(CANDIDATE_FIXTURE.result.txgnn.node.node_id, RA.primekgGroupId, "the recorded candidate result's PrimeKG node")
    assert.equal(requireRunPurpose(RA, "product"), undefined)
    assert.equal(requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: null }, "product"), undefined)
    for (const d of DEVELOPMENT) {
      // One development family id is a MONDO-keyed PrimeKG node (primekg:mondo:MONDO:0800504), not a numbered one: no group id takes that form.
      for (const f of d.family_ids as string[]) {
        const node = f.slice("primekg:".length)
        if (/^\d+(_\d+)*$/.test(node)) requireRunPurpose({ mondoId: d.case_id, primekgGroupId: node }, "product")
      }
    }
  })
  it("a development id whose PrimeKG group is a blocked family node is refused via family, naming the blocked case", () => {
    const c = BLOCKED.find((x) => (x.family_ids as string[]).some((f) => !f.includes("_")))!
    const node = (c.family_ids as string[]).find((f) => !f.includes("_"))!.slice("primekg:".length)
    assert.throws(() => requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: node }, "product"), refusedAs(c.case_id, c.partition, "family"))
  })
  it("a merged-node group (several node ids joined by _) is matched whole", () => {
    const c = BLOCKED.find((x) => (x.family_ids as string[]).some((f) => f.includes("_")))!
    const merged = (c.family_ids as string[]).find((f) => f.includes("_"))!.slice("primekg:".length)
    assert.ok(merged.split("_").length > 1)
    assert.throws(() => requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: merged }, "product"), refusedAs(c.case_id, c.partition, "family"))
    // A part of a merged node is not the node: the guard compares the manifest's family ids, not their pieces.
    const parts = merged.split("_")
    const blockedFamilies = new Set(BLOCKED.flatMap((x) => x.family_ids as string[]))
    const loose = parts.find((p) => !blockedFamilies.has(`primekg:${p}`))
    if (loose) requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: loose }, "product")
  })
  it("every blocked family id is refused via family for a development MONDO id", () => {
    let n = 0
    for (const c of BLOCKED) {
      for (const f of c.family_ids as string[]) {
        assert.throws(
          () => requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: f.slice("primekg:".length) }, "product"),
          (e: unknown) => e instanceof GateBGuardError && e.via === "family" && e.kind === "held_out_disease"
        )
        n++
      }
    }
    assert.ok(n >= 45)
  })
  it("locked_evaluation passes a blocked id and a blocked family", () => {
    for (const c of BLOCKED) {
      requireRunPurpose({ mondoId: c.case_id, primekgGroupId: (c.family_ids as string[])[0].slice("primekg:".length) }, "locked_evaluation")
      requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: (c.family_ids as string[])[0].slice("primekg:".length) }, "locked_evaluation")
    }
  })
  it("a null group checks the id only", () => {
    requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: null }, "product")
    const c = BLOCKED[BLOCKED.length - 1]
    assert.throws(() => requireRunPurpose({ mondoId: c.case_id, primekgGroupId: null }, "product"), refusedAs(c.case_id, c.partition, "mondo_id"))
  })
  it("a malformed MONDO id is an AssertionError, not a guard refusal", () => {
    for (const bad of ["", "MONDO:8383", "MONDO:00083830", "mondo:0008383", "MONDO_0008383", " MONDO:0008383", "MONDO:0008383 ", "DOID:0008383"]) {
      assert.throws(
        () => requireRunPurpose({ mondoId: bad, primekgGroupId: null }, "product"),
        (e: unknown) => e instanceof AssertionError && !(e instanceof GateBGuardError),
        JSON.stringify(bad)
      )
    }
  })
  it("a malformed PrimeKG group id is an AssertionError: prefixed, decimal, padded or empty", () => {
    for (const bad of ["8383.0", "primekg:8383", " 8383", "8383 ", "", "83 83", "8383_", "_8383", "8383__467", "-8383", "8383\n"]) {
      assert.throws(
        () => requireRunPurpose({ mondoId: RA.mondoId, primekgGroupId: bad }, "product"),
        (e: unknown) => e instanceof AssertionError && !(e instanceof GateBGuardError),
        JSON.stringify(bad)
      )
    }
  })
  it("with no PrimeKG group, a MONDO id that is a node of a blocked family is refused via family", () => {
    // MONDO:0003198 is no case of its own; primekg:3198 (a single-member node) is in held-out MONDO:0000541's family.
    assert.ok(!BLOCKED.some((c) => c.case_id === "MONDO:0003198"))
    assert.ok((BLOCKED.find((c) => c.case_id === "MONDO:0000541")!.family_ids as string[]).includes("primekg:3198"))
    assert.throws(() => requireRunPurpose({ mondoId: "MONDO:0003198", primekgGroupId: null }, "product"), refusedAs("MONDO:0000541", "held_out", "family"))
    // MONDO:0000467 is a member of the merged node primekg:467_468_1261_466_20744 in held-out MONDO:0000468's family.
    assert.throws(() => requireRunPurpose({ mondoId: "MONDO:0000467", primekgGroupId: null }, "product"), refusedAs("MONDO:0000468", "held_out", "family"))
    // locked_evaluation still passes both.
    requireRunPurpose({ mondoId: "MONDO:0003198", primekgGroupId: null }, "locked_evaluation")
    requireRunPurpose({ mondoId: "MONDO:0000467", primekgGroupId: null }, "locked_evaluation")
  })
  it("every member of a merged node counts, not only the first: MONDO:0001261 and MONDO:0020744 refused naming MONDO:0000468", () => {
    // primekg:467_468_1261_466_20744: 1261 is a middle part, 20744 the last; neither is a case of its own.
    for (const id of ["MONDO:0001261", "MONDO:0020744"]) {
      assert.ok(!BLOCKED.some((c) => c.case_id === id))
      assert.throws(() => requireRunPurpose({ mondoId: id, primekgGroupId: null }, "product"), refusedAs("MONDO:0000468", "held_out", "family"), id)
    }
  })
  it("the refusal says to choose another disease, and does not mention development cases", () => {
    for (const [mondoId, via] of [
      [BLOCKED[0].case_id, "mondo_id"],
      ["MONDO:0000467", "family"],
    ] as const) {
      try {
        requireRunPurpose({ mondoId, primekgGroupId: null }, "product")
        assert.fail(`${mondoId} refused`)
      } catch (e) {
        assert.ok(e instanceof GateBGuardError && e.via === via, String(e))
        assert.ok(e.message.includes("choose another disease"), e.message)
        assert.ok(!/development/i.test(e.message), e.message)
      }
    }
  })
})

describe("primekgGroupIdOf: the guard's group id from a candidate result (amendment 2)", () => {
  const fixture = (name: string) => readJson(new URL(`./fixtures/${name}`, import.meta.url))
  const familyOf = (mondoId: string) => DEVELOPMENT.find((c) => c.case_id === mondoId)!.family_ids as string[]
  it("rheumatoid arthritis (primekg_group null): the TxGNN node 8383, in RA's manifest family; the guard passes", () => {
    const f = fixture("candidate-ra-raw.recorded.json")
    assert.equal(f.result.primekg_group, null)
    const id = primekgGroupIdOf(f.result)
    assert.equal(id, "8383")
    assert.ok(familyOf("MONDO:0008383").includes(`primekg:${id}`))
    requireRunPurpose({ mondoId: f.result.disease.mondo_id, primekgGroupId: id }, "product")
  })
  it("Alzheimer disease (a merged node): the joined node id, verbatim in MONDO:0004975's manifest family; the guard passes", () => {
    const f = fixture("candidate-alz-raw-top1.recorded.json")
    const id = primekgGroupIdOf(f.result)
    assert.ok(id && id.includes("_"), `a merged node id, got ${id}`)
    assert.equal(id, f.result.primekg_group?.node_id ?? f.result.txgnn.node.node_id)
    assert.ok(familyOf("MONDO:0004975").includes(`primekg:${id}`))
    requireRunPurpose({ mondoId: f.result.disease.mondo_id, primekgGroupId: id }, "product")
  })
  it("primekg_group wins over the TxGNN node; neither gives null", () => {
    assert.equal(primekgGroupIdOf({ primekg_group: { node_id: "11" }, txgnn: { node: { node_id: "22" } } } as never), "11")
    assert.equal(primekgGroupIdOf({ primekg_group: null, txgnn: { node: { node_id: "22" } } } as never), "22")
    assert.equal(primekgGroupIdOf({ primekg_group: null, txgnn: null } as never), null)
  })
})
