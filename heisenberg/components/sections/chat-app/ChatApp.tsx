import type { ReactNode } from "react";
import { ChatShellProvider } from "./ChatShellProvider";
import { MobileTopBar } from "./MobileTopBar";
import { Sidebar } from "./Sidebar";

/**
 * Shell of chat.bio.xyz/chat — class strings verbatim from the source DOM
 * (docs/chat/authed/RECON.md § Page structure). Rendered once by
 * `app/(chat-app)/layout.tsx`, so the sidebar and its collapsed/drawer state survive
 * navigation between the new-chat screen (`NewChat`), a conversation
 * (`ConversationView`) and the four sidebar pages, which are the `children`.
 *
 * `ChatShellProvider` owns the `.chat-app.dark` wrapper (scoped tokens; the
 * source is dark by default), the portal container and the ⌘K search palette;
 * the notifications popover, composer tools menu and user menu are Radix
 * overlays. The sidebar collapses to a rail (persisted) and the mobile top bar
 * opens the drawer.
 */
export function ChatApp({ children }: { children: ReactNode }) {
  return (
    <ChatShellProvider>
      <div className="flex h-screen overflow-hidden bg-background">
        <div className="hidden shrink-0 md:block md:border-border md:border-r">
          <Sidebar />
        </div>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
          <MobileTopBar />
          {children}
        </main>
      </div>
    </ChatShellProvider>
  );
}
