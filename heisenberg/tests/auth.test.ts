// Every API route is closed to signed-out callers, and a route added later cannot
// ship without the check. The handlers run for real; only the Clerk lookup is swapped.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { afterEach, describe, it } from "node:test"

import { SESSION_EXPIRED_MESSAGE, apiFetch } from "../lib/api-fetch"
import { requireUser, setAuthResolver } from "../lib/auth"
import { mockFetch, res } from "./_fetch"

const signedOut = async () => ({ isAuthenticated: false, userId: null })

afterEach(() => setAuthResolver(null))

describe("requireUser", () => {
  it("returns the user id when signed in", async () => {
    setAuthResolver(async () => ({ isAuthenticated: true, userId: "user_1" }))
    assert.deepEqual(await requireUser(), { userId: "user_1" })
  })

  it("answers 401 with a JSON message when signed out", async () => {
    setAuthResolver(signedOut)
    const out = await requireUser()
    assert.ok(out instanceof Response)
    assert.equal(out.status, 401)
    assert.deepEqual(await out.json(), { error: "Sign in to continue." })
  })

  it("answers 401 when the session is not authenticated even if an id is present", async () => {
    setAuthResolver(async () => ({ isAuthenticated: false, userId: "user_1" }))
    const out = await requireUser()
    assert.ok(out instanceof Response)
    assert.equal(out.status, 401)
  })
})

const apiDir = new URL("../app/api/", import.meta.url)
const routeFiles = readdirSync(apiDir, { recursive: true, encoding: "utf8" })
  .filter((p) => p.endsWith("route.ts"))
  .sort()

describe("API routes", () => {
  it("finds the routes (guards the list below against an empty glob)", () => {
    assert.ok(routeFiles.length >= 9, `found ${routeFiles.join(", ")}`)
  })

  for (const file of routeFiles) {
    it(`${file}: every handler calls requireUser before doing anything`, () => {
      const source = readFileSync(new URL(file, apiDir), "utf8")
      const handlers = [...source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\(/g)]
      assert.ok(handlers.length > 0, "no handler found")
      for (const handler of handlers) {
        const start = handler.index!
        const check = source.indexOf("await requireUser()", start)
        assert.notEqual(check, -1, `${handler[1]} does not call requireUser()`)
        // Nothing may run before the check: no try block, no body read, no other handler.
        const before = source.slice(start + handler[0].length, check)
        assert.ok(!/\btry\b|req\.json|req\.text|export async function/.test(before), `${handler[1]}: code runs before requireUser()`)
      }
    })

    it(`${file}: every handler answers 401 to a signed-out caller without a network call`, async () => {
      setAuthResolver(signedOut)
      const http = mockFetch({})
      try {
        const mod = await import(new URL(file, apiDir).href)
        const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => typeof mod[m] === "function")
        assert.ok(methods.length > 0)
        for (const method of methods) {
          const call = mod[method] as (req: Request, ctx: unknown) => Promise<Response>
          const req = new Request("http://localhost/api/x", { method, body: method === "GET" ? undefined : "{}" })
          const out = await call(req, { params: Promise.resolve({ id: "x" }) })
          assert.equal(out.status, 401, method)
        }
        assert.equal(http.calls.length, 0)
      } finally {
        http.restore()
      }
    })
  }
})

describe("apiFetch", () => {
  it("turns a 401 into the session-expired message", async () => {
    const http = mockFetch({ "/api/review": res(401, { error: "Sign in to continue." }) })
    try {
      await assert.rejects(apiFetch("/api/review"), { message: SESSION_EXPIRED_MESSAGE })
    } finally {
      http.restore()
    }
  })

  it("hands back any other response, errors included, for the caller to read", async () => {
    const http = mockFetch({ "/api/ok": res(200, { a: 1 }), "/api/bad": res(500, { error: "boom" }) })
    try {
      assert.equal((await apiFetch("/api/ok")).status, 200)
      assert.equal((await apiFetch("/api/bad")).status, 500)
    } finally {
      http.restore()
    }
  })
})
