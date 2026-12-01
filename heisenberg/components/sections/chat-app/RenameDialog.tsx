"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { renameConversation } from "./conversation-store";
import { MENU_MOTION } from "./menu-styles";

/**
 * Small "Rename chat" dialog opened from the research header's ⋯ menu (the
 * source's rename editor was not captured; this is a plain card in the shared
 * popover styling). Enter or Save commits through `renameConversation`.
 */
export function RenameDialog({
  open,
  onOpenChange,
  conversationId,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  title: string;
}) {
  const { portalContainer } = useChatShell();
  const [draft, setDraft] = useState(title);

  function save() {
    renameConversation(conversationId, draft);
    onOpenChange(false);
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(title);
        onOpenChange(next);
      }}
    >
      <Dialog.Portal container={portalContainer}>
        <Dialog.Overlay className="fade-in-0 data-[state=closed]:fade-out-0 fixed inset-0 z-50 animate-in bg-black/60 data-[state=closed]:animate-out" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`${MENU_MOTION} fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 animate-in rounded-xl border border-border/50 bg-card p-4 shadow-lg outline-none data-[state=closed]:animate-out`}
        >
          <Dialog.Title className="font-semibold text-sm">Rename chat</Dialog.Title>
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
            }}
            aria-label="Chat title"
            className="mt-3 h-9 w-full rounded-lg border border-border bg-background px-3 text-foreground text-sm outline-none focus:border-primary/40"
          />
          <div className="mt-4 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button type="button" className="h-9 cursor-pointer rounded-md px-3 text-muted-foreground text-sm hover:bg-accent hover:text-foreground">
                Cancel
              </button>
            </Dialog.Close>
            <button
              type="button"
              onClick={save}
              disabled={!draft.trim()}
              className="h-9 cursor-pointer rounded-md bg-primary px-4 font-medium text-primary-foreground text-sm transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
