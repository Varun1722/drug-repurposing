// The Gate B guard (slice 010c1, decision D7): product work never runs on a disease Gate B v3 holds back. A calibration
// or held-out dossier case, a disease that is a member of a PrimeKG node in such a case's family, or a disease whose
// PrimeKG group is such a node, is refused unless the purpose is the locked evaluation itself. Reads only
// lib/recorded/gate-b-v3-blocked.json, a committed extract of the frozen manifest (a test compares the two).
// shortcut: the guard checks one step (the disease's own node, or its membership of a family node); Gate B's freeze
// relates families up to two steps apart (gate_b_freeze._dossier_drop_reason). Upgrade if a product run needs the freeze's rule.

import { z } from "zod/v4"
import { assert } from "./assert"
import type { CombinedResult } from "./candidate-types"
import extract from "./recorded/gate-b-v3-blocked.json"

/** Every route passes `product`; no route accepts a purpose. */
export type RunPurpose = "product" | "locked_evaluation"
type Partition = "calibration" | "held_out"

/** Dossier cases the frozen v3 manifest holds back: 5 calibration and 40 held-out. */
const BLOCKED_CASES = { calibration: 5, held_out: 40 } as const
const MONDO_ID = /^MONDO:\d{7}$/
/** A PrimeKG disease node id: one MONDO number, or several joined by `_` on a merged node. */
const NODE_ID = /^\d+(_\d+)*$/
const FAMILY_PREFIX = "primekg:"

const ExtractSchema = z.strictObject({
  note: z.string(),
  source: z.literal("services/stage1/gate_b/protocol_manifest.v3.json"),
  protocol_version: z.literal(3),
  manifest_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cases: z.array(
    z.strictObject({
      case_id: z.string().regex(MONDO_ID),
      partition: z.enum(["calibration", "held_out"]),
      family_ids: z.array(z.string().regex(/^primekg:\d+(_\d+)*$/)).min(1),
    })
  ),
})

type BlockedCase = { caseId: string; partition: Partition }

/** The MONDO ids a PrimeKG node stands for, as services/stage1's crosswalk.mondo_ids_from_node_id makes them. */
function memberMondoIds(nodeId: string): string[] {
  return nodeId.split("_").map((part) => `MONDO:${String(Number(part)).padStart(7, "0")}`)
}

/** Each lookup keeps the first blocked case, in manifest order, that holds the key. */
function loadBlocked() {
  const { cases } = ExtractSchema.parse(extract)
  for (const partition of ["calibration", "held_out"] as const) {
    const count = cases.filter((c) => c.partition === partition).length
    assert(count === BLOCKED_CASES[partition], `gate-b-guard: ${count} ${partition} cases, expected ${BLOCKED_CASES[partition]}`)
  }
  const byMondo = new Map<string, BlockedCase>()
  const byMember = new Map<string, BlockedCase>()
  const byFamily = new Map<string, BlockedCase>()
  for (const c of cases) {
    assert(!byMondo.has(c.case_id), `gate-b-guard: case ${c.case_id} listed twice`)
    const blocked = { caseId: c.case_id, partition: c.partition }
    byMondo.set(c.case_id, blocked)
    for (const family of c.family_ids) {
      if (!byFamily.has(family)) byFamily.set(family, blocked)
      for (const member of memberMondoIds(family.slice(FAMILY_PREFIX.length))) if (!byMember.has(member)) byMember.set(member, blocked)
    }
  }
  return { byMondo, byMember, byFamily }
}

const BLOCKED = loadBlocked()

/** A disease Gate B holds back: `via` says whether its own id or its PrimeKG family matched. The message names only the case. */
export class GateBGuardError extends Error {
  name = "GateBGuardError"
  readonly kind = "held_out_disease"
  constructor(
    readonly caseId: string,
    readonly partition: Partition,
    readonly via: "mondo_id" | "family"
  ) {
    const which = via === "mondo_id" ? "the disease is" : "the disease is in the PrimeKG family of"
    super(
      `held_out_disease: ${which} Gate B v3 ${partition === "held_out" ? "held-out" : "calibration"} case ${caseId}; this disease is held back for Gate B's evaluation, so choose another disease`
    )
  }
}

/**
 * The PrimeKG node a candidate result resolved its disease to: `primekg_group.node_id`, else `txgnn.node.node_id` (RA's
 * result has no primekg_group; contract Amendment 2), else null.
 */
export function primekgGroupIdOf(result: Pick<CombinedResult, "primekg_group" | "txgnn">): string | null {
  return result.primekg_group?.node_id ?? result.txgnn?.node?.node_id ?? null
}

/**
 * Refuses (GateBGuardError) a disease that is a blocked case (checked first, via `mondo_id`), a member of a node in a
 * blocked case's family, or whose PrimeKG group, as `primekg:<node id>`, is in such a family (both via `family`),
 * unless the purpose is `locked_evaluation`. `primekgGroupId` comes from primekgGroupIdOf (possibly merged,
 * `467_468_…`); null: the result names no PrimeKG node, so the id and membership checks alone run. Both ids come from
 * our stored records, so a malformed one is a bug (AssertionError).
 */
export function requireRunPurpose(disease: { mondoId: string; primekgGroupId: string | null }, purpose: RunPurpose): void {
  const { mondoId, primekgGroupId } = disease
  assert(MONDO_ID.test(mondoId), "requireRunPurpose: mondoId is not MONDO:<7 digits>")
  // A prefixed or float-formatted id ("primekg:8383", "8383.0") would never match a family: the guard would pass it silently.
  assert(primekgGroupId === null || NODE_ID.test(primekgGroupId), "requireRunPurpose: primekgGroupId is not a bare PrimeKG node id")
  if (purpose === "locked_evaluation") return
  assert(purpose === "product", "requireRunPurpose: unknown purpose")
  const own = BLOCKED.byMondo.get(mondoId)
  if (own !== undefined) throw new GateBGuardError(own.caseId, own.partition, "mondo_id")
  // Stage 1 may resolve a disease to a node that does not list its own id, so both family checks run.
  const member = BLOCKED.byMember.get(mondoId)
  if (member !== undefined) throw new GateBGuardError(member.caseId, member.partition, "family")
  if (primekgGroupId === null) return
  const family = BLOCKED.byFamily.get(`${FAMILY_PREFIX}${primekgGroupId}`)
  if (family !== undefined) throw new GateBGuardError(family.caseId, family.partition, "family")
}
