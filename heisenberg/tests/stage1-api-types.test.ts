// 008s: lib/stage1-api.d.ts is what openapi-typescript makes from the worker's committed OpenAPI document
// (services/stage1/openapi/stage1-jobs.v1.json, itself checked against the app by the Python test
// test_openapi_contract.py). With the zod-to-generated-type checks in lib/candidate-service.ts, a schema
// change on either side fails a check. Fix: `pnpm stage1:types`.

import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { it } from "node:test"

const root = join(import.meta.dirname, "..")

it("the committed stage 1 API types are generated from the committed OpenAPI document", () => {
  const dir = mkdtempSync(join(tmpdir(), "stage1-api-"))
  try {
    const out = join(dir, "stage1-api.d.ts")
    const cli = join(root, "node_modules", ".bin", "openapi-typescript")
    execFileSync(cli, [join(root, "..", "services", "stage1", "openapi", "stage1-jobs.v1.json"), "-o", out], { stdio: "ignore" })
    assert.equal(readFileSync(join(root, "lib", "stage1-api.d.ts"), "utf8"), readFileSync(out, "utf8"), "stale: run `pnpm stage1:types`")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
