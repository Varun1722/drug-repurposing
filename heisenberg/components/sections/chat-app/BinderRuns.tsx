"use client";

import { useRouter } from "next/navigation";
import { CHAT_APP } from "./content";
import { CentralIcon } from "./icons";
import { PAGE_BUTTON } from "./page-styles";

/**
 * `/binder-runs` — "No binder runs yet" empty state (verbatim from
 * chat.bio.xyz; docs/specs/chat-nav-pages.spec.md). The CTA goes to `/chat`
 * like the source's `router.push("/chat")`. Note the source's card is
 * `max-w-sm` with no horizontal padding, so at 390px it is 384px wide.
 */
export function BinderRuns() {
  const router = useRouter();
  const { binderRuns: c } = CHAT_APP;

  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
          <CentralIcon name="IconAtom" className="h-8 w-8 text-primary" />
        </div>
        <h2 className="mb-2 font-semibold text-lg">{c.title}</h2>
        <p className="mb-6 text-muted-foreground text-sm">{c.description}</p>
        <button type="button" onClick={() => router.push("/chat")} className={PAGE_BUTTON}>
          <CentralIcon name="IconPlusMedium" className="mr-2 h-4 w-4" />
          {c.cta}
        </button>
      </div>
    </div>
  );
}
