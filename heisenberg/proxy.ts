import { clerkMiddleware } from "@clerk/nextjs/server"
import { NextResponse } from "next/server"

import { AFTER_SIGN_IN_URL, SIGN_IN_URL } from "@/lib/auth-urls"
import { isProtectedPath } from "@/lib/protected-paths"

// Next 16 calls this file proxy.ts (middleware.ts on Next 15). It runs on API routes too, which is
// what makes auth() work inside their handlers. API routes check the user themselves (lib/auth.ts);
// here the app pages (lib/protected-paths.ts) are closed to signed-out visitors, who are sent to
// the sign-in page. A signed-in visitor who opens the sign-in page goes straight to the app.
export default clerkMiddleware(
  async (auth, req) => {
    const { pathname } = req.nextUrl
    if (isProtectedPath(pathname)) {
      await auth.protect()
      return
    }
    if (pathname === SIGN_IN_URL && (await auth()).userId) {
      return NextResponse.redirect(new URL(AFTER_SIGN_IN_URL, req.url))
    }
  },
  { signInUrl: SIGN_IN_URL, signUpUrl: SIGN_IN_URL },
)

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    // oxlint-disable-next-line unicorn/prefer-string-raw -- Next parses `matcher` statically; a tagged template is not a constant.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
}
