import type { ReactNode } from "react";
import { ChatApp } from "@/components/sections/chat-app";

/**
 * Shared shell for every page of the logged-in app — `/chat`, `/chat/[id]` and
 * the four sidebar destinations (`/shared-chats`, `/research-center`,
 * `/binder-runs`, `/papers`). The `(chat-app)` route group keeps the URLs
 * identical to the source while letting one layout hold the sidebar, mobile bar
 * and search palette, so navigating between pages is a client navigation that
 * does not remount — or re-animate — the sidebar.
 */
export default function ChatAppLayout({ children }: { children: ReactNode }) {
  return <ChatApp>{children}</ChatApp>;
}
