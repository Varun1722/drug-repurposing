"use client";

import { useRouter } from "next/navigation";
import { CHAT_APP } from "./content";
import { CentralIcon } from "./icons";
import { PAGE_BUTTON } from "./page-styles";

/**
 * `/shared-chats` — "Shared Research" empty state (class strings verbatim from
 * chat.bio.xyz; docs/specs/chat-nav-pages.spec.md). The account has no shared
 * research, so only the empty state exists. The CTA is a hard navigation to
 * `/chat` in the source; here it is a client navigation to the same URL.
 */
export function SharedResearch() {
  const router = useRouter();
  const { sharedResearch: c } = CHAT_APP;

  return (
    <div className="flex flex-1 items-center justify-center px-4">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
          <CentralIcon name="IconShareOs" className="h-7 w-7 text-primary" />
        </div>
        <h2 className="mb-2 font-semibold text-xl">{c.title}</h2>
        <p className="mb-6 text-muted-foreground text-sm">{c.description}</p>
        <div className="mb-6 rounded-lg bg-muted/30 p-4 text-left">
          <h3 className="mb-3 font-medium text-foreground text-sm">{c.howTitle}</h3>
          <ol className="space-y-2.5 text-muted-foreground text-sm">
            {c.steps.map((step, i) => {
              const [before, after] = step.split("{share}");
              return (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 font-medium text-primary text-xs">
                    {i + 1}
                  </span>
                  <span>
                    {before}
                    {after !== undefined && (
                      <>
                        <CentralIcon name="IconShareOs" className="mx-0.5 inline h-3.5 w-3.5" />
                        {after}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <button type="button" onClick={() => router.push("/chat")} className={PAGE_BUTTON}>
          {c.cta}
        </button>
      </div>
    </div>
  );
}
