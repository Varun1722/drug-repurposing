import type { Metadata } from "next";
import { CHAT_APP, NewChat } from "@/components/sections/chat-app";

export const metadata: Metadata = {
  title: CHAT_APP.meta.title,
  description: CHAT_APP.meta.description,
};

/**
 * `/chat` — the logged-in chat shell of chat.bio.xyz (docs/chat/authed/RECON.md),
 * new-chat state. Visual clone only: nothing here authenticates or talks to a
 * backend. Same path as the source; the clone's auth page lives at `/login`.
 */
export default function ChatPage() {
  return <NewChat />;
}
