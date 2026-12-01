// Where sign-in lives and where people land afterwards. Set in code (ClerkProvider, the proxy) rather
// than in env vars so a Vercel deploy needs no extra settings.

export const SIGN_IN_URL = "/login"
export const AFTER_SIGN_IN_URL = "/chat"
