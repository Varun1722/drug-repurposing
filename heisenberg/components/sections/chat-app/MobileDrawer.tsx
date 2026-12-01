"use client";

import { Dialog } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { Sidebar } from "./Sidebar";

/**
 * The sidebar as a left Sheet on mobile (shadcn Sheet = Radix Dialog), class
 * strings verbatim from chat.bio.xyz: a `bg-black/50` overlay and a 280px
 * `w-[280px]` panel sliding in from the left (500ms in, 300ms out). Inside is
 * the normal 360px sidebar — the source lets it overflow the 280px panel, so
 * the drawer is visually 360px wide; kept as is. Closes on ×, overlay, Esc,
 * and when a nav item or Search is chosen. Portaled into the `.chat-app`
 * wrapper for the scoped tokens.
 */
export function MobileDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { portalContainer } = useChatShell();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={portalContainer}>
        <Dialog.Overlay className="data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=open]:animate-in" />
        <Dialog.Content
          data-slot="sheet-content"
          className="fixed z-50 flex flex-col gap-4 bg-background shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-y-0 left-0 h-full sm:max-w-sm w-[280px] border-0 p-0"
        >
          {/* Required by Radix for screen readers; visually hidden like the source's. */}
          <Dialog.Title className="sr-only">Navigation</Dialog.Title>
          <Dialog.Description className="sr-only">
            Sidebar navigation and account menu
          </Dialog.Description>
          <Sidebar variant="drawer" onClose={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
