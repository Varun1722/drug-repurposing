"use client";

import { useState } from "react";
import { BiosMark } from "@/components/icons";
import { CHAT_APP } from "./content";
import { THINKING_VERBS } from "./mock-content";
import {
  regenerate,
  retryAssistant,
  setFeedback,
  type AssistantMessage as AssistantMessageData,
  type Conversation,
  type Message,
  type UserMessage as UserMessageData,
} from "./conversation-store";
import { CentralIcon } from "./icons";
import { AssistantDocument } from "./AssistantDocument";
import { Markdown } from "./Markdown";
import { mdBackendFor } from "./md/backend";
import { MdToolCard } from "./md/MdToolCard";
import { BinderCampaignCard } from "./target/BinderCampaignCard";
import { TraceDeck } from "./TraceDeck";

/**
 * Messages of the conversation view — class strings verbatim from the source
 * (docs/chat/authed/CONVERSATION-RECON.md). Every message sits in the same
 * wrapper; messages created in this session enter with `animate-message-in`.
 */

const WRAPPER =
  "transition-all duration-300 ease-out [contain-intrinsic-size:auto_120px] [content-visibility:auto]";

function UserMessage({ message }: { message: UserMessageData }) {
  return (
    <div className={`${WRAPPER} ${message.fresh ? "animate-message-in" : ""}`}>
      <div className="flex w-full flex-col items-end">
        <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-3 sm:max-w-[75%]">
          <div className="max-h-60 overflow-hidden whitespace-pre-wrap break-words text-base text-foreground leading-relaxed">
            {message.text}
          </div>
        </div>
      </div>
    </div>
  );
}

function ThinkingBlob({ label }: { label: string }) {
  return (
    <div data-testid="thinking-blob" className="flex items-center gap-2.5 py-4 pl-1">
      <span aria-hidden="true" className="inline-block size-5 shrink-0 animate-thinking-logo text-foreground">
        <BiosMark className="h-full w-full" />
      </span>
      <span className="text-shimmer text-sm">{label}</span>
    </div>
  );
}

/**
 * Replaces the whole reply body when a run fails (the source drops the trace
 * and any partial text). Class strings verbatim from the capture; the button is
 * shadcn Button size `sm`, variant `default`.
 */
function ErrorBlock({ onRetry }: { onRetry: () => void }) {
  const { title, hint, retry } = CHAT_APP.answerError;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3">
      <CentralIcon name="IconExclamationCircle" className="h-4 w-4 flex-shrink-0 text-destructive" />
      <div aria-live="polite" className="flex-1 text-muted-foreground text-sm">
        <p>{title}</p>
        <p className="mt-1">{hint}</p>
      </div>
      <button
        type="button"
        data-slot="button"
        data-variant="default"
        data-size="sm"
        onClick={onRetry}
        className="inline-flex items-center justify-center whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive h-8 rounded-md gap-1.5 px-3 bg-primary text-primary-foreground hover:bg-primary/90"
      >
        <CentralIcon name="IconArrowRotateClockwise" className="h-3.5 w-3.5" />
        {retry}
      </button>
    </div>
  );
}

const ACTION_BTN =
  "cursor-pointer rounded-md p-1 transition-colors hover:bg-muted/60 hover:text-muted-foreground";

function ActionBar({
  convId,
  message,
  isLast,
}: {
  convId: string;
  message: AssistantMessageData;
  isLast: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — nothing to do */
    }
  }

  return (
    <footer className="mt-2">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          aria-label="Copy response"
          onClick={copy}
          className={`${ACTION_BTN} text-muted-foreground/50`}
        >
          <CentralIcon name={copied ? "IconCheckmark1" : "IconSquareBehindSquare1"} className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Thumbs up"
          onClick={() => setFeedback(convId, message.id, "up")}
          className={`${ACTION_BTN} ${message.feedback === "up" ? "text-foreground" : "text-muted-foreground/50"}`}
        >
          <CentralIcon name="IconThumbsUp" className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Thumbs down"
          onClick={() => setFeedback(convId, message.id, "down")}
          className={`${ACTION_BTN} ${message.feedback === "down" ? "text-foreground" : "text-muted-foreground/50"}`}
        >
          <CentralIcon name="IconThumbsDown" className="h-3.5 w-3.5" />
        </button>
        {isLast && (
          <button
            type="button"
            aria-label="Regenerate response"
            onClick={() => regenerate(convId)}
            className={`${ACTION_BTN} text-muted-foreground/50 disabled:cursor-not-allowed`}
          >
            <CentralIcon name="IconArrowRotateClockwise" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </footer>
  );
}

function AssistantMessage({
  convId,
  message,
  isLast,
}: {
  convId: string;
  message: AssistantMessageData;
  isLast: boolean;
}) {
  return (
    <div className={`${WRAPPER} ${message.fresh ? "animate-message-in" : ""}`}>
      <div className="mt-6 w-full">
        {message.status === "error" ? (
          <ErrorBlock onRetry={() => retryAssistant(convId, message.id)} />
        ) : (
          <>
            {message.phase === "starting-agent" && (
              <p className="text-muted-foreground text-sm">Starting agent...</p>
            )}
            {message.phase === "thinking" && message.reconnecting && (
              <p aria-live="polite" className="mb-3 text-muted-foreground text-sm">
                {CHAT_APP.answerError.reconnecting}
              </p>
            )}
            {message.phase === "thinking" && (
              <ThinkingBlob label={THINKING_VERBS[message.verbIndex % THINKING_VERBS.length]} />
            )}
            {message.trace.length > 0 && <TraceDeck message={message} />}
            {message.text &&
              (message.kind === "reasoning" ? (
                <AssistantDocument text={message.text} ready={message.status === "done"} />
              ) : (
                <div>
                  <Markdown text={message.text} streaming={message.status !== "done"} />
                </div>
              ))}
            {message.target && <BinderCampaignCard convId={convId} result={message.target} />}
            {message.status === "done" && (
              <ActionBar convId={convId} message={message} isLast={isLast} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function MessageThread({ conversation }: { conversation: Conversation }) {
  const messages: readonly Message[] = conversation.messages;
  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;
  return (
    <div className="mx-auto max-w-3xl py-6">
      <div className="flex flex-col gap-2">
        {messages.map((m) =>
          m.role === "user" ? (
            <UserMessage key={m.id} message={m} />
          ) : (
            <AssistantMessage
              key={m.id}
              convId={conversation.id}
              message={m}
              // A saved run cannot be regenerated: the button would run the mock over a real answer.
              isLast={m.id === lastAssistantId && !conversation.run}
            />
          ),
        )}
        {conversation.md && <MdToolCard query={conversation.md.query} backend={mdBackendFor(conversation.md.query)} />}
      </div>
      <div className="h-4" />
    </div>
  );
}
