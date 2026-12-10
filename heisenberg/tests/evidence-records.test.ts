// 007b: claims about the example candidate (Teriflunomide EC:01600, saved by 007a) linked to passages in one
// stored public record, and reopened offline exactly as recorded. Written from the slice contract (docs/
// rolling-wave/heisenberg/slices/007-evidence-records.md, 007b) by an independent author: the Evidence JSON,
// the hashes and the passage lookups below are computed here, not taken from the code under test.
//
// The recorded case is tests/fixtures/claim-teriflunomide.recorded.json over the raw openFDA bytes in
// tests/fixtures/openfda-arava-label.raw.json. A real Postgres (PGlite) with the real migrations, and
// drizzle's production driver (neon-http) over it. The network is unreachable for the whole file.

import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import { AssertionError } from "../lib/assert"
import { saveRecordedCandidate } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import {
  CLAIM_TEXT_CHARS_MAX,
  EVIDENCE_ARTIFACT_BYTES_MAX,
  EVIDENCE_PER_CLAIM_MAX,
  EvidenceRecordError,
  PASSAGE_CHARS_MAX,
  type SaveClaimInput,
  type SavedClaim,
  getCandidateClaims,
  saveClaim,
} from "../lib/evidence-records"
import { createRun, deleteRun } from "../lib/runs"
import { newNeonHttpTestDb } from "./_neon-http"

type Obj = Record<string, any>
// The contract leaves the claim hash's exact input open; this is the implementer's stated reading of
// "the canonical JSON of the claim and its evidence records in order".
const claimSha256 = (claim: Obj, records: Obj[]) => sha256(canonical({ claim, evidence: records }))
type Saved = { claimId: string; evidenceIds: string[] }
type Store = { db: Db; pg: PGlite }

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url))
const CANDIDATE_FIXTURE = JSON.parse(fixture("candidate-ra.recorded.json").toString("utf8")) as Obj
const CLAIMS = JSON.parse(fixture("claim-teriflunomide.recorded.json").toString("utf8")) as Obj
const RAW = fixture("openfda-arava-label.raw.json")
const RAW_SHA256 = createHash("sha256").update(RAW).digest("hex")
const LABEL = (JSON.parse(RAW.toString("utf8")) as Obj).results[0] as Obj
const OWNER = "user_test"
const OTHER = "user_other"
const LINKED = 0
const UNVERIFIED = 1
/** Evidence items on the fixture's linked claim (3 at the time of writing). */
const L = CLAIMS.claims[LINKED].evidence.length as number

/** The contract's canonical JSON: keys in JavaScript's default string order, arrays in order, no whitespace. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")

/** Follow a locator path into a parsed value. */
const at = (root: unknown, path: (string | number)[]): unknown => path.reduce<any>((v, k) => (v == null ? undefined : v[k]), root)

/** One fixture claim as the save arguments, a fresh copy each time (tests edit it). */
function claimInput(n: number, candidateId: string, bytes: Uint8Array = RAW): Obj {
  const c = structuredClone(CLAIMS)
  const claim = c.claims[n]
  return {
    candidateId,
    text: claim.text,
    state: claim.state,
    unverifiedReason: claim.unverified_reason,
    evidence: claim.evidence.map((e: Obj) => ({
      source: c.source,
      artifact: { bytes: new Uint8Array(bytes), mediaType: "application/json" },
      terms: c.terms,
      dates: c.dates,
      normalizer: c.normalizer,
      locator: e.locator,
      passage: e.passage,
      conditions: e.conditions,
      direction: e.direction,
      units: e.units,
    })),
  }
}

/** Claim JSON v1 as the contract defines it, from the input alone. */
const expectedClaim = (i: Obj): Obj => ({ schema_version: 1, text: i.text, state: i.state, unverified_reason: i.unverifiedReason })

/** Evidence JSON v1 as the contract defines it, from the input alone. */
function expectedEvidence(e: Obj): Obj {
  const bytes = Buffer.from(e.artifact.bytes)
  return {
    schema_version: 1,
    assertion_class: "curated",
    source: e.source,
    terms: e.terms,
    artifact: { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, media_type: e.artifact.mediaType },
    locator: e.locator,
    passage: e.passage,
    dates: e.dates,
    conditions: e.conditions,
    direction: e.direction,
    units: e.units,
    normalizer: e.normalizer,
    validator: "passage_found",
    reviewer_state: "unreviewed",
  }
}

async function openStore(dataDir?: string): Promise<Store> {
  const pg = new PGlite(dataDir)
  const db = drizzle(pg, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  return { db: db as unknown as Db, pg }
}

/** [artifacts, claims, evidence] */
async function rowCounts(pg: PGlite): Promise<[number, number, number]> {
  const n = async (table: string) => (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n
  return [await n("evidence_artifacts"), await n("claim_records"), await n("evidence_records")]
}

/** The example candidate, saved through 007a. */
async function saveCandidate(db: Db, owner: string, runId: string): Promise<string> {
  const f = structuredClone(CANDIDATE_FIXTURE)
  const ids = await saveRecordedCandidate(db, owner, runId, {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: f.result,
    pick: { list: CLAIMS.candidate.list, drugEcId: CLAIMS.candidate.drug_ec_id },
    code: { web: { state: "pinned", value: "0123456789abcdef0123456789abcdef01234567" }, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  })
  assert.ok(ids)
  return ids.candidateId
}

// Invalid inputs are the point of several tests, so the input crosses as the declared type here.
const save = (db: Db, owner: string, runId: string, i: Obj) => saveClaim(db, owner, runId, i as SaveClaimInput)

async function saveOk(s: Store, runId: string, i: Obj): Promise<Saved> {
  const ids = await save(s.db, OWNER, runId, i)
  assert.ok(ids, "the claim saves")
  assert.equal(ids.evidenceIds.length, i.evidence.length)
  return ids
}

/** The reopened claim equals the input; each passage is the stored artifact's string at its locator. */
async function assertReopened(found: SavedClaim[] | null, ids: Saved, runId: string, i: Obj, pg: PGlite) {
  assert.ok(found, "the caller's candidate reopens")
  const c = found.find((x) => x.claimId === ids.claimId)
  assert.ok(c, "the saved claim is there")
  assert.deepEqual([c.claimId, c.runId, c.candidateId], [ids.claimId, runId, i.candidateId])
  assert.equal(canonical(c.claim), canonical(expectedClaim(i)))
  assert.deepEqual(
    c.evidence.map((e) => e.evidenceId),
    ids.evidenceIds
  )
  assert.equal(canonical(c.evidence.map((e) => e.record)), canonical(i.evidence.map(expectedEvidence)))

  const claimRow = (await pg.query<Obj>(`SELECT run_id, candidate_id, claim, claim_sha256 FROM claim_records WHERE id = $1`, [ids.claimId])).rows[0]
  assert.deepEqual([claimRow.run_id, claimRow.candidate_id], [runId, i.candidateId])
  assert.equal(canonical(claimRow.claim), canonical(expectedClaim(i)))
  assert.equal(claimRow.claim_sha256, claimSha256(expectedClaim(i), i.evidence.map(expectedEvidence)))

  for (const [n, evidenceId] of ids.evidenceIds.entries()) {
    const r = (await pg.query<Obj>(`SELECT run_id, claim_id, ordinal, artifact_sha256, record, record_sha256 FROM evidence_records WHERE id = $1`, [evidenceId])).rows[0]
    assert.deepEqual([r.run_id, r.claim_id, r.ordinal], [runId, ids.claimId, n])
    assert.equal(r.record_sha256, sha256(canonical(r.record)))
    assert.equal(r.record_sha256, sha256(canonical(expectedEvidence(i.evidence[n]))))

    const a = (await pg.query<Obj>(`SELECT bytes, media_type, content FROM evidence_artifacts WHERE sha256 = $1`, [r.artifact_sha256])).rows[0]
    const content = Buffer.from(a.content)
    const sent = Buffer.from(i.evidence[n].artifact.bytes)
    const sentSha256 = createHash("sha256").update(sent).digest("hex")
    assert.equal(createHash("sha256").update(content).digest("hex"), sentSha256, "the stored bytes hash to the sent bytes' sha256")
    assert.equal(r.artifact_sha256, sentSha256)
    assert.deepEqual([a.bytes, content.length, a.media_type], [sent.length, sent.length, "application/json"])
    assert.ok(content.equals(sent), "the stored artifact is the sent bytes, byte for byte")
    const { path, start, end } = r.record.locator
    const field = at(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content)), path)
    assert.equal(typeof field, "string")
    assert.equal((field as string).slice(start, end), r.record.passage, "the passage is at its locator in the stored artifact")
    assert.equal(r.record.passage, i.evidence[n].passage)
  }
}

const isKind = (kind: string) => (e: unknown) => e instanceof EvidenceRecordError && e.kind === kind
const code = (expected: string) => (e: unknown) => e instanceof Error && "code" in e && e.code === expected

const ABORT_EVIDENCE_INSERT = `
  CREATE FUNCTION abort_evidence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'aborted by test'; END $$;
  CREATE TRIGGER abort_evidence BEFORE INSERT ON evidence_records FOR EACH ROW EXECUTE FUNCTION abort_evidence();`
const DROP_ABORT = `DROP TRIGGER abort_evidence ON evidence_records; DROP FUNCTION abort_evidence();`

/** A statement aborted after the claim insert writes nothing, the artifact included (both drivers). */
async function assertRollback(s: Store, runId: string, candidateId: string) {
  await s.pg.exec(ABORT_EVIDENCE_INSERT)
  try {
    // drizzle wraps the database error ("Failed query"); the trigger's message is its cause.
    await assert.rejects(save(s.db, OWNER, runId, claimInput(LINKED, candidateId)), (e) => e instanceof Error && /aborted by test/.test(String(e.cause)))
    assert.deepEqual(await rowCounts(s.pg), [0, 0, 0], "no artifact or claim without its evidence")
  } finally {
    await s.pg.exec(DROP_ABORT)
  }
  assert.ok(await save(s.db, OWNER, runId, claimInput(LINKED, candidateId)), "the same save works once the trigger is gone")
}

/** Saving twice gives the same ids and no copies (both drivers). */
async function assertRepeat(s: Store, runId: string, candidateId: string) {
  const linked = await saveOk(s, runId, claimInput(LINKED, candidateId))
  const unverified = await saveOk(s, runId, claimInput(UNVERIFIED, candidateId))
  assert.deepEqual(await saveOk(s, runId, claimInput(LINKED, candidateId)), linked)
  assert.deepEqual(await saveOk(s, runId, claimInput(UNVERIFIED, candidateId)), unverified)
  assert.deepEqual(await rowCounts(s.pg), [1, 2, L])
  assert.equal((await getCandidateClaims(s.db, OWNER, runId, candidateId))?.length, 2)
}

let realFetch: typeof fetch
before(() => {
  realFetch = globalThis.fetch
  globalThis.fetch = (() => {
    throw new Error("the network is unreachable in this test")
  }) as typeof fetch
})
after(() => void (globalThis.fetch = realFetch))

describe("the fixture", () => {
  it("is the recorded openFDA response, and each recorded passage is at its locator", () => {
    assert.equal(RAW.length, CLAIMS.provenance.artifact_bytes)
    assert.equal(RAW_SHA256, CLAIMS.provenance.artifact_sha256)
    for (const e of CLAIMS.claims[LINKED].evidence) assert.equal((at({ results: [LABEL] }, e.locator.path) as string).slice(e.locator.start, e.locator.end), e.passage)
  })
})

describe("the recorded claims, saved and reopened through a new database connection", () => {
  let dataDir: string
  before(() => void (dataDir = mkdtempSync(join(tmpdir(), "evidence-records-"))))
  after(() => rmSync(dataDir, { recursive: true, force: true }))

  it("reopens both claims, their evidence and the artifact exactly as recorded, with the network unreachable", async () => {
    const first = await openStore(dataDir)
    const runId = await createRun(first.db, OWNER, "rheumatoid arthritis")
    const candidateId = await saveCandidate(first.db, OWNER, runId)
    const inputs = [claimInput(LINKED, candidateId), claimInput(UNVERIFIED, candidateId)]
    const saved: Saved[] = []
    for (const i of inputs) saved.push(await saveOk(first, runId, i))
    assert.equal(saved[UNVERIFIED].evidenceIds.length, 0)
    await first.pg.close()

    const pg = new PGlite(dataDir)
    try {
      const found = await getCandidateClaims(drizzle(pg, { schema }) as unknown as Db, OWNER, runId, candidateId)
      assert.equal(found?.length, 2)
      for (const [n, i] of inputs.entries()) await assertReopened(found, saved[n], runId, i, pg)
      const unverified = found!.find((c) => c.claimId === saved[UNVERIFIED].claimId)!
      assert.deepEqual([unverified.claim.state, unverified.claim.unverified_reason], ["unverified", CLAIMS.claims[UNVERIFIED].unverified_reason])
      assert.deepEqual(await rowCounts(pg), [1, 2, L])
      assert.deepEqual((await pg.query<Obj>(`SELECT sha256, bytes FROM evidence_artifacts`)).rows, [
        { sha256: CLAIMS.provenance.artifact_sha256, bytes: CLAIMS.provenance.artifact_bytes },
      ])
    } finally {
      await pg.close()
    }
  })
})

describe("saving and reading claims", () => {
  let s: Store
  let runId: string
  let candidateId: string
  before(async () => void (s = await openStore()))
  after(() => s.pg.close())
  beforeEach(async () => {
    await s.pg.exec(`TRUNCATE runs CASCADE; TRUNCATE evidence_artifacts CASCADE`)
    runId = await createRun(s.db, OWNER, "rheumatoid arthritis")
    candidateId = await saveCandidate(s.db, OWNER, runId)
  })

  it("gives [] for a candidate with no claims", async () => {
    assert.deepEqual(await getCandidateClaims(s.db, OWNER, runId, candidateId), [])
  })

  describe("ownership", () => {
    it("refuses another user's run: save null, read null, nothing written", async () => {
      const theirs = await createRun(s.db, OTHER, "lupus")
      const theirCandidate = await saveCandidate(s.db, OTHER, theirs)
      assert.equal(await save(s.db, OWNER, theirs, claimInput(LINKED, theirCandidate)), null)
      assert.equal(await getCandidateClaims(s.db, OWNER, theirs, theirCandidate), null)
      assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
    })

    it("refuses another user's candidate in the caller's run: save null, read null, nothing written", async () => {
      const theirs = await createRun(s.db, OTHER, "lupus")
      const theirCandidate = await saveCandidate(s.db, OTHER, theirs)
      assert.equal(await save(s.db, OWNER, runId, claimInput(LINKED, theirCandidate)), null)
      assert.equal(await getCandidateClaims(s.db, OWNER, runId, theirCandidate), null)
      assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
    })

    it("does not show another user the caller's claims", async () => {
      await saveOk(s, runId, claimInput(LINKED, candidateId))
      assert.equal(await getCandidateClaims(s.db, OTHER, runId, candidateId), null)
    })

    it("refuses a candidate from the caller's other run: save null, read null, nothing written", async () => {
      const second = await createRun(s.db, OWNER, "lupus")
      const secondCandidate = await saveCandidate(s.db, OWNER, second)
      assert.equal(await save(s.db, OWNER, runId, claimInput(LINKED, secondCandidate)), null)
      assert.equal(await getCandidateClaims(s.db, OWNER, runId, secondCandidate), null)
      assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
    })

    for (const [what, run, cand] of [
      ["a missing run", () => randomUUID(), () => candidateId],
      ["a run id that is not a UUID", () => "not-a-uuid", () => candidateId],
      ["a missing candidate", () => runId, () => randomUUID()],
      ["a candidate id that is not a UUID", () => runId, () => "EC:01600"],
    ] as const) {
      it(`gives null for ${what}, on save and on read, and writes nothing`, async () => {
        assert.equal(await save(s.db, OWNER, run(), claimInput(LINKED, cand())), null)
        assert.equal(await getCandidateClaims(s.db, OWNER, run(), cand()), null)
        assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
      })
    }

    it("reads a run named in upper case the same as in lower case", async () => {
      assert.deepEqual(await getCandidateClaims(s.db, OWNER, runId.toUpperCase(), candidateId), [], "an owned candidate with no claims")
      await saveOk(s, runId, claimInput(LINKED, candidateId))
      await saveOk(s, runId, claimInput(UNVERIFIED, candidateId))
      const lower = await getCandidateClaims(s.db, OWNER, runId, candidateId)
      assert.equal(lower?.length, 2)
      assert.deepEqual(await getCandidateClaims(s.db, OWNER, runId.toUpperCase(), candidateId), lower)
    })
  })

  describe("locators that do not lead to the passage (dangling, nothing written)", () => {
    const ind = LABEL.indications_and_usage[0] as string
    const cases: [string, (e: Obj) => void][] = [
      ["a path to a missing field", (e) => void (e.locator.path = ["results", 0, "no_such_section", 0])],
      ["a path past the end of an array", (e) => void (e.locator.path = ["results", 1, "indications_and_usage", 0])],
      ["a path to an array, not a string", (e) => void (e.locator.path = ["results", 0, "indications_and_usage"])],
      ["a path to an object, not a string", (e) => void (e.locator.path = ["results", 0, "openfda"])],
      ["an end outside the string", (e) => Object.assign(e, { locator: { ...e.locator, start: ind.length - 10, end: ind.length + 1 }, passage: ind.slice(ind.length - 10) })],
      ["a negative start", (e) => Object.assign(e, { locator: { ...e.locator, start: -1 } })],
      ["start equal to end", (e) => Object.assign(e, { locator: { ...e.locator, start: 24, end: 24 }, passage: "" })],
      ["start after end", (e) => Object.assign(e, { locator: { ...e.locator, start: 109, end: 24 } })],
      ["a passage with one character changed", (e) => void (e.passage = e.passage.replace("(RA).", "(RA)!"))],
      ["a passage one character short", (e) => void (e.passage = e.passage.slice(0, -1))],
      ["a locator shifted by one character", (e) => void (e.locator = { ...e.locator, start: 25, end: 110 })],
    ]
    for (const [what, edit] of cases) {
      it(`dangling: ${what}`, async () => {
        const i = claimInput(LINKED, candidateId)
        edit(i.evidence[0])
        await assert.rejects(save(s.db, OWNER, runId, i), isKind("dangling"))
        assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
      })
    }
  })

  describe("rights", () => {
    it("refuses a licence not on the list (restricted, nothing written), then saves the same claim as unverified with that reason", async () => {
      const i = claimInput(LINKED, candidateId)
      for (const e of i.evidence) e.terms = { licence: "CC-BY-NC-4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/" }
      await assert.rejects(save(s.db, OWNER, runId, i), isKind("restricted"))
      assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])

      const u = { ...claimInput(LINKED, candidateId), state: "unverified", unverifiedReason: "source licence CC-BY-NC-4.0 is not redistributable", evidence: [] }
      const ids = await saveOk(s, runId, u)
      assert.deepEqual(await rowCounts(s.pg), [0, 1, 0])
      await assertReopened(await getCandidateClaims(s.db, OWNER, runId, candidateId), ids, runId, u, s.pg)
    })
  })

  describe("caps (over_cap, nothing written)", () => {
    it("has the contract's limits", () => {
      assert.deepEqual(
        [EVIDENCE_ARTIFACT_BYTES_MAX, PASSAGE_CHARS_MAX, CLAIM_TEXT_CHARS_MAX, EVIDENCE_PER_CLAIM_MAX],
        [1024 * 1024, 2000, 1000, 8]
      )
    })

    for (const [what, fill] of [
      ["not JSON", 0x78],
      ["not even UTF-8", 0xff],
    ] as const) {
      it(`refuses an artifact over 1 MiB before parsing it, when it is ${what}`, async () => {
        const i = claimInput(LINKED, candidateId, Buffer.alloc(EVIDENCE_ARTIFACT_BYTES_MAX + 1, fill))
        await assert.rejects(save(s.db, OWNER, runId, i), isKind("over_cap"))
        assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
      })
    }

    const pk = LABEL.pharmacokinetics[0] as string
    const longPassage = (e: Obj, n: number) => Object.assign(e, { locator: { path: ["results", 0, "pharmacokinetics", 0], start: 0, end: n }, passage: pk.slice(0, n) })

    it("refuses a passage of 2,001 characters that is at its locator", async () => {
      const i = claimInput(LINKED, candidateId)
      longPassage(i.evidence[1], PASSAGE_CHARS_MAX + 1)
      await assert.rejects(save(s.db, OWNER, runId, i), isKind("over_cap"))
      assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
    })

    it("saves a passage of exactly 2,000 characters", async () => {
      const i = claimInput(LINKED, candidateId)
      longPassage(i.evidence[1], PASSAGE_CHARS_MAX)
      const ids = await saveOk(s, runId, i)
      await assertReopened(await getCandidateClaims(s.db, OWNER, runId, candidateId), ids, runId, i, s.pg)
    })

    it("refuses claim text of 1,001 characters, and counts UTF-16 units", async () => {
      const i = claimInput(UNVERIFIED, candidateId)
      i.text = "x".repeat(CLAIM_TEXT_CHARS_MAX + 1)
      await assert.rejects(save(s.db, OWNER, runId, i), isKind("over_cap"))
      i.text = "€".repeat(CLAIM_TEXT_CHARS_MAX) // 1,000 units, 3,000 UTF-8 bytes: within the cap
      await saveOk(s, runId, i)
      assert.deepEqual(await rowCounts(s.pg), [0, 1, 0])
    })

    it("refuses 9 evidence records, and saves 8 over one stored artifact", async () => {
      const i = claimInput(LINKED, candidateId)
      const one = i.evidence[0]
      i.evidence = Array.from({ length: EVIDENCE_PER_CLAIM_MAX + 1 }, () => structuredClone(one))
      await assert.rejects(save(s.db, OWNER, runId, i), isKind("over_cap"))
      assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])

      i.evidence.pop()
      const ids = await saveOk(s, runId, i)
      assert.deepEqual(await rowCounts(s.pg), [1, 1, 8], "the same artifact passed eight times is stored once")
      await assertReopened(await getCandidateClaims(s.db, OWNER, runId, candidateId), ids, runId, i, s.pg)
    })
  })

  describe("input that is refused (invalid, nothing written)", () => {
    const invalidUtf8 = Buffer.from(RAW)
    invalidUtf8[RAW.indexOf("sanofi")] = 0xff // outside both passages
    const cases: [string, (i: Obj) => void, number?][] = [
      ["a linked claim with no evidence", (i) => void (i.evidence = [])],
      ["an unverified claim with evidence", (i) => Object.assign(i, { state: "unverified", unverifiedReason: "a reason" })],
      ["a linked claim with a reason", (i) => void (i.unverifiedReason = "a reason")],
      ["an unverified claim with no reason", (i) => void (i.unverifiedReason = null), UNVERIFIED],
      ["an unverified claim with an empty reason", (i) => void (i.unverifiedReason = ""), UNVERIFIED],
      ["an unknown state", (i) => void (i.state = "supported")],
      ["an assertion_class input", (i) => void (i.evidence[0].assertion_class = "curated")],
      ["an assertion_class input on the claim", (i) => void (i.assertion_class = "curated")],
      ["an unknown field on the claim", (i) => void (i.supported = true)],
      ["an unknown field on the evidence", (i) => void (i.evidence[0].reviewer_state = "reviewed")],
      ["an unknown field in the source", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, title: "ARAVA" })],
      ["an unknown source kind", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, kind: "dailymed_spl" })],
      ["a media type other than application/json", (i) => void (i.evidence[0].artifact.mediaType = "text/plain")],
      ["an empty pin", (i) => void (i.evidence[0].units = { state: "pinned" })],
      ["invalid UTF-8 in the artifact", (i) => void (i.evidence[0].artifact.bytes = new Uint8Array(invalidUtf8))],
      ["an artifact that is not JSON", (i) => void (i.evidence[0].artifact.bytes = new TextEncoder().encode("ARAVA is indicated"))],
      [String.raw`\u0000 in the claim text`, (i) => void (i.text = "Teri\u0000flunomide"), UNVERIFIED],
      [String.raw`\u0000 in a pin`, (i) => void (i.evidence[0].conditions = { state: "pinned", value: "adults\u0000" })],
      ["a lone surrogate in the claim text", (i) => void (i.text = "Teri\uD800flunomide"), UNVERIFIED],
      ["a lone surrogate in the reason", (i) => void (i.unverifiedReason = "not searched \uDC00"), UNVERIFIED],
      ["a lone surrogate in the source", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, spl_version: "27\uD800" })],
      // The openFDA source fields must match the artifact they describe (one field off at a time).
      ["a set_id that differs from the artifact", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, set_id: randomUUID() })],
      ["an spl_id that differs from the artifact's id", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, spl_id: randomUUID() })],
      ["an spl_version that differs from the artifact's version", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, spl_version: "26" })],
      ["an effective_date that differs from the artifact's effective_time", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, effective_date: "2025-06-05" })],
      ["a source_last_updated that differs from meta.last_updated", (i) => void (i.evidence[0].source = { ...i.evidence[0].source, source_last_updated: "2026-12-07" })],
      ["a terms.url that differs from meta.license", (i) => void (i.evidence[0].terms = { ...i.evidence[0].terms, url: "https://open.fda.gov/terms/" })],
      ["a release date other than the source's effective_date", (i) => void (i.evidence[0].dates = { ...i.evidence[0].dates, release: { state: "pinned", value: "2025-06-09" } })],
      ["a release date that is not pinned", (i) => void (i.evidence[0].dates = { ...i.evidence[0].dates, release: { state: "not_reported", reason: "not checked" } })],
    ]
    for (const [what, edit, n = LINKED] of cases) {
      it(`invalid: ${what}`, async () => {
        const i = claimInput(n, candidateId)
        edit(i)
        await assert.rejects(save(s.db, OWNER, runId, i), isKind("invalid"))
        assert.deepEqual(await rowCounts(s.pg), [0, 0, 0])
      })
    }
  })

  describe("the database itself", () => {
    it("rejects evidence pointing at another run's claim, a missing claim or a missing artifact", async () => {
      const own = await saveOk(s, runId, claimInput(LINKED, candidateId))
      const second = await createRun(s.db, OWNER, "lupus")
      const theirs = await saveOk(s, second, claimInput(LINKED, await saveCandidate(s.db, OWNER, second)))
      const insert = (claimId: string | null, artifact: string | null, ordinal = 99) =>
        s.pg.query(`INSERT INTO evidence_records (run_id, claim_id, ordinal, artifact_sha256, record, record_sha256) VALUES ($1, $2, $3, $4, '{}'::jsonb, 'x')`, [runId, claimId, ordinal, artifact])
      await insert(own.claimId, RAW_SHA256, 98) // the same insert with its own claim and a stored artifact is accepted

      await assert.rejects(insert(theirs.claimId, RAW_SHA256), code("23503"), "another run's claim")
      await assert.rejects(insert(randomUUID(), RAW_SHA256), code("23503"), "no such claim")
      await assert.rejects(insert(own.claimId, "0".repeat(64)), code("23503"), "no such artifact")
      await assert.rejects(insert(null, RAW_SHA256), code("23502"), "null claim")
      await assert.rejects(insert(own.claimId, null), code("23502"), "null artifact")
    })

    it("rejects a claim on a candidate from another run, or on none", async () => {
      const second = await createRun(s.db, OWNER, "lupus")
      const secondCandidate = await saveCandidate(s.db, OWNER, second)
      const insert = (cand: string | null, hash: string) =>
        s.pg.query(`INSERT INTO claim_records (run_id, candidate_id, claim, claim_sha256) VALUES ($1, $2, '{}'::jsonb, $3)`, [runId, cand, hash])
      await insert(candidateId, "a") // the same insert with its own run's candidate is accepted

      await assert.rejects(insert(secondCandidate, "b"), code("23503"), "another run's candidate")
      await assert.rejects(insert(randomUUID(), "c"), code("23503"), "no such candidate")
      await assert.rejects(insert(null, "d"), code("23502"), "null candidate")
    })

    it("writes nothing when the statement is aborted after the claim insert", () => assertRollback(s, runId, candidateId))

    it("rejects an artifact whose content does not match its sha256 or byte count", async () => {
      const content = Buffer.from(`{"x":1}`)
      const right = createHash("sha256").update(content).digest("hex")
      const insert = (key: string, bytes: number) =>
        s.pg.query(`INSERT INTO evidence_artifacts (sha256, bytes, media_type, content) VALUES ($1, $2, 'application/json', decode($3, 'hex'))`, [key, bytes, content.toString("hex")])
      await assert.rejects(insert("0".repeat(64), content.length), code("23514"), "wrong sha256")
      await assert.rejects(insert(right, content.length + 1), code("23514"), "wrong byte count")
      await insert(right, content.length) // the same insert with its own sha256 and byte count is accepted
      assert.deepEqual(await rowCounts(s.pg), [1, 0, 0])
    })

    it("stores the artifact once when two runs save it", async () => {
      const second = await createRun(s.db, OWNER, "lupus")
      const secondCandidate = await saveCandidate(s.db, OWNER, second)
      const a = await saveOk(s, runId, claimInput(LINKED, candidateId))
      const b = await saveOk(s, second, claimInput(LINKED, secondCandidate))
      assert.notEqual(a.claimId, b.claimId)
      assert.deepEqual(await rowCounts(s.pg), [1, 2, 2 * L])
      await assertReopened(await getCandidateClaims(s.db, OWNER, second, secondCandidate), b, second, claimInput(LINKED, secondCandidate), s.pg)
    })

    it("deleting a run removes its claims and evidence and keeps the artifact", async () => {
      const second = await createRun(s.db, OWNER, "lupus")
      const secondCandidate = await saveCandidate(s.db, OWNER, second)
      await saveOk(s, runId, claimInput(LINKED, candidateId))
      await saveOk(s, runId, claimInput(UNVERIFIED, candidateId))
      const kept = await saveOk(s, second, claimInput(LINKED, secondCandidate))
      assert.deepEqual(await rowCounts(s.pg), [1, 3, 2 * L])

      assert.equal(await deleteRun(s.db, OWNER, runId), true)
      assert.deepEqual(await rowCounts(s.pg), [1, 1, L])
      await assertReopened(await getCandidateClaims(s.db, OWNER, second, secondCandidate), kept, second, claimInput(LINKED, secondCandidate), s.pg)
      assert.equal(await deleteRun(s.db, OWNER, second), true)
      assert.deepEqual(await rowCounts(s.pg), [1, 0, 0], "the artifact outlives every run that cited it")
    })

    it("links one claim to passages in two distinct artifacts, one a pooled Buffer partway into its memory", async () => {
      // A minimal openFDA-shaped label: its source fields below are taken from it, so they match.
      const second = {
        meta: { last_updated: CLAIMS.source.source_last_updated, license: CLAIMS.terms.url },
        results: [{ set_id: randomUUID(), id: randomUUID(), version: CLAIMS.source.spl_version, effective_time: LABEL.effective_time, description: ["hello world"] }],
      }
      // A small Buffer comes from Node's shared 8 KiB pool; one that starts a fresh pool sits at offset 0, so allocate until one does not
      // (what ran before this test, e.g. other tests' hashing, decides where the pool stands).
      let pooled = Buffer.from(JSON.stringify(second))
      while (pooled.byteOffset === 0) pooled = Buffer.from(JSON.stringify(second))
      assert.notEqual(pooled.byteOffset, 0, "the Buffer starts partway into its memory")
      assert.ok(pooled.buffer.byteLength > pooled.length)

      const i = claimInput(LINKED, candidateId)
      const e = i.evidence[0]
      i.evidence = [
        e,
        {
          ...e,
          source: { ...e.source, set_id: second.results[0].set_id, spl_id: second.results[0].id },
          artifact: { bytes: pooled, mediaType: "application/json" },
          locator: { path: ["results", 0, "description", 0], start: 0, end: 5 },
          passage: "hello",
        },
      ]
      const ids = await saveOk(s, runId, i)
      assert.deepEqual(await rowCounts(s.pg), [2, 1, 2])
      for (const row of (await s.pg.query<Obj>(`SELECT sha256, bytes, content FROM evidence_artifacts`)).rows) {
        const stored = Buffer.from(row.content)
        assert.equal(createHash("sha256").update(stored).digest("hex"), row.sha256, "each stored row hashes to its key")
        assert.equal(stored.length, row.bytes)
      }
      const found = await getCandidateClaims(s.db, OWNER, runId, candidateId)
      assert.deepEqual(found?.[0].evidence.map((x) => x.record.passage), [e.passage, "hello"])
      await assertReopened(found, ids, runId, i, s.pg)
    })
  })

  describe("repeats", () => {
    it("returns the same ids for a repeated save and writes no copies", () => assertRepeat(s, runId, candidateId))

    it("keeps the same text with other evidence as another claim, never a silent merge", async () => {
      const both = await saveOk(s, runId, claimInput(LINKED, candidateId))
      const i = claimInput(LINKED, candidateId)
      i.evidence = [i.evidence[0]]
      const one = await saveOk(s, runId, i)
      assert.notEqual(one.claimId, both.claimId)
      assert.deepEqual(await rowCounts(s.pg), [1, 2, L + 1])
    })
  })

  describe("stored records changed by hand (AssertionError on read)", () => {
    const rejectsAsAssert = () =>
      assert.rejects(getCandidateClaims(s.db, OWNER, runId, candidateId), (e) => e instanceof AssertionError && !(e instanceof EvidenceRecordError))

    /** Rewrite the first evidence record and recompute its hash and its claim's, so only the edited field is wrong. */
    async function editRecord(ids: Saved, edit: (r: Obj) => Obj) {
      const rows = (await s.pg.query<Obj>(`SELECT id, record FROM evidence_records WHERE claim_id = $1 ORDER BY ordinal`, [ids.claimId])).rows
      const records = rows.map((row, n) => (n === 0 ? edit(row.record) : row.record))
      const claim = (await s.pg.query<Obj>(`SELECT claim FROM claim_records WHERE id = $1`, [ids.claimId])).rows[0].claim
      await s.pg.query(`UPDATE evidence_records SET record = $1::jsonb, record_sha256 = $2 WHERE id = $3`, [JSON.stringify(records[0]), sha256(canonical(records[0])), rows[0].id])
      await s.pg.query(`UPDATE claim_records SET claim_sha256 = $1 WHERE id = $2`, [claimSha256(claim, records), ids.claimId])
    }

    it("refuses artifact bytes changed by hand", async () => {
      await saveOk(s, runId, claimInput(LINKED, candidateId))
      // The table's CHECK refuses content that does not match its key, so lift it for the edit and put it back
      // NOT VALID (still checked on every later insert): the read must catch what the database was told to skip.
      const checks = (await s.pg.query<{ conname: string; def: string }>(
        `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'evidence_artifacts'::regclass AND contype = 'c'`
      )).rows
      assert.ok(checks.length > 0, "the artifact table has a CHECK")
      for (const c of checks) await s.pg.exec(`ALTER TABLE evidence_artifacts DROP CONSTRAINT "${c.conname}"`)
      try {
        await s.pg.exec(`UPDATE evidence_artifacts SET content = set_byte(content, 0, 32)`) // '{' → ' ': same length, still JSON
      } finally {
        for (const c of checks) await s.pg.exec(`ALTER TABLE evidence_artifacts ADD CONSTRAINT "${c.conname}" ${c.def} NOT VALID`)
      }
      await rejectsAsAssert()
    })

    it("refuses a passage changed by hand", async () => {
      const ids = await saveOk(s, runId, claimInput(LINKED, candidateId))
      await editRecord(ids, (r) => ({ ...r, passage: r.passage.replace("(RA).", "(RA)!") }))
      await rejectsAsAssert()
    })

    it("refuses a class changed to predicted with its hash recomputed", async () => {
      const ids = await saveOk(s, runId, claimInput(LINKED, candidateId))
      await editRecord(ids, (r) => ({ ...r, assertion_class: "predicted" }))
      await rejectsAsAssert()
    })

    it("refuses a licence changed by hand to one not on the list, with its hashes recomputed", async () => {
      const ids = await saveOk(s, runId, claimInput(LINKED, candidateId))
      await editRecord(ids, (r) => ({ ...r, terms: { ...r.terms, licence: "CC-BY-NC-4.0" } }))
      await rejectsAsAssert()
    })

    it("refuses a source spl_version changed by hand, with its hashes recomputed", async () => {
      const ids = await saveOk(s, runId, claimInput(LINKED, candidateId))
      await editRecord(ids, (r) => ({ ...r, source: { ...r.source, spl_version: "26" } }))
      await rejectsAsAssert()
    })

    it("refuses an unknown schema_version without dropping anything", async () => {
      const ids = await saveOk(s, runId, claimInput(LINKED, candidateId))
      await editRecord(ids, (r) => ({ ...r, schema_version: 2 }))
      await assert.rejects(getCandidateClaims(s.db, OWNER, runId, candidateId), isKind("unsupported_version"))
      assert.deepEqual(await rowCounts(s.pg), [1, 1, L])
    })
  })
})

describe("through drizzle's production driver (neon-http)", () => {
  let s: Store & { counter: { calls: number } }
  let close: () => Promise<void>
  let runId: string
  let candidateId: string
  before(async () => {
    const n = await newNeonHttpTestDb()
    s = { db: n.db, pg: n.pglite, counter: n.counter }
    close = n.close
  })
  after(() => close())
  beforeEach(async () => {
    await s.pg.exec(`TRUNCATE runs CASCADE; TRUNCATE evidence_artifacts CASCADE`)
    runId = await createRun(s.db, OWNER, "rheumatoid arthritis")
    candidateId = await saveCandidate(s.db, OWNER, runId)
  })
  afterEach(() => void (s.counter.calls = 0))

  it("saves in one request and reopens in one, exactly as recorded", async () => {
    for (const n of [LINKED, UNVERIFIED]) {
      const i = claimInput(n, candidateId)
      s.counter.calls = 0
      const ids = await saveOk(s, runId, i)
      assert.equal(s.counter.calls, 1, "one Neon HTTP request per save")
      s.counter.calls = 0
      const found = await getCandidateClaims(s.db, OWNER, runId, candidateId)
      assert.equal(s.counter.calls, 1, "one Neon HTTP request per read")
      await assertReopened(found, ids, runId, i, s.pg)
    }
  })

  it("writes nothing when the statement is aborted after the claim insert", () => assertRollback(s, runId, candidateId))

  it("returns the same ids for a repeated save and writes no copies", () => assertRepeat(s, runId, candidateId))
})
