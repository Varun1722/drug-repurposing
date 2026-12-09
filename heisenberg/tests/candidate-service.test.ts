// 008s: the one stage 1 client (lib/candidate-service.ts), contract v1, against the v1 double (tests/
// _stage1-double.ts), which verifies every token and header the client sends. Written from the contract
// (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008s) and the shared interface by an independent
// author, without reading the client. Covers the client side of failure cases (6), (9), (10), (12), (13), (14),
// (16) and (17): tokens, status → reason words, one attempt per call, strict views, byte caps while streaming,
// artifact checks, and no token, secret or URL in any error message.

import assert from "node:assert/strict"
import { createHmac, randomBytes, randomUUID } from "node:crypto"
import type { IncomingMessage, ServerResponse } from "node:http"
import { after, afterEach, before, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import {
  ARTIFACT_BYTES_MAX,
  ARTIFACT_TIMEOUT_MS,
  EPOCH_TIMEOUT_MS,
  STAGE1_CONTRACT_VERSION,
  STAGE1_STEPS,
  STATUS_BYTES_MAX,
  STATUS_TIMEOUT_MS,
  SUBMIT_TIMEOUT_MS,
  type Stage1Client,
  getEpoch,
  mintStage1Token,
  parseSigner,
  readStage1Artifact,
  readStage1Job,
  requestDigest,
  signerFromEnv,
  stage1ClientFromEnv,
  submitStage1Job,
} from "../lib/candidate-service"
import { ExternalCallError } from "../lib/retry"
import {
  DIGEST_CANDIDATES,
  DIGEST_CANDIDATES_REQUEST,
  DIGEST_OVERLAP,
  DIGEST_OVERLAP_REQUEST,
  RECORDED_RESULTS,
  RUN_JOBS_MAX,
  type Stage1Double,
  type JobView,
  keyEntry,
  newKey,
  sha256Hex,
  startStage1Double,
  verifyToken,
} from "./_stage1-double"

const CANDIDATES = { query: "rheumatoid arthritis", variant: "transformed", top_k: 100, matrix_only: false } as const
const OVERLAP = { query: "rheumatoid arthritis", top_k: 10 } as const
type Kind = "candidates" | "treatment_overlap"

let double: Stage1Double
before(async () => {
  double = await startStage1Double()
})
after(() => double.close())
afterEach(() => {
  double.intercept = null
  double.onView = null
  double.onArtifact = null
  double.queueFull = false
})

const client = (patch: Partial<Stage1Client> = {}): Stage1Client => ({ baseUrl: double.url, signer: double.signer, ...patch })
// The key carries the run id in lower case whatever case the caller holds it in (one text form, tigerstyle §8).
const keyOf = (runId: string, kind: Kind = "candidates", round = 1) => `${runId.toLowerCase()}:${STAGE1_STEPS[kind]}:${round}`

async function submit(runId: string, kind: Kind = "candidates", round = 1, request: object = kind === "candidates" ? CANDIDATES : OVERLAP) {
  const epoch = await getEpoch(client(), runId)
  return submitStage1Job(client(), { runId, kind, idempotencyKey: keyOf(runId, kind, round), epoch, request } as never)
}

async function submittedJob(runId: string, kind: Kind = "candidates"): Promise<JobView> {
  const out = await submit(runId, kind)
  assert.equal(out.kind, "job")
  return (out as { view: JobView }).view as JobView
}

/** Everything a message must never carry: the URL, the secret (either form) and every token the double saw. */
function assertNoLeak(message: string): void {
  const url = new URL(double.url)
  for (const secret of [double.url, url.host, `${url.hostname}:${url.port}`, double.signer.secret.toString("base64url"), double.signer.secret.toString("hex")]) {
    assert.ok(!message.includes(secret), `message leaks ${secret}: ${message}`)
  }
  for (const c of double.calls()) {
    const token = c.authorization?.replace(/^Bearer /, "")
    if (token) {
      assert.ok(!message.includes(token), `message leaks a token: ${message}`)
      assert.ok(!message.includes(token.split(".")[1]), `message leaks a signature: ${message}`)
    }
  }
}

/** The call fails with `reason` as its message prefix, retryable only for service_unavailable, and leaks nothing. */
async function fails(promise: Promise<unknown>, reason: string): Promise<Error> {
  const err = await promise.then(
    (v) => assert.fail(`expected ${reason}, got ${JSON.stringify(v)?.slice(0, 200)}`),
    (e: unknown) => e
  )
  assert.ok(err instanceof Error, `an Error, got ${String(err)}`)
  assert.ok(err.message.startsWith(`${reason}: `), `message starts with "${reason}: ", got: ${err.message}`)
  assertNoLeak(err.message)
  if (reason === "service_unavailable") {
    assert.ok(!(err instanceof ExternalCallError) || err.retryable, "service_unavailable is retryable")
    assert.notEqual(err.name, "NonRetriableError")
  } else {
    assert.ok(err instanceof ExternalCallError, `${reason}: an ExternalCallError, got ${err.name}`)
    assert.equal(err.retryable, false, `${reason} is not retryable`)
  }
  return err
}

/** Answer every request matching `route` with `status` and `body` (a string is sent as is). */
function answer(route: RegExp, status: number, body: unknown, headers: Record<string, string> = {}): void {
  double.intercept = (req: IncomingMessage, res: ServerResponse) => {
    if (!route.test(req.url ?? "")) return false
    req.resume()
    res.writeHead(status, { "content-type": "application/json", ...headers }).end(typeof body === "string" ? body : JSON.stringify(body))
    return true
  }
}

/** Answer `route` with 200 and a body that never ends, unless the client stops reading. */
function endless(route: RegExp, headers: Record<string, string> = {}): { written: () => number } {
  let written = 0
  double.intercept = (req: IncomingMessage, res: ServerResponse) => {
    if (!route.test(req.url ?? "")) return false
    req.resume()
    res.writeHead(200, { "content-type": "application/json", ...headers })
    const chunk = Buffer.alloc(64 * 1024, 0x20)
    const pump = () => {
      while (!res.destroyed && written < 64 * ARTIFACT_BYTES_MAX) {
        written += chunk.length
        if (!res.write(chunk)) return void res.once("drain", pump)
      }
    }
    res.write("[")
    pump()
    return true
  }
  return { written: () => written }
}

const calls = (path: RegExp) => double.calls().filter((c) => path.test(c.path))

describe("limits and words the contract fixes", () => {
  it("contract version, steps, byte caps and timeouts", () => {
    assert.equal(STAGE1_CONTRACT_VERSION, 1)
    assert.deepEqual(STAGE1_STEPS, { candidates: "stage1_candidates", treatment_overlap: "stage1_treatment_overlap" })
    assert.equal(STATUS_BYTES_MAX, 16 * 1024)
    assert.equal(ARTIFACT_BYTES_MAX, 8 * 1024 * 1024)
    assert.deepEqual([EPOCH_TIMEOUT_MS, SUBMIT_TIMEOUT_MS, STATUS_TIMEOUT_MS, ARTIFACT_TIMEOUT_MS], [5000, 15000, 20000, 20000])
  })
})

describe("the signing key", () => {
  it("parses kid:caller:secret_b64url", () => {
    const key = newKey("kid-1.a_B", "heisenberg")
    const signer = parseSigner(keyEntry(key))
    assert.equal(signer.kid, "kid-1.a_B")
    assert.equal(signer.caller, "heisenberg")
    assert.ok(Buffer.isBuffer(signer.secret))
    assert.deepEqual(signer.secret, key.secret)
  })

  it("refuses every malformed entry", () => {
    const s = randomBytes(32).toString("base64url")
    for (const value of [
      "",
      "kid:caller",
      `kid:caller:${s}:extra`,
      `:caller:${s}`,
      `kid::${s}`,
      `kid:caller:`,
      `k d:caller:${s}`,
      `kid:call/er:${s}`,
      `${"k".repeat(65)}:caller:${s}`,
      `kid:${"c".repeat(65)}:${s}`,
      `kid:caller:${randomBytes(31).toString("base64url")}`, // 31 bytes: under the 32-byte minimum
      `kid:caller:${s.slice(0, 20)}*${s.slice(21)}`,
      `kid:caller:${s},kid2:caller:${s}`, // the signer is one entry
    ]) {
      assert.throws(() => parseSigner(value), Error, JSON.stringify(value))
    }
    assert.equal(parseSigner(`${"k".repeat(64)}:${"c".repeat(64)}:${s}`).kid.length, 64)
  })

  it("(14) reads STAGE1_JOB_SIGNING_KEY, and with none throws before any call", () => {
    const key = newKey("env-kid", "env-caller")
    assert.deepEqual(signerFromEnv({ STAGE1_JOB_SIGNING_KEY: keyEntry(key) }), { kid: "env-kid", caller: "env-caller", secret: key.secret })
    const before = double.calls().length
    for (const env of [{}, { STAGE1_JOB_SIGNING_KEY: "" }, { STAGE1_API_URL: double.url }]) assert.throws(() => signerFromEnv(env))
    assert.equal(double.calls().length, before)
  })
})

describe("the token", () => {
  const decode = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"))

  it("carries exactly aud, iss, kid, run, iat, exp, lives 60 s and is signed over its first part", () => {
    const signer = parseSigner(keyEntry(newKey("k", "server")))
    const run = randomUUID()
    const token = mintStage1Token(signer, run, 1_800_000_000)
    assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, "base64url without padding, two parts")
    assert.deepEqual(decode(token), { aud: "heisenberg-stage1-jobs", iss: "server", kid: "k", run, iat: 1_800_000_000, exp: 1_800_000_060 })
    const [body, sig] = token.split(".")
    assert.equal(sig, createHmac("sha256", signer.secret).update(body, "ascii").digest("base64url"))
    assert.ok(verifyToken(`Bearer ${token}`, [signer], 1_800_000_030).ok)
  })

  it("lower-cases the run id, and refuses one that is not a uuid", () => {
    const signer = double.signer
    const run = randomUUID()
    assert.equal(decode(mintStage1Token(signer, run.toUpperCase(), 1_800_000_000)).run, run)
    for (const bad of ["", "abc", `{${run}}`, `${run}x`, run.replaceAll("-", "")]) {
      assert.throws(() => mintStage1Token(signer, bad, 1_800_000_000), AssertionError, bad)
    }
  })

  it("each call sends a fresh token for its run and Stage1-Contract-Version: 1", async () => {
    const run = randomUUID()
    const before = double.calls().length
    const view = await submittedJob(run.toUpperCase())
    await readStage1Job(client(), run, view.job_id)
    const sent = double.calls().slice(before)
    assert.deepEqual(sent.map((c) => [c.method, c.path.replace(/[0-9a-f]{32}/, "<id>"), c.status]), [
      ["GET", "/v1/epoch", 200],
      ["POST", "/v1/jobs", 202],
      ["GET", "/v1/jobs/<id>", 200],
    ])
    for (const c of sent) {
      assert.equal(c.version, "1")
      assert.equal(c.claims?.run, run)
      assert.equal(c.claims?.iss, double.signer.caller)
      assert.equal((c.claims?.exp as number) - (c.claims?.iat as number), 60)
      assert.ok(Math.abs((c.claims?.iat as number) - Date.now() / 1000) < 5, "iat is now")
    }
  })

  it("(3) a client clock off by two minutes mints a token the worker calls expired: unauthorized", async () => {
    const run = randomUUID()
    await fails(getEpoch(client({ nowS: () => Math.floor(Date.now() / 1000) - 120 }), run), "unauthorized")
    assert.equal(double.calls().at(-1)?.status, 401)
  })

  it("(2) a key the worker does not hold: unauthorized", async () => {
    await fails(getEpoch(client({ signer: newKey("stranger", "server") }), randomUUID()), "unauthorized")
  })
})

describe("(17) the digest", () => {
  it("equals the constants computed outside any code under test, for both kinds", () => {
    assert.equal(requestDigest("candidates", DIGEST_CANDIDATES_REQUEST), DIGEST_CANDIDATES)
    assert.equal(requestDigest("treatment_overlap", DIGEST_OVERLAP_REQUEST), DIGEST_OVERLAP)
  })

  it("does not depend on the order of the request's keys", () => {
    const { top_k, query } = DIGEST_OVERLAP_REQUEST
    assert.equal(requestDigest("treatment_overlap", { top_k, query } as never), DIGEST_OVERLAP)
  })

  it("is the digest the worker echoes", async () => {
    const view = await submittedJob(randomUUID())
    assert.equal(view.request_sha256, requestDigest("candidates", CANDIDATES))
  })
})

describe("submit", () => {
  it("(16) both kinds: 202 created, then an identical replay returns the same job, created false", async () => {
    for (const kind of ["candidates", "treatment_overlap"] as const) {
      const run = randomUUID()
      const first = await submit(run, kind)
      assert.equal(first.kind, "job")
      const { view, created } = first as { view: JobView; created: boolean }
      assert.equal(created, true)
      assert.equal(view.kind, kind)
      assert.equal(view.state, "queued")
      assert.equal(view.run_id, run)
      assert.equal(view.idempotency_key, keyOf(run, kind))
      const again = await submit(run, kind)
      assert.deepEqual(again, { kind: "job", view, created: false })
      assert.equal(double.ledger().filter((e) => e.runId === run).length, 1)
    }
  })

  it("(11) a stale epoch: epoch_changed, no job", async () => {
    const run = randomUUID()
    const out = await submitStage1Job(client(), { runId: run, kind: "candidates", idempotencyKey: keyOf(run), epoch: "stale", request: CANDIDATES })
    assert.deepEqual(out, { kind: "epoch_changed" })
    assert.equal(double.ledger().filter((e) => e.runId === run).length, 0)
  })

  it("(7) the key reused with another request: key_conflict, not retried", async () => {
    const run = randomUUID()
    await submit(run)
    const before = calls(/^\/v1\/jobs$/).length
    await fails(submit(run, "candidates", 1, { ...CANDIDATES, top_k: 5 }), "key_conflict")
    assert.equal(calls(/^\/v1\/jobs$/).length, before + 1, "one attempt")
  })

  it("(10) the run's RUN_JOBS_MAX-th + 1 key: limit_exceeded", async () => {
    const run = randomUUID()
    for (let round = 1; round <= RUN_JOBS_MAX; round++) assert.equal((await submit(run, "candidates", round)).kind, "job")
    await fails(submit(run, "candidates", RUN_JOBS_MAX + 1), "limit_exceeded")
  })

  it("(10) a full queue: service_unavailable, retryable, one attempt", async () => {
    double.queueFull = true
    const run = randomUUID()
    const before = calls(/^\/v1\/jobs$/).length
    await fails(submit(run), "service_unavailable")
    assert.equal(calls(/^\/v1\/jobs$/).length, before + 1, "the client never retries itself")
    assert.equal(double.ledger().filter((e) => e.runId === run).length, 0)
  })

  it("(15) a request the worker refuses: invalid_request", async () => {
    await fails(submit(randomUUID(), "candidates", 1, { ...CANDIDATES, top_k: -1 }), "invalid_request")
  })

  it("(16) a view of the other kind, an unknown key, a missing key or a missing `created`: bad_response", async () => {
    const patches: [string, (v: Record<string, unknown>) => Record<string, unknown>][] = [
      ["other kind", (v) => ({ ...v, kind: "treatment_overlap" })],
      ["unknown key", (v) => ({ ...v, result: null })],
      ["missing key", ({ request_sha256: _r, ...v }) => v],
      ["missing created", ({ created: _c, ...v }) => v],
      ["contract_version 2", (v) => ({ ...v, contract_version: 2 })],
      ["job_id not 32 hex", (v) => ({ ...v, job_id: "abc" })],
      ["unknown state", (v) => ({ ...v, state: "paused" })],
    ]
    for (const [what, patch] of patches) {
      double.onView = patch as never
      await fails(submit(randomUUID()), "bad_response").catch((e: unknown) => assert.fail(`${what}: ${String(e)}`))
    }
  })

  it("a 202 that says created false, or a 200 that says created true: bad_response", async () => {
    double.onView = (v) => ({ ...v, created: !v.created })
    await fails(submit(randomUUID()), "bad_response")
  })
})

describe("every status maps to its reason word, on every route, and nothing leaks", () => {
  const STATUSES: [number, unknown, string][] = [
    [401, { contract_version: 1, error: "credential_invalid" }, "unauthorized"],
    [403, { contract_version: 1, error: "key_run_mismatch" }, "unauthorized"],
    [400, { contract_version: 1, error: "unsupported_version", supported: [1] }, "unsupported_version"],
    [413, { contract_version: 1, error: "request_too_large" }, "limit_exceeded"],
    [429, { contract_version: 1, error: "run_jobs_max" }, "limit_exceeded"],
    [422, { contract_version: 1, error: "invalid_request", fields: ["request.top_k"] }, "invalid_request"],
    [409, { contract_version: 1, error: "key_conflict" }, "key_conflict"],
    [500, { contract_version: 1, error: "artifact_corrupt" }, "bad_response"],
    [418, { contract_version: 1, error: "teapot" }, "bad_response"],
    [502, "<html>bad gateway</html>", "service_unavailable"],
    [503, { contract_version: 1, error: "queue_full" }, "service_unavailable"],
    [504, "", "service_unavailable"],
    [202, "<html>not json</html>", "bad_response"],
  ]

  it("submit", async () => {
    for (const [status, body, reason] of STATUSES) {
      const run = randomUUID()
      const epoch = await getEpoch(client(), run)
      answer(/^\/v1\/jobs$/, status, body)
      const before = calls(/^\/v1\/jobs$/).length
      await fails(submitStage1Job(client(), { runId: run, kind: "candidates", idempotencyKey: keyOf(run), epoch, request: CANDIDATES }), reason).catch(
        (e: unknown) => assert.fail(`${status}: ${String(e)}`)
      )
      assert.equal(calls(/^\/v1\/jobs$/).length, before + 1, `${status}: one attempt`)
      double.intercept = null
    }
  })

  it("epoch, status and artifact reads", async () => {
    const run = randomUUID()
    const view = await submittedJob(run)
    double.finish(view.job_id, { state: "done" })
    const done = (await readStage1Job(client(), run, view.job_id)) as JobView
    for (const [status, body, reason] of STATUSES.filter(([s]) => ![409, 202].includes(s))) {
      answer(/^\/v1\//, status, body)
      await fails(getEpoch(client(), run), reason).catch((e: unknown) => assert.fail(`epoch ${status}: ${String(e)}`))
      await fails(readStage1Job(client(), run, view.job_id), reason).catch((e: unknown) => assert.fail(`status ${status}: ${String(e)}`))
      await fails(readStage1Artifact(client(), run, done.artifact!), reason).catch((e: unknown) => assert.fail(`artifact ${status}: ${String(e)}`))
    }
  })

  it("a dead port: service_unavailable, and the message names <stage1>, not the address", async () => {
    const gone = await startStage1Double()
    const url = gone.url
    await gone.close()
    const err = await fails(getEpoch(client({ baseUrl: url }), randomUUID()), "service_unavailable")
    assert.ok(!err.message.includes(new URL(url).host), err.message)
    assert.ok(err.message.includes("<stage1>"), err.message)
  })

  it("a worker that never answers: service_unavailable after EPOCH_TIMEOUT_MS", async () => {
    double.intercept = (req) => {
      req.resume()
      return true // never replies
    }
    const started = Date.now()
    await fails(getEpoch(client(), randomUUID()), "service_unavailable")
    const elapsed = Date.now() - started
    assert.ok(elapsed >= EPOCH_TIMEOUT_MS - 250 && elapsed < EPOCH_TIMEOUT_MS + 3000, `gave up after ${elapsed} ms`)
  })
})

describe("status reads", () => {
  it("queued, running, done with an artifact, failed with {code, exception}", async () => {
    const run = randomUUID()
    const a = await submittedJob(run)
    assert.equal(((await readStage1Job(client(), run, a.job_id)) as JobView).state, "queued")
    double.start(a.job_id)
    assert.equal(((await readStage1Job(client(), run, a.job_id)) as JobView).state, "running")
    double.finish(a.job_id, { state: "done" })
    const done = (await readStage1Job(client(), run, a.job_id)) as JobView
    assert.equal(done.state, "done")
    assert.equal(done.error, null)
    assert.match(done.artifact!.artifact_id, /^[0-9a-f]{32}$/)
    const b = (await submit(run, "candidates", 2)) as { view: JobView }
    double.finish(b.view.job_id, { state: "failed", error: { code: "runner_error", exception: "FileNotFoundError" } })
    const failed = (await readStage1Job(client(), run, b.view.job_id)) as JobView
    assert.deepEqual([failed.state, failed.artifact, failed.error], ["failed", null, { code: "runner_error", exception: "FileNotFoundError" }])
  })

  it("(5) an id never issued and another run's job are both unknown", async () => {
    const run = randomUUID()
    const view = await submittedJob(run)
    const thief = randomUUID()
    assert.deepEqual(await readStage1Job(client(), thief, view.job_id), { state: "unknown", jobId: view.job_id })
    assert.deepEqual(await readStage1Job(client(), run, "0".repeat(32)), { state: "unknown", jobId: "0".repeat(32) })
  })

  it("(11) an evicted job and a restarted worker's job are unknown", async () => {
    const run = randomUUID()
    const view = await submittedJob(run)
    double.evict(view.job_id)
    assert.deepEqual(await readStage1Job(client(), run, view.job_id), { state: "unknown", jobId: view.job_id })
  })

  it("a 404 that is not the unknown body is bad_response", async () => {
    answer(/^\/v1\/jobs\//, 404, { contract_version: 1, error: "not_found" })
    await fails(readStage1Job(client(), randomUUID(), "0".repeat(32)), "bad_response")
  })

  it("a view with an unknown key, a done view with no artifact, a failed view whose error carries a message: bad_response", async () => {
    const run = randomUUID()
    const view = await submittedJob(run)
    double.finish(view.job_id, { state: "done" })
    for (const patch of [
      (v: Record<string, unknown>) => ({ ...v, result: {} }),
      (v: Record<string, unknown>) => ({ ...v, artifact: null }),
      (v: Record<string, unknown>) => ({ ...v, state: "failed", artifact: null, error: { code: "runner_error", exception: "ValueError", message: "/home/x" } }),
      (v: Record<string, unknown>) => ({ ...v, state: "failed", artifact: null, error: { code: "runner_error", exception: "Not A Class" } }),
      (v: Record<string, unknown>) => ({ ...v, state: "failed", artifact: null, error: { code: "anything", exception: "ValueError" } }),
    ]) {
      double.onView = patch as never
      await fails(readStage1Job(client(), run, view.job_id), "bad_response")
    }
  })

  it("(9) a status reply over STATUS_BYTES_MAX is refused while reading, not after", { timeout: 10_000 }, async () => {
    const stream = endless(/^\/v1\/jobs\//)
    const started = Date.now()
    await fails(readStage1Job(client(), randomUUID(), "0".repeat(32)), "bad_response")
    assert.ok(Date.now() - started < STATUS_TIMEOUT_MS / 2, "stopped reading at the cap, not at the timeout")
    assert.ok(stream.written() < 64 * ARTIFACT_BYTES_MAX, "the reply was not read to its end")
  })
})

describe("artifact reads", () => {
  async function doneJob(kind: Kind = "candidates"): Promise<{ run: string; view: JobView }> {
    const run = randomUUID()
    const view = await submittedJob(run, kind)
    double.finish(view.job_id, { state: "done" })
    return { run, view: (await readStage1Job(client(), run, view.job_id)) as JobView }
  }

  it("(16) both kinds: returns the parsed result, its sha256 the view's and the header's", async () => {
    for (const kind of ["candidates", "treatment_overlap"] as const) {
      const { run, view } = await doneJob(kind)
      assert.deepEqual(await readStage1Artifact(client(), run, view.artifact!), RECORDED_RESULTS[kind])
    }
  })

  it("(5) another run's artifact is refused by the worker", async () => {
    const { view } = await doneJob()
    const thief = randomUUID()
    const err = await readStage1Artifact(client(), thief, view.artifact!).then(
      () => assert.fail("another run read the artifact"),
      (e: unknown) => e as Error
    )
    assertNoLeak(err.message)
    assert.equal(calls(/^\/v1\/artifacts\//).at(-1)?.status, 404)
  })

  // result_version is checked against the view by the workflow's poll step (stage1-job-workflow.test.ts).
  it("(12) bytes, byte count, sha256 or header that differ: artifact_mismatch", async () => {
    const { run, view } = await doneJob()
    const ref = view.artifact!
    const flip = (b: Buffer) => {
      const out = Buffer.from(b)
      out[10] = out[10] === 0x61 ? 0x62 : 0x61
      return out
    }
    const tamper: [string, (a: { bytes: Buffer; sha256: string }) => { bytes: Buffer; sha256: string }][] = [
      ["one byte changed, header kept", (a) => ({ ...a, bytes: flip(a.bytes) })],
      ["one byte changed, header matching the new bytes", (a) => ({ bytes: flip(a.bytes), sha256: sha256Hex(flip(a.bytes)) })],
      ["truncated", (a) => ({ ...a, bytes: a.bytes.subarray(0, a.bytes.length - 1) })],
      ["one byte more", (a) => ({ ...a, bytes: Buffer.concat([a.bytes, Buffer.from(" ")]) })],
      ["a wrong header", (a) => ({ ...a, sha256: "0".repeat(64) })],
    ]
    for (const [what, fn] of tamper) {
      double.onArtifact = fn
      await fails(readStage1Artifact(client(), run, ref), "artifact_mismatch").catch((e: unknown) => assert.fail(`${what}: ${String(e)}`))
    }
    double.onArtifact = null
    for (const [what, wrong] of [
      ["byte count", { ...ref, bytes: ref.bytes + 1 }],
      ["sha256", { ...ref, sha256: "0".repeat(64) }],
    ] as const) {
      await fails(readStage1Artifact(client(), run, wrong), "artifact_mismatch").catch((e: unknown) => assert.fail(`${what}: ${String(e)}`))
    }
    assert.deepEqual(await readStage1Artifact(client(), run, ref), RECORDED_RESULTS.candidates, "the untampered read still passes")
  })

  it("(12) a missing header: artifact_mismatch", async () => {
    const { run, view } = await doneJob()
    const art = calls(/^\/v1\/artifacts\//).length
    double.intercept = (req, res) => {
      if (!req.url?.startsWith("/v1/artifacts/")) return false
      res.writeHead(200, { "content-type": "application/json" }).end(Buffer.from(JSON.stringify(RECORDED_RESULTS.candidates)))
      return true
    }
    await fails(readStage1Artifact(client(), run, view.artifact!), "artifact_mismatch")
    assert.equal(calls(/^\/v1\/artifacts\//).length, art + 1)
  })

  it("(9) an artifact past ARTIFACT_BYTES_MAX is refused while reading, even when the reference claims the cap", { timeout: 10_000 }, async () => {
    const { run, view } = await doneJob()
    const stream = endless(/^\/v1\/artifacts\//, { "stage1-artifact-sha256": view.artifact!.sha256 })
    const started = Date.now()
    await fails(readStage1Artifact(client(), run, { ...view.artifact!, bytes: ARTIFACT_BYTES_MAX }), "artifact_mismatch")
    assert.ok(Date.now() - started < ARTIFACT_TIMEOUT_MS / 2, "stopped reading at the cap, not at the timeout")
    assert.ok(stream.written() < 64 * ARTIFACT_BYTES_MAX, "the reply was not read to its end")
  })
})

describe("review fixes: the client trusts nothing a reply adds", () => {
  it("a redirect is not followed: the token never goes to another address", async () => {
    double.intercept = (req: IncomingMessage, res: ServerResponse) => {
      if (req.url !== "/v1/epoch") return false
      req.resume()
      res.writeHead(302, { location: `${double.url}/v1/epoch?followed` }).end()
      return true
    }
    await assert.rejects(getEpoch(client(), randomUUID()))
    assert.equal(calls(/followed/).length, 0)
  })

  it("a 404 for another job id is bad_response, not unknown", async () => {
    answer(/^\/v1\/jobs\//, 404, { job_id: "f".repeat(32), state: "unknown" })
    await fails(readStage1Job(client(), randomUUID(), "0".repeat(32)), "bad_response")
  })

  it("an artifact 404 without unknown_artifact is bad_response, never the forgotten-artifact 404", async () => {
    const run = randomUUID()
    answer(/^\/v1\/artifacts\//, 404, { contract_version: 1, error: "not_here" })
    const ref = { artifact_id: "0".repeat(32), result_version: 1, sha256: "0".repeat(64), bytes: 2 }
    const err = await fails(readStage1Artifact(client(), run, ref), "bad_response")
    assert.notEqual((err as ExternalCallError).status, 404)
  })

  it("a 422's message keeps field paths and drops anything else the worker sent", async () => {
    const odd = "request.query=/Users/someone/secret"
    answer(/^\/v1\/jobs$/, 422, { contract_version: 1, error: "invalid_request", fields: ["request.top_k", odd, "x".repeat(500)] })
    const run = randomUUID()
    const err = await fails(submitStage1Job(client(), { runId: run, kind: "candidates", idempotencyKey: keyOf(run), epoch: "e", request: CANDIDATES }), "invalid_request")
    assert.match(err.message, /request\.top_k/)
    assert.ok(!err.message.includes("/Users") && !err.message.includes("x".repeat(40)), err.message)
  })
})

describe("stage1ClientFromEnv: loopback only, and no error carries the URL or the key", () => {
  const key = keyEntry(newKey("kid-1", "heisenberg"))
  const envOf = (url: string | undefined) => ({ STAGE1_API_URL: url, STAGE1_JOB_SIGNING_KEY: key })

  for (const url of [
    "http://evil.example",
    "http://127.0.0.1@evil.example",
    "ftp://localhost",
    "http://localhost.:8001",
    "http://user:pw@127.0.0.1:8001",
    "http://127.0.0.1:8001@evil.example:9",
    "not a url",
    "",
  ]) {
    it(`refuses ${JSON.stringify(url)} without echoing it or the key`, () => {
      let message: string | undefined
      try {
        stage1ClientFromEnv(envOf(url))
      } catch (e) {
        message = (e as Error).message
      }
      assert.ok(message !== undefined, "it threw")
      for (const secret of [key, key.split(":")[2], "evil.example", "pw"]) assert.ok(!message.includes(secret), message)
      if (url) assert.ok(!message.includes(url), message)
    })
  }

  it("refuses a missing value", () => {
    assert.throws(() => stage1ClientFromEnv(envOf(undefined)), /STAGE1_API_URL/)
  })

  for (const url of ["http://127.0.0.1:8001", "http://localhost:8001"]) {
    it(`accepts ${url}: the client has that base URL and a signer`, () => {
      const client = stage1ClientFromEnv(envOf(url))
      assert.equal(client.baseUrl, url)
      assert.equal(client.signer.kid, "kid-1")
      assert.equal(client.signer.caller, "heisenberg")
    })
  }
})
