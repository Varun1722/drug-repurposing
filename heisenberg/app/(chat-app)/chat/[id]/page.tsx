import type { Metadata } from "next";
import { CHAT_APP, ConversationView } from "@/components/sections/chat-app";

export const metadata: Metadata = {
  title: CHAT_APP.meta.title,
  description: CHAT_APP.meta.description,
};

/**
 * `/chat/[id]` — a conversation (docs/chat/authed/CONVERSATION-RECON.md). The
 * thread lives in a client-side mock store; an id the store doesn't know
 * redirects to `/chat`.
 */
export default async function ConversationPage(props: PageProps<"/chat/[id]">) {
  const { id } = await props.params;
  return <ConversationView id={id} />;
}
