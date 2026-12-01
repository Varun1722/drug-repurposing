import type { Metadata } from "next";
import { CHAT_APP, ResearchCenter } from "@/components/sections/chat-app";

export const metadata: Metadata = {
  title: CHAT_APP.meta.title,
  description: CHAT_APP.meta.description,
};

/** `/research-center` — see docs/specs/chat-nav-pages.spec.md. */
export default function Page() {
  return <ResearchCenter />;
}
