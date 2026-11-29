# Clerk skills (vendored)

`clerk-nextjs-patterns`, `clerk-webhooks`, `clerk-setup` and `clerk-testing` are copied unchanged from
[clerk/skills](https://github.com/clerk/skills) at commit `0a5a49e` (2026-11-25), MIT licence (declared in
that repo's `plugin.json`). Their `evals/` folders were left out. To update, copy the folders again from a
newer commit after reading the diff.

Project decisions that override these skills:

- The Clerk plugin and Clerk MCP server are deliberately **not** installed. Skip the "Install the Clerk
  plugin" step in `clerk-setup`, and never run `clerk init` here: Clerk is already set up (`heisenberg/proxy.ts`,
  `heisenberg/lib/auth.ts`).
- API route handlers return 401 through `requireUser()` in `heisenberg/lib/auth.ts`, not `auth.protect()`
  (which answers 404 to API requests). `heisenberg/tests/auth.test.ts` enforces it on every route.
