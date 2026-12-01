"use client";

import { Popover } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP } from "./content";
import { CentralIcon } from "./icons";

/**
 * Bell button + notifications popover (top-right of the main column). Radix
 * Popover, `side=bottom align=end`, 8px from the button; the empty account has
 * nothing to list. Classes verbatim from chat.bio.xyz.
 */
export function NotificationsPopover() {
  const { portalContainer } = useChatShell();
  const { notifications } = CHAT_APP;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={notifications.title}
          className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 relative h-8 w-8 sm:h-9 sm:w-9"
        >
          <CentralIcon
            name="IconBell"
            className="h-4 w-4 text-muted-foreground sm:h-5 sm:w-5"
          />
        </button>
      </Popover.Trigger>
      <Popover.Portal container={portalContainer}>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={8}
          className="z-50 rounded-xl border-border bg-card outline-none fade-in-0 zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 animate-in data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 w-80 border-0 p-0 shadow-[0_0_50px_rgba(0,0,0,0.3)] ring-1 ring-white/10 dark:shadow-[0_0_50px_rgba(0,0,0,0.5)]"
        >
          <div className="flex items-center justify-between border-white/5 border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-sm">{notifications.title}</h3>
            </div>
            <div className="flex items-center gap-1" />
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            <div className="py-8 text-center">
              <CentralIcon
                name="IconBell"
                className="mx-auto mb-2 h-8 w-8 text-muted-foreground/30"
              />
              <p className="text-muted-foreground text-sm">{notifications.empty}</p>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
