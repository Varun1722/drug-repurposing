// Who is calling an API route. Every handler under app/api starts with
// `const user = await requireUser(); if (user instanceof Response) return user`
// (tests/auth.test.ts fails if a route does not). The proxy only sends signed-out
// page visitors to sign-in; it is not what protects the data.

import { NextResponse } from "next/server"

interface AuthState {
  isAuthenticated: boolean
  userId: string | null
}

type AuthResolver = () => Promise<AuthState>

const clerkResolver: AuthResolver = async () => {
  // Imported on first use so tests, which replace the resolver, never load Clerk.
  const { auth } = await import("@clerk/nextjs/server")
  return auth()
}

let resolveAuth: AuthResolver = clerkResolver

/** Test seam: node:test on Node 20 cannot mock modules, so tests swap the resolver (null restores Clerk). */
export function setAuthResolver(resolver: AuthResolver | null): void {
  resolveAuth = resolver ?? clerkResolver
}

/** The signed-in user's id, or a 401 response to return as is (401 = not signed in, 403 = not allowed). */
export async function requireUser(): Promise<{ userId: string } | Response> {
  const { isAuthenticated, userId } = await resolveAuth()
  if (!isAuthenticated || !userId) {
    return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
  }
  return { userId }
}
