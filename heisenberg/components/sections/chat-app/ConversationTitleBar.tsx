"use client";

import { useRef, useState } from "react";
import {
  renameConversation,
  toggleFavorite,
  type Conversation,
} from "./conversation-store";
import { CentralIcon } from "./icons";

/**
 * 56px title bar of a conversation — class strings verbatim from the source
 * (docs/chat/authed/CONVERSATION-RECON.md § Conversation page chrome). The
 * source's Rename chat button opens an editor; its markup was not captured, so
 * the editor here is a plain inline input in the same box. Share is inert and,
 * like the source, hidden below `sm`.
 */

const GHOST_ICON_BTN =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-8 w-8";

export function ConversationTitleBar({ conversation }: { conversation: Conversation }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function startEdit() {
    setDraft(conversation.title);
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.select());
  }

  function commit() {
    renameConversation(conversation.id, draft);
    setEditing(false);
  }

  async function copyLast() {
    const last = [...conversation.messages].reverse().find((m) => m.role === "assistant");
    if (!last || last.role !== "assistant" || !last.text) return;
    try {
      await navigator.clipboard.writeText(last.text);
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className="flex items-center justify-between bg-card px-4 py-3">
      {editing ? (
        <input
          ref={inputRef}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
          aria-label="Chat title"
          className="-ml-2 h-7 min-w-0 max-w-[240px] rounded-lg bg-accent px-2 font-medium text-foreground text-sm outline-none sm:max-w-[440px]"
        />
      ) : (
        <button
          type="button"
          title="Rename chat"
          onClick={startEdit}
          className="group -ml-2 flex min-w-0 max-w-[240px] items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-accent sm:max-w-[440px]"
        >
          <span className="truncate font-medium text-foreground text-sm">
            {conversation.title}
          </span>
          <CentralIcon
            name="IconPencil"
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
          />
        </button>
      )}

      <div className="flex items-center gap-1">
        <button
          type="button"
          title={conversation.favorite ? "Remove from favorites" : "Add to favorites"}
          aria-pressed={conversation.favorite}
          onClick={() => toggleFavorite(conversation.id)}
          className={GHOST_ICON_BTN}
        >
          <CentralIcon
            name="IconStar"
            className={conversation.favorite ? "fill-current" : undefined}
          />
        </button>
        <button type="button" title="Copy last response" onClick={copyLast} className={GHOST_ICON_BTN}>
          <CentralIcon name="IconSquareBehindSquare1" />
        </button>
        <div className="hidden sm:flex">
          <button type="button" title="Share" className={GHOST_ICON_BTN}>
            <CentralIcon name="IconShareOs" />
          </button>
        </div>
      </div>
    </div>
  );
}
