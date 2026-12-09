// 008s: the contract v1 double itself (tests/_stage1-double.ts), checked with the test side's own token minter
// before any client is trusted against it: if the double let a wrong token or a wrong order through, every client
// test built on it would prove nothing. Also pins the cross-language digest constants (case 17) on the
// canonical-JSON side. Imports nothing from the code under test but lib/candidate-records' canonicalJson.

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { request as httpRequest } from "node:http"
import { after, before, describe, it } from "node:test"

import {
  ARTIFACT_BYTES_MAX,
  DIGEST_CANDIDATES,
  DIGEST_CANDIDATES_REQUEST,
  DIGEST_OVERLAP,
  DIGEST_OVERLAP_REQUEST,
  DIGEST_QUERY,
  RECORDED_RESULTS,
  RUN_JOBS_MAX,
  type Stage1Double,
  claimsFor,
  digestOf,
  newKey,
  sha256Hex,
  signToken,
  startStage1Double,
} from "./_stage1-double"

const now = () => Math.floor(Date.now() / 1000)
const CANDIDATES = { query: "rheumatoid arthritis", variant: "transformed", top_k: 100, matrix_only: false }

describe("(17) the digest constants", () => {
  it("canonical JSON of {kind, request} hashes to the hand-computed constants", () => {
    const text = `{"kind":"candidates","request":{"matrix_only":false,"query":"${DIGEST_QUERY}","top_k":25,"variant":"raw"}}`
    assert.equal(sha256Hex(Buffer.from(text, "utf8")), DIGEST_CANDIDATES)
    assert.equal(digestOf("candidates", DIGEST_CANDIDATES_REQUEST), DIGEST_CANDIDATES)
    assert.equal(digestOf("treatment_overlap", DIGEST_OVERLAP_REQUEST), DIGEST_OVERLAP)
  })
})

describe("the v1 double", () => {
  let double: Stage1Double
  before(async () => {
    double = await startStage1Double({ keyring: [newKey("k1", "server"), newKey("k2", "other-caller")] })
  })
  after(() => double.close())

  const call = async (method: string, path: string, token: string | null, body?: unknown, version: string | null = "1") => {
    const headers: Record<string, string> = { "content-type": "application/json" }
    if (token !== null) headers.authorization = `Bearer ${token}`
    if (version !== null) headers["stage1-contract-version"] = version
    const res = await fetch(`${double.url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const bytes = Buffer.from(await res.arrayBuffer())
    return { status: res.status, bytes, json: () => JSON.parse(bytes.toString("utf8")), headers: res.headers }
  }
  const token = (run: string, patch: Record<string, unknown> = {}, key = double.keyring[0]) => signToken(key, claimsFor(key, run, now(), patch))
  const epochOf = async (run: string) => (await call("GET", "/v1/epoch", token(run))).json().epoch as string
  const submitBody = (run: string, epoch: string, round = 1, request: unknown = CANDIDATES) => ({
    idempotency_key: `${run}:stage1_candidates:${round}`,
    epoch,
    kind: "candidates",
    request,
  })

  it("refuses each bad credential with the contract's code", async () => {
    const run = randomUUID()
    const [k1] = double.keyring
    const stranger = newKey("k1", "server")
    const cases: [string, string | null, string][] = [
      ["no token", null, "credential_missing"],
      ["bad signature", signToken(stranger, claimsFor(stranger, run, now())), "credential_invalid"],
      ["unknown kid", token(run, { kid: "nope" }), "credential_invalid"],
      ["wrong aud", token(run, { aud: "other" }), "credential_invalid"],
      ["wrong iss", token(run, { iss: "other-caller" }), "credential_invalid"],
      ["extra claim", token(run, { extra: 1 }), "credential_invalid"],
      ["upper-case run", token(run.toUpperCase()), "credential_invalid"],
      ["string iat", token(run, { iat: String(now()) }), "credential_invalid"],
      ["lifetime 61 s", token(run, { exp: now() + 61 }), "credential_invalid"],
      ["lifetime 0", token(run, { exp: now() }), "credential_invalid"],
      ["malformed", "abc", "credential_invalid"],
      ["expired", signToken(k1, claimsFor(k1, run, now() - 120)), "credential_expired"],
      ["future iat", signToken(k1, claimsFor(k1, run, now() + 60)), "credential_expired"],
    ]
    for (const [what, t, code] of cases) {
      const r = await call("GET", "/v1/epoch", t)
      assert.equal(r.status, 401, what)
      assert.deepEqual(r.json(), { contract_version: 1, error: code }, what)
    }
    assert.equal((await call("GET", "/v1/epoch", token(run))).status, 200)
    assert.equal((await call("GET", "/v1/epoch", token(run, {}, double.keyring[1]))).status, 200, "the second keyring entry")
  })

  it("checks credential, then version, then bytes, then schema, then the run", async () => {
    const run = randomUUID()
    const big = { ...submitBody(run, "e"), pad: "x".repeat(5000) }
    assert.equal((await call("POST", "/v1/jobs", null, big, "2")).json().error, "credential_missing")
    assert.deepEqual((await call("POST", "/v1/jobs", token(run), big, "2")).json(), { contract_version: 1, error: "unsupported_version", supported: [1] })
    assert.equal((await call("POST", "/v1/jobs", token(run), big)).status, 413)
    const both = { ...submitBody(randomUUID(), "e"), extra: 1 }
    assert.equal((await call("POST", "/v1/jobs", token(run), both)).status, 422)
    assert.equal((await call("POST", "/v1/jobs", token(run), submitBody(randomUUID(), "e"))).json().error, "key_run_mismatch")
    for (const v of [null, "2", "1.0", "one"]) assert.equal((await call("GET", "/v1/epoch", token(run), undefined, v)).status, 400, String(v))
    assert.equal(double.ledger().length, 0)
  })

  it("replays, binds the key to caller and digest, caps the run, and hides other runs", async () => {
    const run = randomUUID()
    const epoch = await epochOf(run)
    const first = await call("POST", "/v1/jobs", token(run), submitBody(run, epoch))
    assert.equal(first.status, 202)
    const job = first.json()
    assert.equal(job.created, true)
    assert.equal(job.request_sha256, digestOf("candidates", CANDIDATES))
    const replay = await call("POST", "/v1/jobs", token(run), submitBody(run, epoch))
    assert.equal(replay.status, 200)
    assert.deepEqual(replay.json(), { ...job, created: false })
    const conflict = await call("POST", "/v1/jobs", token(run), submitBody(run, epoch, 1, { ...CANDIDATES, top_k: 5 }))
    assert.deepEqual([conflict.status, conflict.json()], [409, { contract_version: 1, error: "key_conflict" }])
    const otherCaller = await call("POST", "/v1/jobs", token(run, {}, double.keyring[1]), submitBody(run, epoch))
    assert.equal(otherCaller.json().error, "key_conflict")
    for (let round = 2; round <= RUN_JOBS_MAX; round++) assert.equal((await call("POST", "/v1/jobs", token(run), submitBody(run, epoch, round))).status, 202)
    assert.equal((await call("POST", "/v1/jobs", token(run), submitBody(run, epoch, RUN_JOBS_MAX + 1))).json().error, "run_jobs_max")
    assert.equal((await call("POST", "/v1/jobs", token(run), submitBody(run, epoch))).status, 200, "a replay still answers at the cap")

    double.finish(job.job_id, { state: "done" })
    const done = (await call("GET", `/v1/jobs/${job.job_id}`, token(run))).json()
    const art = await call("GET", `/v1/artifacts/${done.artifact.artifact_id}`, token(run))
    assert.equal(art.headers.get("stage1-artifact-sha256"), sha256Hex(art.bytes))
    assert.equal(done.artifact.sha256, sha256Hex(art.bytes))
    assert.equal(done.artifact.bytes, art.bytes.length)
    assert.deepEqual(art.json(), RECORDED_RESULTS.candidates)

    const thief = randomUUID()
    const foreign = await call("GET", `/v1/jobs/${job.job_id}`, token(thief))
    const never = await call("GET", `/v1/jobs/${"0".repeat(32)}`, token(thief))
    assert.equal(foreign.status, 404)
    assert.deepEqual(foreign.json(), { job_id: job.job_id, state: "unknown" })
    assert.equal(never.status, 404)
    const foreignArt = await call("GET", `/v1/artifacts/${done.artifact.artifact_id}`, token(thief))
    const neverArt = await call("GET", `/v1/artifacts/${"0".repeat(32)}`, token(thief))
    assert.equal(foreignArt.status, 404)
    assert.deepEqual(foreignArt.bytes, neverArt.bytes)
  })

  it("fails a result over ARTIFACT_BYTES_MAX as artifact_too_large and keeps one at the cap", async () => {
    const run = randomUUID()
    const epoch = await epochOf(run)
    const ids = []
    for (const round of [1, 2]) ids.push((await call("POST", "/v1/jobs", token(run), submitBody(run, epoch, round))).json().job_id)
    double.finish(ids[0], { state: "done", result: { x: "a".repeat(ARTIFACT_BYTES_MAX - 8) } })
    double.finish(ids[1], { state: "done", result: { x: "a".repeat(ARTIFACT_BYTES_MAX - 7) } })
    const atCap = (await call("GET", `/v1/jobs/${ids[0]}`, token(run))).json()
    assert.equal(atCap.state, "done")
    assert.equal(atCap.artifact.bytes, ARTIFACT_BYTES_MAX)
    const over = (await call("GET", `/v1/jobs/${ids[1]}`, token(run))).json()
    assert.equal(over.state, "failed")
    assert.equal(over.error.code, "artifact_too_large")
    assert.equal(over.artifact, null)
  })

  it("refuses a body over 4 KiB announced by Content-Length before reading it", async () => {
    const run = randomUUID()
    const url = new URL(double.url)
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        {
          host: url.hostname,
          port: url.port,
          method: "POST",
          path: "/v1/jobs",
          headers: { authorization: `Bearer ${token(run)}`, "stage1-contract-version": "1", "content-length": "1000000" },
        },
        (res) => {
          res.resume()
          resolve(res.statusCode ?? 0)
          req.destroy()
        }
      )
      req.on("error", reject)
      req.write("{") // the rest never comes: only a check before reading can answer
    })
    assert.equal(status, 413)
  })
})
