"use client";

import { BiosMark } from "@/components/icons";
import { CHAT_AUTH } from "./content";
import { ClerkSignIn } from "./ClerkSignIn";

/**
 * Left column of /login (docs/specs/chat-auth.spec.md §1.2). Markup and class
 * strings are the source's, verbatim, apart from BIOS → HOUSE and the H1
 * weight (D6: `font-bold`, because the source's only loaded twkEverett face is
 * Bold even though it asks for 600).
 *
 * Sign-in is Clerk's own box (ClerkSignIn), restyled to this page, in place of the
 * source's inert provider buttons and email form.
 */

export function LoginPanel() {
  return (
    <div className="flex min-h-0 w-full flex-col md:w-[360px] md:flex-none">
      <div className="flex shrink-0 items-center px-6 pt-6 md:pt-8">
        <a
          aria-label={CHAT_AUTH.logo.label}
          className="inline-flex transition-opacity hover:opacity-70"
          href={CHAT_AUTH.logo.href}
        >
          <BiosMark
            aria-hidden="true"
            className="size-6 animate-logo-spin-in text-foreground"
          />
        </a>
      </div>

      <div className="flex min-h-0 flex-1 animate-sidebar-slide-in flex-col overflow-y-auto px-6 pt-8 pb-10">
        <div className="mt-12 w-full max-w-sm shrink-0">
          <h1 className="font-bold text-2xl text-secondary-foreground tracking-tight">
            {CHAT_AUTH.heading}
          </h1>
          <p className="mt-2 text-muted-foreground text-sm leading-relaxed">
            {CHAT_AUTH.subcopy}
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col justify-center py-8">
          <div className="w-full max-w-sm">
            <ClerkSignIn />
          </div>
        </div>
      </div>
    </div>
  );
}
