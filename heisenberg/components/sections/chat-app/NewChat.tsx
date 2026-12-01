"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Composer } from "./Composer";
import { CHAT_APP } from "./content";
import { createConversation, createMdConversation, createTargetConversation } from "./conversation-store";
import { startDiseaseRun } from "./run-sessions";
import { CentralIcon } from "./icons";
import { NotificationsPopover } from "./NotificationsPopover";
import { PlanningFlow } from "./PlanningFlow";
import { RESEARCH_FLOW } from "./research-content";
import { cancelPlanning, startPlanning, usePlanning } from "./research-store";

/**
 * `/chat` — the empty "new chat" state (heading, composer, tool chips, bell).
 * Sending creates a mock conversation and opens `/chat/[id]`, where the reply
 * streams in; the source does a full page load to the same URL. The exception
 * is the Drug Repurposing mode: it creates a real saved run and starts the
 * pipeline (run-sessions.ts).
 *
 * Scientific Report is different (docs/specs/chat-research-flow.spec.md): Send
 * stays on `/chat`, locks the composer under a toast while the query is
 * analyzed, then `PlanningFlow` replaces the empty state with the clarifying
 * questions and the plan. Only Accept navigates to `/chat/[id]`.
 */
export function NewChat() {
  const router = useRouter();
  const planning = usePlanning();
  // A real run is being created (the Drug Repurposing mode); an error from that stays under the composer.
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // Leaving `/chat` abandons a plan that was never accepted.
  useEffect(() => cancelPlanning, []);

  const planningScreen = planning !== null && planning.phase !== "analyzing";

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-end px-4 py-4 sm:px-6">
        <NotificationsPopover />
      </header>

      {planning?.phase === "analyzing" && (
        <div
          role="status"
          className="absolute top-3 left-1/2 z-20 flex w-[min(348px,calc(100%-2rem))] -translate-x-1/2 animate-in items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 text-muted-foreground text-sm shadow-lg fade-in-0 slide-in-from-top-2"
        >
          <CentralIcon name="IconCircleInfo" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{RESEARCH_FLOW.toast}</p>
        </div>
      )}

      {planningScreen ? (
        <PlanningFlow onAccepted={(id) => router.push(`/chat/${id}`)} />
      ) : (
        <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 py-8 sm:px-6 sm:py-12 justify-center">
          <div className="flex w-full flex-col items-center">
            <h1 className="mb-6 text-center font-normal text-foreground/80 text-lg tracking-tight sm:mb-8 sm:text-2xl">
              {CHAT_APP.heading}
            </h1>
            <div className="w-full max-w-3xl">
              <div className="flex flex-col">
                <Composer
                  pending={planning?.phase === "analyzing" || starting}
                  onSend={(text, mode, research, tool) => {
                    // The one real mode: it creates a saved run and opens it while the pipeline starts.
                    if (mode === "Drug Repurposing") {
                      setStartError(null);
                      setStarting(true);
                      startDiseaseRun(text)
                        .then((id) => router.push(`/chat/${id}`))
                        .catch((error) => setStartError(error instanceof Error ? error.message : "The run could not start."))
                        .finally(() => setStarting(false));
                      return "keep";
                    }
                    if (mode === "Scientific Report") {
                      startPlanning(text, research.depth, research.autonomy);
                      return "keep";
                    }
                    if (tool === "target-analysis") {
                      router.push(`/chat/${createTargetConversation(text)}`);
                      return;
                    }
                    if (tool === "molecular-dynamics") {
                      router.push(`/chat/${createMdConversation(text)}`);
                      return;
                    }
                    const id = createConversation(text, mode);
                    router.push(`/chat/${id}`);
                  }}
                />
                {startError && (
                  <p role="alert" className="mt-3 text-center text-destructive text-sm">
                    {startError}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
