// 009: GET /api/runs/{id}/dossier/{revision} answers a revision's stored bytes verbatim, and the two protected
// pages (/research-center/runs/{id}/dossier/{revision}, /research-center/runs/{id}/evidence/{evidenceId}) render
// from stored records only. Written from the slice contract and the shared interface by an independent author.
// Failure cases (8) authorization (401 signed out, 404 for another user's run or a bad id) and (10) report mode
// (fetch throwing and counted: 0 calls), invariant I7. A real Postgres (PGlite) with the real migrations.

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import type { ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import DossierPage from "../app/(chat-app)/research-center/runs/[id]/dossier/[revision]/page"
import EvidencePage from "../app/(chat-app)/research-center/runs/[id]/evidence/[evidenceId]/page"
import { GET, maxDuration } from "../app/api/runs/[id]/dossier/[revision]/route"
import { setAuthResolver } from "../lib/auth"
import { setDb } from "../lib/db"
import { DECISION_POLICY_SHA256 } from "../lib/dossier-registry"
import { exportDossier } from "../lib/dossier-export"
import {
  ARAVA_LABEL,
  CLAIMS,
  OTHER,
  OWNER,
  type NetworkBlock,
  type Obj,
  type Seeded,
  type Store,
  aravaClaim,
  at,
  blockNetwork,
  correction,
  correctionEntry,
  decisionEntry,
  esc,
  exportOptions,
  lock,
  neonStore,
  outcome,
  outcomeEntry,
  pgliteStore,
  saveOk,
  sha256,
  seedRun,
  storedBody,
  unverifiedClaim,
} from "./_dossier"

type Page = (props: {
  params: Promise<Record<string, string>>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) => Promise<ReactElement> | ReactElement
const UNCITED_TEXT = "Teriflunomide appears in a second candidate table for rheumatoid arthritis."
const OMITTED_REASON = "licence_not_in_rights_policy: CC0-1.0"
const DOSSIER_PAGE = DossierPage as unknown as Page
const EVIDENCE_PAGE = EvidencePage as unknown as Page

const signIn = (userId: string | null) =>
  setAuthResolver(async () => ({ isAuthenticated: userId !== null, userId }))
const get = (id: string, revision: string) =>
  GET(new Request(`http://localhost/api/runs/${id}/dossier/${revision}`), { params: Promise.resolve({ id, revision }) })
const isNotFound = (e: unknown) => {
  const digest = String((e as Obj)?.digest ?? (e as Obj)?.message ?? "")
  return /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(digest)
}

let s: Store
let seeded: Seeded
let other: Seeded
let network: NetworkBlock
let uncited: string
/** Evidence of a claim saved after both revisions: in the run, in neither revision. */
let late: string

before(async () => {
  network = blockNetwork()
  s = await pgliteStore()
  setDb(s.db)
  seeded = await seedRun(s.db)
  uncited = (await saveOk(s.db, OWNER, seeded.runId, unverifiedClaim(seeded.candidateId, UNCITED_TEXT))).claimId
  const d = await lock(s.db, OWNER, seeded.runId, seeded.candidateId, decisionEntry(seeded, DECISION_POLICY_SHA256))
  await outcome(s.db, OWNER, seeded.runId, d!.entryId, outcomeEntry(seeded))
  await correction(s.db, OWNER, seeded.runId, d!.entryId, correctionEntry())
  assert.equal((await exportDossier(s.db, OWNER, seeded.runId, exportOptions({ asOfSeq: 3 })))!.revision, 1)
  assert.equal((await exportDossier(s.db, OWNER, seeded.runId, exportOptions({ asOfSeq: 3, rights: { licences: [] } })))!.revision, 2)
  late = (await saveOk(s.db, OWNER, seeded.runId, aravaClaim(0, seeded.controlId))).evidenceIds[0]
  other = await seedRun(s.db, OTHER)
  await lock(s.db, OTHER, other.runId, other.candidateId, decisionEntry(other, DECISION_POLICY_SHA256))
  await exportDossier(s.db, OTHER, other.runId, exportOptions({ asOfSeq: 1 }))
})
after(async () => {
  setDb(null)
  setAuthResolver(null)
  await s.close()
  network.restore()
})
beforeEach(() => signIn(OWNER))
afterEach(() => setAuthResolver(null))

describe("GET /api/runs/{id}/dossier/{revision}", () => {
  it("answers the stored bytes verbatim with their sha256", async () => {
    const res = await get(seeded.runId, "1")
    assert.equal(res.status, 200)
    const row = await storedBody(s.pg, seeded.runId, 1)
    const bytes = Buffer.from(await res.arrayBuffer())
    assert.ok(bytes.equals(Buffer.from(row!.body, "utf8")), "the body is the stored body byte for byte")
    assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8")
    assert.equal(res.headers.get("x-content-sha256"), row!.body_sha256)
    assert.equal(sha256(bytes), row!.body_sha256)
  })

  it("reads a run id named in upper case the same", async () => {
    const res = await get(seeded.runId.toUpperCase(), "1")
    assert.equal(res.status, 200)
    assert.equal(await res.text(), (await storedBody(s.pg, seeded.runId, 1))!.body)
  })

  it("has maxDuration 30", () => assert.equal(maxDuration, 30))

  it("(8) 401 without a signed-in user", async () => {
    signIn(null)
    const res = await get(seeded.runId, "1")
    assert.equal(res.status, 401)
  })

  it("(8) 404 for another user's run, the same answer as a missing one", async () => {
    for (const id of [other.runId, randomUUID()]) {
      const res = await get(id, "1")
      assert.equal(res.status, 404)
      assert.deepEqual(await res.json(), { error: "Run not found." })
    }
  })

  for (const [what, id, revision] of [
    ["a run id that is not a UUID", "not-a-uuid", "1"],
    ["revision 0", null, "0"],
    ["a negative revision", null, "-1"],
    ["a fractional revision", null, "1.5"],
    ["an exponent", null, "1e0"],
    ["a word", null, "latest"],
    ["an empty revision", null, ""],
    ["a revision that does not exist", null, "3"],
  ] as const) {
    it(`(8) 404 for ${what}`, async () => {
      const res = await get(id ?? seeded.runId, revision)
      assert.equal(res.status, 404)
    })
  }

  it("503 when the database fails", async () => {
    const broken = await neonStore()
    broken.hook!.before = () => {
      throw new Error("the database is down")
    }
    setDb(broken.db)
    try {
      const res = await get(seeded.runId, "1")
      assert.equal(res.status, 503)
      assert.deepEqual(await res.json(), { error: "Run storage is unavailable." })
    } finally {
      setDb(s.db)
      await broken.close()
    }
  })
})

describe("the protected pages", () => {
  const render = async (page: Page, params: Record<string, string>, search: Record<string, string> = {}) =>
    renderToStaticMarkup(await page({ params: Promise.resolve(params), searchParams: Promise.resolve(search) }))
  const evidenceHref = (id: string, revision: number) => `href="/research-center/runs/${seeded.runId}/evidence/${id}?revision=${revision}"`

  it("the dossier page renders the revision: the uncited claim's id and every evidence link pinned to it (C4.1, C4.5)", async () => {
    const html = await render(DOSSIER_PAGE, { id: seeded.runId, revision: "1" })
    assert.ok(html.includes(uncited), "the uncited claim's id")
    for (const id of [seeded.linked.claimId, seeded.unverified.claimId, seeded.outcomeClaim.claimId]) assert.ok(html.includes(id), `cited claim ${id} (Amendment 4b)`)
    for (const id of [...seeded.linked.evidenceIds, ...seeded.outcomeClaim.evidenceIds]) assert.ok(html.includes(evidenceHref(id, 1)), id)
    const restricted = await render(DOSSIER_PAGE, { id: seeded.runId, revision: "2" })
    for (const id of seeded.linked.evidenceIds) assert.ok(restricted.includes(evidenceHref(id, 2)), id)
  })

  it("(8) the dossier page is not found for another user's run, a bad id or a missing revision", async () => {
    for (const params of [
      { id: other.runId, revision: "1" },
      { id: "not-a-uuid", revision: "1" },
      { id: seeded.runId, revision: "9" },
      { id: seeded.runId, revision: "x" },
    ]) {
      await assert.rejects(render(DOSSIER_PAGE, params), isNotFound, JSON.stringify(params))
    }
  })

  it("(T6) the evidence page shows the whole field, the passage marked, and the artifact's sha256", async () => {
    const e = CLAIMS.claims[0].evidence[0]
    const field = at({ results: [ARAVA_LABEL] }, e.locator.path) as string
    for (const search of [{}, { revision: "1" }] as Record<string, string>[]) {
      const html = await render(EVIDENCE_PAGE, { id: seeded.runId, evidenceId: seeded.linked.evidenceIds[0] }, search)
      assert.ok(html.includes(`${esc(field.slice(0, e.locator.start))}<mark>${esc(e.passage)}</mark>`), "the text before the passage, then the passage marked")
      assert.ok(html.includes(`<mark>${esc(e.passage)}</mark>${esc(field.slice(e.locator.end))}`), "the text after the passage")
      assert.ok(html.includes(CLAIMS.provenance.artifact_sha256), "the artifact's sha256 is shown")
      assert.ok(!html.includes(OMITTED_REASON))
    }
  })

  it("(C4.5) the evidence page of a revision whose rights leave the passage out shows the reason, not the text", async () => {
    const e = CLAIMS.claims[0].evidence[0]
    const html = await render(EVIDENCE_PAGE, { id: seeded.runId, evidenceId: seeded.linked.evidenceIds[0] }, { revision: "2" })
    assert.ok(html.includes(esc(OMITTED_REASON)), "the licence reason")
    assert.ok(!html.includes(esc(e.passage)) && !html.includes("<mark"), "no passage text")
    const field = at({ results: [ARAVA_LABEL] }, e.locator.path) as string
    assert.ok(!html.includes(esc(field.slice(0, e.locator.start))), "no field text")
  })

  it("(C4.5) the evidence page 404s for evidence not in the named revision, and shows it without one", async () => {
    for (const revision of ["1", "2"]) {
      await assert.rejects(render(EVIDENCE_PAGE, { id: seeded.runId, evidenceId: late }, { revision }), isNotFound, revision)
    }
    await assert.rejects(render(EVIDENCE_PAGE, { id: seeded.runId, evidenceId: seeded.linked.evidenceIds[0] }, { revision: "9" }), isNotFound)
    const html = await render(EVIDENCE_PAGE, { id: seeded.runId, evidenceId: late })
    assert.ok(html.includes(esc(CLAIMS.claims[0].evidence[0].passage)), "the full allowlist without a revision")
  })

  it("(8) the evidence page is not found for another user's evidence or a bad id", async () => {
    for (const params of [
      { id: other.runId, evidenceId: other.linked.evidenceIds[0] },
      { id: seeded.runId, evidenceId: other.linked.evidenceIds[0] },
      { id: seeded.runId, evidenceId: "not-a-uuid" },
      { id: "not-a-uuid", evidenceId: seeded.linked.evidenceIds[0] },
    ]) {
      await assert.rejects(render(EVIDENCE_PAGE, params), isNotFound, JSON.stringify(params))
    }
  })
})

describe("(10) report mode", () => {
  it("the route and both pages made no fetch (search, model, GPU, stage 1 or paid calls)", () => {
    assert.equal(network.calls(), 0)
  })
})

