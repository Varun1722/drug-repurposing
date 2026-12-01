"use client";

import { SignIn } from "@clerk/nextjs";
import { AFTER_SIGN_IN_URL } from "@/lib/auth-urls";

/**
 * Clerk's sign-in box, restyled to the design's /login: the design's heading sits above it, so
 * Clerk's own header is hidden, and the provider buttons take the design's pill shape. Colours
 * come from the `.chat-auth` tokens, so it follows the light/dark toggle. The sign-in methods
 * themselves (Google, GitHub) are switched on in the Clerk dashboard, not here.
 *
 * The provider's `cssLayerName` (app/layout.tsx) plus the layer order at the top of globals.css lets
 * the Tailwind classes below override Clerk's built-in styles. Hash routing keeps this on the
 * single /login page.
 */
export function ClerkSignIn() {
  return (
    <SignIn
      routing="hash"
      fallbackRedirectUrl={AFTER_SIGN_IN_URL}
      signUpFallbackRedirectUrl={AFTER_SIGN_IN_URL}
      appearance={{
        variables: {
          colorBackground: "transparent",
          colorForeground: "var(--foreground)",
          colorMutedForeground: "var(--muted-foreground)",
          colorPrimary: "var(--primary)",
          colorInput: "transparent",
          colorInputForeground: "var(--foreground)",
          colorNeutral: "var(--foreground)",
          borderRadius: "0.5rem",
          fontFamily: "inherit",
        },
        elements: {
          rootBox: "w-full",
          // Clerk redefines --border and --accent on its own elements, so colours here use --input (same grey) and --muted instead.
          // Clerk clips its box (overflow, rounded corners), which cut off the pill borders and the "Last used" badge.
          cardBox: "w-full max-w-none overflow-visible! rounded-none! border-0 bg-transparent shadow-none",
          card: "m-0! w-full gap-1.5 rounded-none! border-0 bg-transparent p-0 shadow-none",
          header: "hidden",
          main: "gap-1.5",
          socialButtons: "grid grid-cols-1 gap-1.5",
          socialButtonsBlockButton:
            "h-12 w-full rounded-full border border-input! bg-transparent! text-sm font-medium text-secondary-foreground shadow-none hover:bg-muted! dark:hover:bg-white/5!",
          socialButtonsBlockButtonText: "text-sm font-medium",
          dividerLine: "bg-input",
          dividerText: "text-xs uppercase tracking-wider text-muted-foreground",
          formFieldInput: "h-12 rounded-full border border-input bg-transparent px-5 text-sm shadow-none",
          formButtonPrimary: "h-12 rounded-full bg-primary text-sm font-medium text-primary-foreground shadow-none hover:bg-primary/90",
          // The footer paints a gradient with background-image, which bg-transparent alone does not remove.
          footer: "mt-4! bg-none! bg-transparent! p-0!",
          footerAction: "text-muted-foreground",
        },
      }}
    />
  );
}
