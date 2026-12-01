// Which page routes need a signed-in user. Used by proxy.ts; kept free of Clerk so a test can check it.
//
// API routes are not listed: each one checks the user itself (lib/auth.ts requireUser) and answers 401
// JSON, which a page redirect would hide from fetch(). Public pages: /, /login, /blog, /deck.

const PROTECTED_PAGES = [
  // The design's logged-in app (app/(chat-app)/): the chat, and the four sidebar pages.
  "/chat",
  "/shared-chats",
  "/research-center",
  "/binder-runs",
  "/papers",
  // Review page for the results panel; remove with it.
  "/results-preview",
  // The original three-column app, until the new UI replaces it.
  "/legacy",
]

/**
 * True if `pathname` is one of the protected pages or below it ("/chat/abc", but not "/chatter").
 * A path ending in a file extension is a static file from public/ and stays open: the login page
 * loads its molecule from /chat/2FHA.pdb before anyone has signed in.
 */
export function isProtectedPath(pathname: string): boolean {
  if (/\.[A-Za-z0-9]+$/.test(pathname)) return false
  return PROTECTED_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`))
}
