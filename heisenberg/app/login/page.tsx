import type { Metadata } from "next";
import { CHAT_AUTH, ChatAuth } from "@/components/sections/chat-auth";

export const metadata: Metadata = {
  title: CHAT_AUTH.meta.title,
  description: CHAT_AUTH.meta.description,
};

/**
 * `/login` — the logged-out auth page of chat.bio.xyz (docs/chat/RECON.md).
 * Visual clone only: nothing here authenticates. Root `/` is the homepage, so
 * the source's root route lives at `/login`; `/chat` is the logged-in shell
 * (docs/chat/authed/RECON.md), matching the source's own `/chat`.
 */
export default function ChatPage() {
  return <ChatAuth />;
}
