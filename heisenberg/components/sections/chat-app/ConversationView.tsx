"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Composer } from "./Composer";
import { ConversationTitleBar } from "./ConversationTitleBar";
import {
  hydrateFromStorage,
  isBusy,
  loadRunDetail,
  sendMessage,
  useConversationStore,
} from "./conversation-store";
import { CentralIcon } from "./icons";
import { MessageThread } from "./MessageThread";
import { ResearchView } from "./ResearchView";
import { ResultsPanel } from "./results";
import { savedRunToPanelProps } from "./run-conversation";
import { sessionToPanelProps, useRunSession } from "./run-sessions";
import { TargetPanel } from "./target/TargetPanel";

/** Distance from the bottom (px) that still counts as "at the bottom". */
const STICK_THRESHOLD = 80;

/**
 * `/chat/[id]` — title bar, scrollable thread, scroll-to-bottom pill and the
 * composer row (docs/chat/authed/CONVERSATION-RECON.md § Conversation page
 * chrome). The thread follows a streaming reply unless the user has scrolled
 * up. An unknown id (e.g. a chat from before the tab was closed) goes back to
 * `/chat`.
 */
export function ConversationView({ id }: { id: string }) {
  const router = useRouter();
  const store = useConversationStore();
  const conversation = store.byId[id];
  // A run started in this tab is live: its thread and panel come from its session, not from the store or the server.
  const live = useRunSession(id);
  const thread = conversation && live ? { ...conversation, messages: live.state.messages } : conversation;
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    hydrateFromStorage();
  }, []);

  // A saved run arrives as a list row; its thread and panel are fetched when it is opened.
  useEffect(() => {
    if (conversation?.run && !conversation.run.loaded) void loadRunDetail(id);
  }, [id, conversation?.run]);

  // An id is only unknown once the run list has been fetched too: a saved run opened by its link is not in the list before that.
  useEffect(() => {
    if (store.loaded && store.runsLoaded && !conversation) router.replace("/chat");
  }, [store.loaded, store.runsLoaded, conversation, router]);

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD;
    stick.current = near;
    setAtBottom(near);
  }, []);

  // Follow growth (new messages, streamed text, trace steps) while stuck to the bottom.
  const last = thread?.messages[thread.messages.length - 1];
  const signature = thread
    ? [
        thread.messages.length,
        last?.role === "assistant" ? last.text.length : 0,
        last?.role === "assistant" ? last.trace.length : 0,
        last?.role === "assistant" ? last.phase : "",
      ].join(":")
    : "";
  useLayoutEffect(() => {
    if (stick.current) scrollToBottom(false);
  }, [signature, scrollToBottom]);

  // A message the user just sent always scrolls into view.
  const lastUserId = [...(thread?.messages ?? [])].reverse().find((m) => m.role === "user")?.id;
  useEffect(() => {
    stick.current = true;
    scrollToBottom(true);
  }, [lastUserId, scrollToBottom]);

  if (!conversation) {
    // Before hydrate (or while redirecting) render the empty frame so the layout doesn't jump.
    return <div className="min-h-0 flex-1" />;
  }

  // Scientific Report chats have their own chrome (status header, progress panel).
  if (conversation.research) return <ResearchView conversation={conversation} />;

  const run = conversation.run;

  const body = (
    <>
      <ConversationTitleBar conversation={conversation} />

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto px-4 sm:px-6">
          {run && !run.loaded ? (
            <div className="mx-auto max-w-3xl px-1 py-8 text-muted-foreground text-sm" role="status">
              {run.error ? (
                <>
                  {run.error}{" "}
                  <button type="button" onClick={() => void loadRunDetail(conversation.id, true)} className="cursor-pointer text-foreground underline underline-offset-2">
                    Try again
                  </button>
                </>
              ) : (
                "Loading run…"
              )}
            </div>
          ) : (
            <MessageThread conversation={thread ?? conversation} />
          )}
        </div>
        {!atBottom && (
          <button
            type="button"
            aria-label="Scroll to bottom"
            onClick={() => {
              stick.current = true;
              scrollToBottom(true);
            }}
            className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-border bg-background p-2 text-foreground shadow-md transition-colors hover:bg-accent"
          >
            <CentralIcon name="IconArrowDown" className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-3xl">
          {run && !live ? (
            <p className="text-center text-muted-foreground text-xs">Follow-up questions on saved runs arrive with the live pipeline.</p>
          ) : (
            <Composer
              variant="conversation"
              busy={live ? live.state.asking || live.state.phase === "loading" : isBusy(conversation)}
              onSend={(text, mode) => (live ? void live.session.ask(text) : sendMessage(conversation.id, text, mode))}
            />
          )}
        </div>
      </div>
    </>
  );

  // A live run gets its results panel beside the thread, with the pipeline's actions.
  if (live) {
    return (
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{body}</div>
        <ResultsPanel {...sessionToPanelProps(live.session, live.state, { onViewReport: () => scrollToBottom(true) })} />
      </div>
    );
  }

  // A saved run gets its results panel beside the thread, read-only.
  if (run?.saved) {
    return (
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{body}</div>
        <ResultsPanel {...savedRunToPanelProps(run.saved)} />
      </div>
    );
  }

  // Target Analysis chats get the result panel beside the thread (full height, like the source).
  const target = conversation.messages.find((m) => m.role === "assistant" && m.target);
  if (target?.role !== "assistant" || !target.target) return body;
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">{body}</div>
      <TargetPanel convId={conversation.id} result={target.target} />
    </div>
  );
}
