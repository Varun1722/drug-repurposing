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

// Routes called by another service, not by a signed-in user: they check the sender's signature
// instead of a session. Only the routes listed here may skip requireUser().
const SIGNED_ROUTES = ["webhooks/clerk/route.ts"]
// 008b: Inngest calls /api/inngest with its own signature (checked by `serve`), and the route fails closed on any
// deployment through inngestGuard (tests/inngest-guard.test.ts runs it). Not a signed-in user either.
const INNGEST_ROUTES = ["inngest/route.ts"]
const userRoutes = routeFiles.filter((f) => !SIGNED_ROUTES.includes(f) && !INNGEST_ROUTES.includes(f))

/**
 * Where each HTTP handler's body starts. A handler is either `export async function POST(` or
 * wrapped for tracing, `export const POST = traced("step", handlePost)`: then the body checked is
 * that of `async function handlePost(`. match[1] is the method either way.
 */
function routeHandlers(source: string): RegExpMatchArray[] {
  const handlers = [...source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\(/g)]
  for (const [, method, inner] of source.matchAll(/export const (GET|POST|PUT|PATCH|DELETE) = traced\("[^"]+", (\w+)/g)) {
    const definitions = [...source.matchAll(new RegExp(`async function ${inner}\\(`, "g"))]
    assert.equal(definitions.length, 1, `${method}: the function it wraps, ${inner}, is not defined exactly once`)
    const definition = definitions[0]
    definition[1] = method
    handlers.push(definition)
  }
  return handlers
}

describe("API routes", () => {
  it("finds the routes (guards the list below against an empty glob)", () => {
    assert.ok(userRoutes.length >= 9, `found ${routeFiles.join(", ")}`)
    for (const file of [...SIGNED_ROUTES, ...INNGEST_ROUTES]) assert.ok(routeFiles.includes(file), `${file} is listed but does not exist`)
  })

  it("the stage 1 route is a user route (so every handler below is checked for requireUser first)", () => {
    assert.ok(userRoutes.includes("runs/[id]/stage1/route.ts"), `found ${userRoutes.join(", ")}`)
  })

  for (const file of INNGEST_ROUTES) {
    it(`${file}: calls inngestGuard before serving anything`, () => {
      const source = readFileSync(new URL(file, apiDir), "utf8")
      const guard = source.indexOf("inngestGuard(")
      assert.notEqual(guard, -1, "does not call inngestGuard()")
      assert.ok(!source.slice(0, guard).includes("requireUser"), "no user check is expected here")
    })
  }

  for (const file of SIGNED_ROUTES) {
    it(`${file}: every handler verifies the signature before doing anything, and rejects an unsigned request`, async () => {
      const source = readFileSync(new URL(file, apiDir), "utf8")
      const handlers = routeHandlers(source)
      assert.ok(handlers.length > 0, "no handler found")
      for (const handler of handlers) {
        const start = handler.index! + handler[0].length
        const check = source.indexOf("await verifyWebhook(", start)
        assert.notEqual(check, -1, `${handler[1]} does not call verifyWebhook()`)
        assert.ok(!/req\.json|req\.text|getDb|export async function/.test(source.slice(start, check)), `${handler[1]}: code runs before verifyWebhook()`)
      }
      const saved = process.env.CLERK_WEBHOOK_SIGNING_SECRET
      process.env.CLERK_WEBHOOK_SIGNING_SECRET = "whsec_dGVzdHNlY3JldHRlc3RzZWNyZXQ="
      const http = mockFetch({})
      try {
        const mod = await import(new URL(file, apiDir).href)
        for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => typeof mod[m] === "function")) {
          const out = await mod[method](new Request("http://localhost/api/x", { method, body: method === "GET" ? undefined : "{}" }))
          assert.equal(out.status, 400, method)
        }
        assert.equal(http.calls.length, 0)
      } finally {
        http.restore()
        if (saved === undefined) delete process.env.CLERK_WEBHOOK_SIGNING_SECRET
        else process.env.CLERK_WEBHOOK_SIGNING_SECRET = saved
      }
    })
  }

  for (const file of userRoutes) {
    it(`${file}: every handler calls requireUser before doing anything`, () => {
      const source = readFileSync(new URL(file, apiDir), "utf8")
      const handlers = routeHandlers(source)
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
