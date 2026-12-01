import { clerkMiddleware } from "@clerk/nextjs/server"

// Next 16 calls this file proxy.ts (middleware.ts on Next 15). It runs on API routes too, which is
// what makes auth() work inside their handlers. API routes check the user themselves (lib/auth.ts);
// here only the legacy app page (/legacy) is closed to signed-out visitors, who are sent to sign-in.
export default clerkMiddleware(async (auth, req) => {
  if (req.nextUrl.pathname === "/legacy") await auth.protect()
})

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
}
