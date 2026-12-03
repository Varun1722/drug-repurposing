// The adapter for the stage 1 candidate service (lib/candidate-service.ts), against a scripted
// service. The live comparison with the Python reference is at the bottom, and runs only when
// STAGE1_API_URL and STAGE1_REFERENCE_JSON are set (see its comment).

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, it } from "node:test"

import {
  pollCandidateJob,
  submitCandidateJob,
  waitForCandidateJob,
} from "../lib/candidate-service"
import { ExternalCallError } from "../lib/retry"
import { mockFetch, networkError, res } from "./_fetch"

const BASE = "http://stage1.internal:8001"
const LIVE_URL = process.env.STAGE1_LIVE_URL
const REFERENCE_JSON = process.env.STAGE1_REFERENCE_JSON
let mock: ReturnType<typeof mockFetch> | undefined

beforeEach(() => {
  process.env.STAGE1_API_URL = `${BASE}/`
})
afterEach(() => {
  mock?.restore()
  mock = undefined
  delete process.env.STAGE1_API_URL
})

const table = { query: "ra", status: "ok", candidates: [{ drug_ec_id: "EC:1" }], coverage: null }
const job = (state: string, extra: object = {}) => res(200, { job_id: "abc", state, ...extra })

async function failure(promise: Promise<unknown>): Promise<ExternalCallError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e
  )
  assert.ok(error instanceof ExternalCallError, `expected ExternalCallError, got ${String(error)}`)
  return error
}

describe("submitCandidateJob", () => {
  it("posts the request under the service's own field names and returns the job id", async () => {
    mock = mockFetch({ "/submit": res(202, { job_id: "abc", state: "queued" }) })
    const out = await submitCandidateJob({ query: "rheumatoid arthritis", topK: 25, matrixOnly: true, variant: "raw" })
    assert.deepEqual(out, { jobId: "abc" })
    const [call] = mock.calls
    assert.equal(call.url, `${BASE}/submit`) // the trailing slash on the base is not doubled
    assert.equal(call.init.method, "POST")
    assert.deepEqual(JSON.parse(String(call.init.body)), {
      query: "rheumatoid arthritis",
      variant: "raw",
      top_k: 25,
      matrix_only: true,
    })
  })

  it("sends only what was asked for, so the service's defaults apply", async () => {
    mock = mockFetch({ "/submit": res(202, { job_id: "abc", state: "queued" }) })
    await submitCandidateJob({ query: "ra" })
    assert.deepEqual(JSON.parse(String(mock.calls[0].init.body)), { query: "ra" })
  })

  it("keeps a falsy option: topK 0 and matrixOnly false are real choices", async () => {
    mock = mockFetch({ "/submit": res(202, { job_id: "abc", state: "queued" }) })
    await submitCandidateJob({ query: "ra", topK: 0, matrixOnly: false })
    assert.deepEqual(JSON.parse(String(mock.calls[0].init.body)), { query: "ra", top_k: 0, matrix_only: false })
  })

  it("does not retry: a repeated submit could start the job twice", async () => {
    mock = mockFetch({ "/submit": res(503, { detail: "too many jobs queued" }) })
    const error = await failure(submitCandidateJob({ query: "ra" }))
    assert.equal(error.kind, "server")
    assert.equal(mock.count("/submit"), 1)
  })

  it("does not retry a lost connection either, and hides the service address", async () => {
    mock = mockFetch({ "/submit": networkError() })
    const error = await failure(submitCandidateJob({ query: "ra" }))
    assert.equal(error.kind, "connection")
    assert.equal(mock.count("/submit"), 1)
    assert.ok(!error.message.includes("stage1.internal"), error.message)
    assert.ok(error.message.includes("<stage1-api>"), error.message)
  })

  it("surfaces a rejected request (422) as a client error", async () => {
    mock = mockFetch({ "/submit": res(422, { detail: [{ msg: "Input should be greater than or equal to 0" }] }) })
    const error = await failure(submitCandidateJob({ query: "ra", topK: -1 }))
    assert.equal(error.kind, "client")
    assert.equal(error.status, 422)
  })

  it("refuses a reply with no job id", async () => {
    mock = mockFetch({ "/submit": res(202, { state: "queued" }) })
    assert.equal((await failure(submitCandidateJob({ query: "ra" }))).kind, "bad_response")
  })

  it("refuses a reply that is not JSON", async () => {
    mock = mockFetch({ "/submit": res(202, "<html>proxy error</html>") })
    assert.equal((await failure(submitCandidateJob({ query: "ra" }))).kind, "bad_response")
  })

  it("fails clearly when STAGE1_API_URL is not set", async () => {
    delete process.env.STAGE1_API_URL
    await assert.rejects(submitCandidateJob({ query: "ra" }), /STAGE1_API_URL not set/)
  })
})

describe("pollCandidateJob", () => {
  it("reports a job that is waiting or running", async () => {
    mock = mockFetch({ "/status/abc": [job("queued"), job("running")] })
    assert.deepEqual(await pollCandidateJob("abc"), { state: "queued", jobId: "abc" })
    assert.deepEqual(await pollCandidateJob("abc"), { state: "running", jobId: "abc" })
  })

  it("returns a finished table exactly as sent, nothing renamed or dropped", async () => {
    mock = mockFetch({ "/status/abc": job("done", { result: table }) })
    const out = await pollCandidateJob("abc")
    assert.equal(out.state, "done")
    assert.deepEqual(out.state === "done" && out.result, table)
  })

  it("a disease nobody scores is a done job, not a failure", async () => {
    mock = mockFetch({ "/status/abc": job("done", { result: { ...table, status: "not_covered", candidates: [] } }) })
    const out = await pollCandidateJob("abc")
    assert.equal(out.state === "done" && out.result.status, "not_covered")
  })

  it("returns a failed scorer as an explicit status with what raised", async () => {
    mock = mockFetch({
      "/status/abc": job("failed", { error: { kind: "ValueError", message: "score file hash changed" } }),
    })
    assert.deepEqual(await pollCandidateJob("abc"), {
      state: "failed",
      jobId: "abc",
      error: { kind: "ValueError", message: "score file hash changed" },
    })
  })

  it("returns an id the service does not know as `unknown`, not as an error", async () => {
    mock = mockFetch({ "/status/gone": res(404, { job_id: "gone", state: "unknown" }) })
    assert.deepEqual(await pollCandidateJob("gone"), { state: "unknown", jobId: "gone" })
  })

  it("treats any other 404 as a wrong address, not as an unknown job", async () => {
    mock = mockFetch({ "/status/abc": res(404, { detail: "Not Found" }) })
    const error = await failure(pollCandidateJob("abc"))
    assert.equal(error.kind, "not_found")
  })

  it("treats a 404 whose body is not JSON (a proxy page) as a wrong address too", async () => {
    for (const reply of [res(404, "<html>Not Found</html>"), res(404, "")]) {
      mock = mockFetch({ "/status/abc": reply })
      assert.equal((await failure(pollCandidateJob("abc"))).kind, "not_found")
      mock.restore()
    }
  })

  it("encodes the job id into the path", async () => {
    mock = mockFetch({ "/status/": res(404, { job_id: "a/b?c", state: "unknown" }) })
    await pollCandidateJob("a/b?c")
    assert.equal(mock.calls[0].url, `${BASE}/status/a%2Fb%3Fc`)
  })

  it("does not retry a failed poll; the caller polls again", async () => {
    mock = mockFetch({ "/status/abc": res(502, "bad gateway") })
    const error = await failure(pollCandidateJob("abc"))
    assert.equal(error.kind, "server")
    assert.equal(mock.count("/status/"), 1)
  })

  it("refuses replies that break the contract", async () => {
    for (const reply of [
      job("done"), // done with no result
      job("done", { result: "table" }),
      job("failed"), // failed with no error
      job("failed", { error: { kind: "X" } }),
      job("paused"), // a state the service does not have
      res(200, []),
      res(200, "not json"),
    ]) {
      mock = mockFetch({ "/status/abc": reply })
      assert.equal((await failure(pollCandidateJob("abc"))).kind, "bad_response")
      mock.restore()
    }
  })
})

describe("waitForCandidateJob", () => {
  const sleeps: number[] = []
  const options = { intervalMs: 250, sleep: async (ms: number) => void sleeps.push(ms) }
  beforeEach(() => void (sleeps.length = 0))

  it("polls on the interval until the job is done", async () => {
    mock = mockFetch({ "/status/abc": [job("queued"), job("running"), job("done", { result: table })] })
    const out = await waitForCandidateJob("abc", options)
    assert.equal(out.state, "done")
    assert.deepEqual(sleeps, [250, 250])
  })

  it("stops at failed and at unknown", async () => {
    mock = mockFetch({ "/status/abc": [job("running"), job("failed", { error: { kind: "OSError", message: "disk" } })] })
    assert.equal((await waitForCandidateJob("abc", options)).state, "failed")
    mock.restore()
    mock = mockFetch({ "/status/abc": res(404, { job_id: "abc", state: "unknown" }) })
    assert.equal((await waitForCandidateJob("abc", options)).state, "unknown")
  })

  it("gives up waiting after the timeout, leaving the job to the service", async () => {
    mock = mockFetch({ "/status/abc": job("running") })
    let clock = 0
    const error = await failure(
      waitForCandidateJob("abc", { ...options, timeoutMs: 1000, now: () => clock, sleep: async (ms) => void (clock += ms) })
    )
    assert.equal(error.kind, "timeout")
    assert.equal(mock.count("/status/"), 5) // t = 0, 250, 500, 750, 1000
  })

  it("lets a failed poll through instead of retrying it", async () => {
    mock = mockFetch({ "/status/abc": [job("running"), networkError()] })
    assert.equal((await failure(waitForCandidateJob("abc", options))).kind, "connection")
  })
})

// The slice's own check: the table that comes back through the adapter is the one the Python
// function writes. It runs only against a live service, so it needs two variables, read once here
// because the hooks above reset STAGE1_API_URL for the scripted tests. Run it by hand:
//   cd services/stage1
//   uv run python -m stage1.combine "rheumatoid arthritis" --out /tmp/ra.local.json
//   uv run uvicorn stage1.serve:app --port 8001
//   cd ../../heisenberg
//   STAGE1_LIVE_URL=http://127.0.0.1:8001 STAGE1_REFERENCE_JSON=/tmp/ra.local.json \
//     node --import tsx --test tests/candidate-service.test.ts
describe("against the live service", { skip: !LIVE_URL || !REFERENCE_JSON }, () => {
  it("returns the same table as the local Python call", async () => {
    process.env.STAGE1_API_URL = LIVE_URL
    const local = JSON.parse(readFileSync(REFERENCE_JSON!, "utf8"))
    const { jobId } = await submitCandidateJob({ query: local.query })
    const finished = await waitForCandidateJob(jobId)
    assert.equal(finished.state, "done")
    assert.deepEqual(finished.state === "done" && finished.result, local)
  })
})
