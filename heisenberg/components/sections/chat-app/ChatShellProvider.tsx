"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import "./chat-app.css";
import { hydrateFromStorage } from "./conversation-store";
import { sourceSerif } from "./fonts";
import { SearchPalette } from "./SearchPalette";

type ChatShell = {
  /**
   * The `.chat-app` wrapper. Radix portals (menus, popovers) render *into it*
   * rather than `document.body`, otherwise they would sit outside the scoped
   * tokens and the `dark:` ancestor and lose their colours.
   */
  portalContainer: HTMLElement | null;
  openSearch: () => void;
};

const ChatShellContext = createContext<ChatShell | null>(null);

export function useChatShell(): ChatShell {
  const ctx = useContext(ChatShellContext);
  if (!ctx) throw new Error("useChatShell must be used inside <ChatShellProvider>");
  return ctx;
}

/**
 * Owns the `.chat-app.dark` wrapper, the portal container, and the ⌘K / Ctrl+K
 * search palette (docs/chat/authed/qa/interaction-sweep.json → states.search).
 */
export function ChatShellProvider({ children }: { children: ReactNode }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const openSearch = useCallback(() => setSearchOpen(true), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  // Restore finished chats (sessionStorage) once, on the client.
  useEffect(() => {
    hydrateFromStorage();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const value = useMemo<ChatShell>(
    () => ({ portalContainer: container, openSearch }),
    [container, openSearch],
  );

  return (
    <ChatShellContext.Provider value={value}>
      <div className={`chat-app dark ${sourceSerif.variable}`} data-chat-app ref={setContainer}>
        {children}
        <SearchPalette open={searchOpen} onClose={closeSearch} />
      </div>
    </ChatShellContext.Provider>
  );
}
