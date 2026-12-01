"use client";

import { useState } from "react";
import { BiosMark } from "@/components/icons";
import { CHAT_AUTH } from "./content";
import { GithubIcon, GoogleIcon } from "./icons";

/**
 * Left column of /login (docs/specs/chat-auth.spec.md §1.2). Markup and class
 * strings are the source's, verbatim, apart from BIOS → HOUSE and the H1
 * weight (D6: `font-bold`, because the source's only loaded twkEverett face is
 * Bold even though it asks for 600).
 *
 * Visual clone only (D1): the provider buttons do nothing and the form does not
 * submit anywhere.
 */

// The source's shadcn Button, all three buttons. Not `ui/button.tsx`, whose
// variants differ.
const AUTH_BUTTON =
  "inline-flex items-center whitespace-nowrap transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive px-4 py-2 h-12 w-full justify-center gap-3 rounded-full border border-border bg-transparent font-medium text-secondary-foreground text-sm hover:bg-muted hover:text-secondary-foreground dark:hover:bg-white/5";

const AUTH_INPUT =
  "w-full min-w-0 border border-input bg-transparent py-1 shadow-xs outline-none transition-[color,box-shadow] selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 h-12 rounded-full px-5 text-sm";

export function LoginPanel() {
  const [email, setEmail] = useState("");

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
            <div className="flex flex-col gap-1.5">
              <div className="flex w-full flex-col gap-1.5">
                <button type="button" className={AUTH_BUTTON}>
                  <GoogleIcon />
                  {CHAT_AUTH.providers.google}
                </button>
              </div>
              <div className="flex w-full flex-col gap-1.5">
                <button type="button" className={AUTH_BUTTON}>
                  <GithubIcon />
                  {CHAT_AUTH.providers.github}
                </button>
              </div>
            </div>

            <div className="my-5">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-border border-t" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-background px-3 text-muted-foreground uppercase tracking-wider">
                    {CHAT_AUTH.divider}
                  </span>
                </div>
              </div>
            </div>

            <form
              className="flex w-full flex-col gap-1.5"
              onSubmit={(event) => event.preventDefault()}
            >
              <input
                className={AUTH_INPUT}
                aria-label={CHAT_AUTH.email.label}
                autoComplete="email"
                placeholder={CHAT_AUTH.email.placeholder}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              {/* Enabled by any non-empty value; the source does no format
                  check (spec §5.3). Disabled = opacity .5 + pointer-events:none. */}
              <button
                type="submit"
                className={AUTH_BUTTON}
                disabled={email.length === 0}
              >
                {CHAT_AUTH.email.submit}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
