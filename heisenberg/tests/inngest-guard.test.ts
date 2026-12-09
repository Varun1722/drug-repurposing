// 008b failure case (13), second half: `/api/inngest` fails closed on any deployment (lib/inngest-guard.ts). A deployment
// is `VERCEL_ENV` set (preview or production; a preview is a public URL too). Dev mode skips signature checks, so there
// the route refuses to serve when `INNGEST_DEV` is set, and when `INNGEST_SIGNING_KEY` is missing. With `VERCEL_ENV`
// unset (local `next dev` or `next start`) `INNGEST_DEV=1` serves. `NODE_ENV` is not the test: a local `next start` is
// `production` and would break the restart demo. Written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 008-durable-workflow.md, 008b, failure case 13) and local://008b-interfaces.md by an independent author.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { afterEach, describe, it } from "node:test"

import { inngestGuard } from "../lib/inngest-guard"

type Env = Record<string, string | undefined>
const KEY = "signkey-test-0123456789abcdef"
const NO_DEV: Env = {}

describe("inngestGuard: the four cases of the contract", () => {
  it("(13) a preview deployment with INNGEST_DEV set: refused as dev_mode_on_deployment", () => {
    assert.deepEqual(inngestGuard({ VERCEL_ENV: "preview", INNGEST_DEV: "1", INNGEST_SIGNING_KEY: KEY }), { ok: false, reason: "dev_mode_on_deployment" })
  })

  it("(13) a production deployment with INNGEST_DEV set: refused as dev_mode_on_deployment", () => {
    assert.deepEqual(inngestGuard({ VERCEL_ENV: "production", INNGEST_DEV: "1", INNGEST_SIGNING_KEY: KEY }), { ok: false, reason: "dev_mode_on_deployment" })
  })

  it("(13) a deployment without the signing key: refused as signing_key_missing (preview and production)", () => {
    for (const VERCEL_ENV of ["preview", "production"]) {
      assert.deepEqual(inngestGuard({ VERCEL_ENV, ...NO_DEV }), { ok: false, reason: "signing_key_missing" }, VERCEL_ENV)
    }
  })

  it("(13) local (VERCEL_ENV unset) with INNGEST_DEV=1: serves, with no signing key at all", () => {
    assert.deepEqual(inngestGuard({ INNGEST_DEV: "1" }), { ok: true })
  })

  it("a deployment in cloud mode with its signing key serves", () => {
    for (const VERCEL_ENV of ["preview", "production"]) {
      assert.deepEqual(inngestGuard({ VERCEL_ENV, INNGEST_SIGNING_KEY: KEY }), { ok: true }, VERCEL_ENV)
    }
  })
})

describe("inngestGuard: the edges", () => {
  it("any non-empty INNGEST_DEV counts as dev mode on a deployment, even `0` and `false`", () => {
    for (const INNGEST_DEV of ["1", "0", "false", "true", "no", " "]) {
      assert.deepEqual(inngestGuard({ VERCEL_ENV: "production", INNGEST_DEV, INNGEST_SIGNING_KEY: KEY }), { ok: false, reason: "dev_mode_on_deployment" }, JSON.stringify(INNGEST_DEV))
    }
  })

  it("an empty INNGEST_DEV is not set: a deployment with its key serves", () => {
    assert.deepEqual(inngestGuard({ VERCEL_ENV: "production", INNGEST_DEV: "", INNGEST_SIGNING_KEY: KEY }), { ok: true })
  })

  it("an empty INNGEST_SIGNING_KEY is missing on a deployment", () => {
    for (const VERCEL_ENV of ["preview", "production"]) {
      assert.deepEqual(inngestGuard({ VERCEL_ENV, INNGEST_SIGNING_KEY: "" }), { ok: false, reason: "signing_key_missing" })
    }
  })

  it("an empty VERCEL_ENV is not a deployment: local rules apply", () => {
    assert.deepEqual(inngestGuard({ VERCEL_ENV: "", INNGEST_DEV: "1" }), { ok: true })
    assert.deepEqual(inngestGuard({ VERCEL_ENV: "" }), { ok: true })
  })

  it("on a deployment with both faults, dev mode is reported first", () => {
    assert.deepEqual(inngestGuard({ VERCEL_ENV: "preview", INNGEST_DEV: "1" }), { ok: false, reason: "dev_mode_on_deployment" })
  })

  it("NODE_ENV is ignored: the answer is the same for every value, locally and on a deployment", () => {
    const seen = new Set<string>()
    for (const NODE_ENV of [undefined, "development", "production", "test", "", "staging"]) {
      const local = inngestGuard({ NODE_ENV, INNGEST_DEV: "1" })
      assert.deepEqual(local, { ok: true }, `local, NODE_ENV=${NODE_ENV}`)
      const deployed = inngestGuard({ NODE_ENV, VERCEL_ENV: "preview", INNGEST_DEV: "1", INNGEST_SIGNING_KEY: KEY })
      assert.deepEqual(deployed, { ok: false, reason: "dev_mode_on_deployment" }, `preview, NODE_ENV=${NODE_ENV}`)
      const noKey = inngestGuard({ NODE_ENV, VERCEL_ENV: "production" })
      assert.deepEqual(noKey, { ok: false, reason: "signing_key_missing" }, `production, NODE_ENV=${NODE_ENV}`)
      seen.add(String(NODE_ENV))
    }
    assert.equal(seen.size, 6, "saw every NODE_ENV value")
  })

  it("reads only the env it is given, not process.env", () => {
    const saved = { ...process.env }
    try {
      process.env.VERCEL_ENV = "production"
      process.env.INNGEST_DEV = "1"
      delete process.env.INNGEST_SIGNING_KEY
      assert.deepEqual(inngestGuard({}), { ok: true })
    } finally {
      for (const k of ["VERCEL_ENV", "INNGEST_DEV", "INNGEST_SIGNING_KEY"]) {
        if (saved[k] === undefined) delete process.env[k]
        else process.env[k] = saved[k]
      }
    }
  })
})

describe("/api/inngest answers 503 {error: reason} without serving when the guard fails", () => {
  const names = ["VERCEL_ENV", "INNGEST_DEV", "INNGEST_SIGNING_KEY"] as const
  const saved: Env = Object.fromEntries(names.map((n) => [n, process.env[n]]))
  afterEach(() => {
    for (const n of names) {
      if (saved[n] === undefined) delete process.env[n]
      else process.env[n] = saved[n]
    }
  })

  const routeUrl = new URL("../app/api/inngest/route.ts", import.meta.url)

  it("the route file calls inngestGuard, and not requireUser (Inngest is not a signed-in user; it signs its requests)", () => {
    const source = readFileSync(routeUrl, "utf8")
    assert.ok(source.includes("inngestGuard("), "the route does not call inngestGuard")
    assert.ok(!source.includes("requireUser"), "Inngest's calls carry no Clerk session")
  })

  const cases: [string, Env, string][] = [
    ["preview with dev mode", { VERCEL_ENV: "preview", INNGEST_DEV: "1", INNGEST_SIGNING_KEY: KEY }, "dev_mode_on_deployment"],
    ["production with dev mode", { VERCEL_ENV: "production", INNGEST_DEV: "1", INNGEST_SIGNING_KEY: KEY }, "dev_mode_on_deployment"],
    ["a deployment without the signing key", { VERCEL_ENV: "production" }, "signing_key_missing"],
  ]
  for (const [what, env, reason] of cases) {
    it(`(13) ${what}: every method answers 503 {error: "${reason}"}`, async () => {
      for (const n of names) delete process.env[n]
      Object.assign(process.env, env)
      const mod = await import(routeUrl.href)
      const methods = ["GET", "POST", "PUT"].filter((m) => typeof mod[m] === "function")
      assert.ok(methods.length > 0, "the route exports no handler")
      for (const method of methods) {
        const call = mod[method] as (req: Request, ctx: unknown) => Promise<Response>
        const out = await call(new Request("http://localhost/api/inngest", { method, body: method === "GET" ? undefined : "{}" }), {})
        assert.equal(out.status, 503, method)
        assert.deepEqual(await out.json(), { error: reason }, method)
      }
    })
  }
})
