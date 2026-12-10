// 008c: until a UI slice shows the estimate and a Cancel button, the browser approves on the researcher's behalf:
// the create-run request carries `approve: true` and nothing else new (the server enforces everything else: the
// mode defaults to Deep, a ceiling cannot be raised from the browser).

import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { startDiseaseRun } from "../components/sections/chat-app/run-sessions"
import { mockFetch, res } from "./_fetch"
import { until } from "./_spend"

let http: ReturnType<typeof mockFetch> | undefined
afterEach(() => {
  http?.restore()
  http = undefined
})

describe("startDiseaseRun", () => {
  it("creates the run with exactly { disease, approve: true }: no mode, no ceiling, no hash from the browser", async () => {
    http = mockFetch({
      "/api/runs": (call) => (call.init.method === "POST" ? res(201, { runId: "run-1" }) : res(200, { runs: [] })),
      "/api/review": res(500, { error: "stop here" }), // the background session ends at once; the request under test is the first
    })
    assert.equal(await startDiseaseRun("  lupus  "), "run-1")
    const create = http.calls.find((c) => c.url.endsWith("/api/runs") && c.init.method === "POST")
    assert.ok(create, "the run was created with a POST")
    assert.deepEqual(JSON.parse(String(create.init.body)), { disease: "lupus", approve: true })
    await until(() => http!.calls.some((c) => c.url.endsWith("/api/review"))) // the background session has made its call: nothing is left to race the restore
  })
})
