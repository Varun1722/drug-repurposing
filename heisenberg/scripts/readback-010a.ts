// Slice 010a's independent readback: open the file-backed PGlite the demo wrote, with fetch throwing, read every
// stored trial search through getTrialSearches, and re-derive from the stored artifacts, with this file's own code,
// NCT02281799's status, whyStopped, hasResults and conditions, and each search's outcome state and total.
// Exit 0 when everything agrees, 1 on any difference or refusal, 2 on bad arguments.
//
//   node --import tsx scripts/readback-010a.ts <pglite-data-dir>

import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { pathToFileURL } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { getTrialSearches } from "../lib/trial-records"

type Obj = Record<string, any>
const STOPPED_TRIAL = "NCT02281799"
/** The contract's fixture facts for the stopped trial. */
const STOPPED_FACTS = { status: "WITHDRAWN", whyStopped: "No Participants Enrolled", hasResults: false, conditions: ["Pancreatitis", "Inflammatory Bowel Diseases"] }

/** Our own outcome rule (the contract's "Search outcome"), from request metadata and the stored page bytes. */
function deriveOutcome(search: Obj, artifact: (sha: string) => Obj | null): { state: string; total_count: number | null } {
  const requests = search.requests as Obj[]
  const pages = requests.filter((r) => r.kind === "page")
  const first = pages[0]
  const parsed = first?.state === "fetched" && first.artifact ? artifact(first.artifact.sha256) : null
  if (!parsed || typeof parsed.totalCount !== "number") {
    if (!first || first.state === "timeout" || (first.state === "not_requested" && first.reason === "deadline")) return { state: "timeout", total_count: null }
    if (first.state === "not_requested" && String(first.reason).startsWith("stopped: ")) return { state: "stopped", total_count: null }
    return { state: first.state, total_count: null }
  }
  const total = parsed.totalCount as number
  const listed = new Set<string>()
  for (const p of pages) {
    const body = p.state === "fetched" && p.artifact ? artifact(p.artifact.sha256) : null
    for (const s of (body?.studies ?? []) as Obj[]) {
      const id = s?.protocolSection?.identificationModule?.nctId
      if (typeof id === "string" && /^NCT\d{8}$/.test(id)) listed.add(id)
    }
  }
  // F5: zero matches only when the page says 0 and lists nothing.
  if (total === 0 && listed.size === 0) return { state: "zero_matches", total_count: 0 }
  const allFetched = requests.filter((r) => r.kind !== "version").every((r) => r.state === "fetched")
  return { state: allFetched && listed.size === total ? "matches" : "incomplete", total_count: total }
}

/** NCT02281799's stored fields against our own re-derivation from its stored bytes and the contract's facts. */
function checkStoppedTrial(at: string, search: Obj, raw: Obj | null): string[] {
  const study = (search.studies as Obj[]).find((s) => s.nct_id.value === STOPPED_TRIAL)
  if (!raw || !study) return [`${at}: ${STOPPED_TRIAL} missing its artifact or its study`]
  const st = raw.protocolSection.statusModule
  const derived = { status: st.overallStatus, whyStopped: st.whyStopped, hasResults: raw.hasResults === true, conditions: raw.protocolSection.conditionsModule.conditions }
  const stored = {
    status: study.status.overall_status.value,
    whyStopped: study.stopping_reason.state === "pinned" ? study.stopping_reason.value.value : undefined,
    hasResults: study.reported_outcome.state === "posted",
    conditions: (study.registration.conditions as Obj[]).map((c) => c.value),
  }
  const out: string[] = []
  if (!isDeepStrictEqual(stored, derived)) out.push(`${at}: ${STOPPED_TRIAL} stored ${JSON.stringify(stored)}, re-derived ${JSON.stringify(derived)}`)
  if (!isDeepStrictEqual(derived, STOPPED_FACTS)) out.push(`${at}: ${STOPPED_TRIAL} re-derived ${JSON.stringify(derived)}, the contract says ${JSON.stringify(STOPPED_FACTS)}`)
  return out
}

/** Every difference found, one line each; [] when everything agrees. */
export async function readback(dataDir: string): Promise<string[]> {
  const pg = new PGlite(dataDir)
  const db = drizzle(pg, { schema }) as unknown as Db
  const problems: string[] = []
  try {
    const content = new Map<string, Buffer>()
    for (const a of (await pg.query<{ sha256: string; content: Uint8Array }>(`SELECT sha256, content FROM evidence_artifacts`)).rows) {
      const bytes = Buffer.from(a.content)
      if (createHash("sha256").update(bytes).digest("hex") !== a.sha256) problems.push(`artifact ${a.sha256}: content does not hash to its key`)
      content.set(a.sha256, bytes)
    }
    const artifact = (sha: string): Obj | null => {
      const bytes = content.get(sha)
      if (!bytes) return null
      try {
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as Obj
      } catch {
        return null
      }
    }

    const owners = (
      await pg.query<{ owner_id: string; run_id: string; candidate_id: string }>(
        `SELECT DISTINCT r.owner_id, t.run_id, t.candidate_id FROM trial_searches t JOIN runs r ON r.id = t.run_id ORDER BY 1, 2, 3`
      )
    ).rows
    const drugs = new Set<string>()
    let stoppedSeen = 0
    for (const o of owners) {
      const where = `run ${o.run_id} candidate ${o.candidate_id}`
      let read
      try {
        read = await getTrialSearches(db, o.owner_id, o.run_id, o.candidate_id)
      } catch (error) {
        problems.push(`${where}: getTrialSearches refused: ${String(error)}`)
        continue
      }
      if (!read) {
        problems.push(`${where}: getTrialSearches gave null`)
        continue
      }
      for (const saved of read) {
        const search = saved.search as Obj
        const at = `${where} search ${saved.searchId}`
        drugs.add(search.options.query.intervention)
        const want = deriveOutcome(search, artifact)
        const got = { state: search.outcome.state, total_count: search.outcome.total_count }
        if (!isDeepStrictEqual(got, want)) problems.push(`${at}: outcome ${JSON.stringify(got)}, re-derived ${JSON.stringify(want)}`)

        const req = (search.requests as Obj[]).find((r) => r.kind === "study" && r.nct_id === STOPPED_TRIAL)
        if (!req?.artifact) continue
        stoppedSeen++
        problems.push(...checkStoppedTrial(at, search, artifact(req.artifact.sha256)))
      }
    }
    for (const drug of ["Azathioprine", "Teriflunomide"]) if (!drugs.has(drug)) problems.push(`no stored search for ${drug}`)
    if (stoppedSeen === 0) problems.push(`${STOPPED_TRIAL} not found in any stored search`)
    return problems
  } finally {
    await pg.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dataDir = process.argv[2]
  if (!dataDir) {
    console.error("usage: node --import tsx scripts/readback-010a.ts <pglite-data-dir>")
    process.exit(2)
  }
  let calls = 0
  globalThis.fetch = (() => {
    calls++
    throw new Error("readback is offline")
  }) as typeof fetch
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
  readback(dataDir).then(
    (problems) => {
      if (calls > 0) problems.push(`${calls} fetch calls`)
      for (const p of problems) console.error(p)
      console.log(problems.length === 0 ? "readback-010a: every stored trial search re-derives" : `readback-010a: ${problems.length} problem(s)`)
      process.exit(problems.length === 0 ? 0 : 1)
    },
    (error) => {
      console.error(`readback-010a failed: ${String(error)}`)
      process.exit(1)
    }
  )
}
