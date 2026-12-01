"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Composer } from "./Composer";
import { ConversationTitleBar } from "./ConversationTitleBar";
import {
  hydrateFromStorage,
  isBusy,
  sendMessage,
  useConversationStore,
} from "./conversation-store";
import { CentralIcon } from "./icons";
import { MessageThread } from "./MessageThread";
import { ResearchView } from "./ResearchView";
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
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    hydrateFromStorage();
  }, []);

  useEffect(() => {
    if (store.loaded && !conversation) router.replace("/chat");
  }, [store.loaded, conversation, router]);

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
  const last = conversation?.messages[conversation.messages.length - 1];
  const signature = conversation
    ? [
        conversation.messages.length,
        last?.role === "assistant" ? last.text.length : 0,
        last?.role === "assistant" ? last.trace.length : 0,
        last?.role === "assistant" ? last.phase : "",
      ].join(":")
    : "";
  useLayoutEffect(() => {
    if (stick.current) scrollToBottom(false);
  }, [signature, scrollToBottom]);

  // A message the user just sent always scrolls into view.
  const lastUserId = [...(conversation?.messages ?? [])].reverse().find((m) => m.role === "user")?.id;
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

  const body = (
    <>
      <ConversationTitleBar conversation={conversation} />

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto px-4 sm:px-6">
          <MessageThread conversation={conversation} />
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
          <Composer
            variant="conversation"
            busy={isBusy(conversation)}
            onSend={(text, mode) => sendMessage(conversation.id, text, mode)}
          />
        </div>
      </div>
    </>
  );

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
