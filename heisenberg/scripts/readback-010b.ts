// Slice 010b's independent readback: open the file-backed PGlite the demo wrote, with fetch throwing, read every
// stored literature trace through getLiteratureTraces, and re-derive with this file's own code: every artifact's
// hash, every title and Abstract passage text from the stored PubMed XML (and its sha256 in the trace), claim A's
// negated RESULTS sentence, each trace's resolution state and independent_observations from its records, lineage,
// studies and confirmations, and that no stored URL carries a credential.
// Exit 0 when everything agrees, 1 on any difference or refusal, 2 on bad arguments.
//
//   node --import tsx scripts/readback-010b.ts <pglite-data-dir>

import { createHash } from "node:crypto"
import { pathToFileURL } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { getLiteratureTraces } from "../lib/literature-records"

type Obj = Record<string, any>
const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")
/** The contract's fixture fact for claim A: 28724365's RESULTS keeps its negation (no-break spaces as recorded). */
const NEGATED =
  "occurred without significant changes in B cells (P\u00a0>\u00a00.05), T cells (P\u00a0>\u00a00.05) or tetanus antibody levels (P\u00a0>\u00a00.05)."

/** XML text content decoded by our own rules (tags dropped; numeric references and the five predefined entities). */
function decodeXml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

/** The title and each Abstract section of a stored record, in document order (OtherAbstract passages not re-derived). */
function ownPassages(xml: string): string[] {
  const title = /<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/.exec(xml)
  const abs = /<Abstract>([\s\S]*?)<\/Abstract>/.exec(xml)
  const sections = abs ? [...abs[1].matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map((m) => decodeXml(m[1])) : []
  return [title ? decodeXml(title[1]) : "", ...sections]
}

const empty = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && v.length === 0)
/** Not retracted, superseded, under concern or a notice. */
function clean(r: Obj): boolean {
  const l = r.lineage ?? {}
  return l.retracted === null && empty(l.superseded_by) && empty(l.concern) && l.notice === false
}

/**
 * The contract's resolution rule with the 2026-12-11 amendments, written here: linked when a clean available record
 * has a confirmed entails passage; else pending_review while any passage of a clean available record is unconfirmed;
 * else unresolved (0 observations).
 */
function deriveResolution(trace: Obj): { state: string; reason: string | null; independent_observations: number | null } {
  const records = trace.records as Obj[]
  const confirmations = trace.confirmations as Obj[]
  const key = (pmid: string, index: number) => `${pmid}/${index}`
  const entails = new Set(confirmations.filter((c) => c.verdict === "entails").map((c) => key(c.pmid, c.passage_index)))
  const confirmedAny = new Set(confirmations.map((c) => key(c.pmid, c.passage_index)))
  const open = records.filter((r) => r.state === "available" && clean(r))
  const subst = open.filter((r) => (r.passages as Obj[]).some((p) => entails.has(key(r.pmid, p.index))))
  if (subst.length > 0) {
    const keys = new Set(subst.map((r) => (trace.studies as Obj[]).find((s) => (s.pmids as string[]).includes(r.pmid))?.study_key ?? `?${r.pmid}`))
    return { state: "linked", reason: null, independent_observations: keys.size }
  }
  if (open.some((r) => (r.passages as Obj[]).some((p) => !confirmedAny.has(key(r.pmid, p.index))))) return { state: "pending_review", reason: null, independent_observations: null }
  const searchDone = ["matches", "zero_matches", "incomplete"].includes(trace.search.state)
  const unresolved = (reason: string) => ({ state: "unresolved", reason, independent_observations: 0 })
  if (!searchDone) return unresolved("search_not_completed")
  if (records.length === 0) return unresolved(trace.discovery.state === "failed" || trace.discovery.state === "not_run" ? "discovery_not_completed" : "no_record_found")
  if (!records.some((r) => r.state === "available")) return unresolved("no_available_record")
  return unresolved(entails.size > 0 ? "entailing_records_excluded" : "no_entailing_passage")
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
      if (sha256(bytes) !== a.sha256) problems.push(`artifact ${a.sha256}: content does not hash to its key`)
      content.set(a.sha256, bytes)
    }
    const owners = (
      await pg.query<{ owner_id: string; run_id: string; candidate_id: string }>(
        `SELECT DISTINCT r.owner_id, t.run_id, t.candidate_id FROM literature_traces t JOIN runs r ON r.id = t.run_id ORDER BY 1, 2, 3`
      )
    ).rows
    let traces = 0
    let negationSeen = 0
    for (const o of owners) {
      const where = `run ${o.run_id} candidate ${o.candidate_id}`
      let read
      try {
        read = await getLiteratureTraces(db, o.owner_id, o.run_id, o.candidate_id)
      } catch (error) {
        problems.push(`${where}: getLiteratureTraces refused: ${String(error)}`)
        continue
      }
      if (!read) {
        problems.push(`${where}: getLiteratureTraces gave null`)
        continue
      }
      for (const saved of read as unknown as Obj[]) {
        traces++
        const trace = saved.trace as Obj
        const at = `${where} trace ${saved.traceId}`
        if (sha256(canonical(trace)) !== saved.traceSha256) problems.push(`${at}: trace does not hash to its sha256`)
        for (const q of trace.requests as Obj[]) {
          if (/[?&](api_key|email)=/.test(q.url)) problems.push(`${at}: a stored URL carries a credential: ${q.url}`)
        }
        for (const r of trace.records as Obj[]) {
          if (r.state !== "available") continue
          const bytes = content.get(r.artifact?.sha256)
          if (!bytes) {
            problems.push(`${at}: ${r.pmid} artifact missing`)
            continue
          }
          const own = ownPassages(bytes.toString("utf8"))
          for (const p of r.passages as Obj[]) {
            if (p.kind === "other_abstract") continue
            const text = own[p.index]
            if (text === undefined || sha256(text) !== p.sha256) problems.push(`${at}: ${r.pmid}/${p.index} sha256 differs from the stored XML's text`)
            const shown = (saved.passages as Obj[]).find((x) => x.pmid === r.pmid && x.passage_index === p.index)
            if (shown?.text !== text) problems.push(`${at}: ${r.pmid}/${p.index} text read back differs from the stored XML's`)
            if (r.pmid === "28724365" && p.label === "RESULTS" && text?.includes(NEGATED)) negationSeen++
          }
        }
        const want = deriveResolution(trace)
        const got = { state: trace.resolution.state, reason: trace.resolution.reason, independent_observations: trace.resolution.independent_observations }
        if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${at}: resolution ${JSON.stringify(got)}, re-derived ${JSON.stringify(want)}`)
      }
    }
    if (traces === 0) problems.push("no stored literature trace")
    if (negationSeen === 0) problems.push("28724365's RESULTS with its negated sentence not found in any stored trace")
    return problems
  } finally {
    await pg.close()
  }
}

/** 007a's canonical JSON: keys in JavaScript's default order, arrays in order, no whitespace. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dataDir = process.argv[2]
  if (!dataDir) {
    console.error("usage: node --import tsx scripts/readback-010b.ts <pglite-data-dir>")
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
      console.log(problems.length === 0 ? "readback-010b: every stored literature trace re-derives" : `readback-010b: ${problems.length} problem(s)`)
      process.exit(problems.length === 0 ? 0 : 1)
    },
    (error) => {
      console.error(`readback-010b failed: ${String(error)}`)
      process.exit(1)
    }
  )
}
