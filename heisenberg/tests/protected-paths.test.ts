// The design's logged-in pages are closed to signed-out visitors, and a page added later cannot
// ship unprotected. Only the path rule is tested here; Clerk does the redirect.

import assert from "node:assert/strict"
import { readdirSync } from "node:fs"
import { describe, it } from "node:test"

import { isProtectedPath } from "../lib/protected-paths"

describe("isProtectedPath", () => {
  it("protects the app pages and anything below them", () => {
    for (const p of ["/chat", "/chat/abc", "/shared-chats", "/research-center", "/binder-runs", "/papers", "/legacy", "/results-preview"]) {
      assert.equal(isProtectedPath(p), true, p)
    }
  })

  it("leaves the public pages open", () => {
    for (const p of ["/", "/login", "/blog", "/deck", "/icon.svg"]) {
      assert.equal(isProtectedPath(p), false, p)
    }
  })

  it("does not match a path that only starts with a protected name", () => {
    assert.equal(isProtectedPath("/chatter"), false)
    assert.equal(isProtectedPath("/legacy-notes"), false)
  })

  it("leaves static files open, even under a protected name", () => {
    assert.equal(isProtectedPath("/chat/2FHA.pdb"), false)
    assert.equal(isProtectedPath("/legacy/logo.svg"), false)
  })

  it("leaves API routes to their own check", () => {
    assert.equal(isProtectedPath("/api/runs"), false)
  })
})

describe("every page of the logged-in app is protected", () => {
  const groupDir = new URL("../app/(chat-app)/", import.meta.url)
  const pages = readdirSync(groupDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)

  it("finds the pages to check", () => {
    assert.ok(pages.length >= 5, `found ${pages.join(", ")}`)
  })

  for (const page of pages) {
    it(`/${page}`, () => assert.equal(isProtectedPath(`/${page}`), true))
  }

  it("/legacy", () => assert.equal(isProtectedPath("/legacy"), true))
})
