"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import { DropdownMenu } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP } from "./content";
import { CentralIcon } from "./icons";
import {
  USER_MENU_BTN_BASE,
  USER_MENU_CONTENT,
  USER_MENU_ITEM,
} from "./menu-styles";

/** shadcn Button base used by the sidebar's user button (verbatim). */
const BTN_BASE =
  "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

/**
 * Bottom-left user block + its menu (RECON.md § Page structure). `compact` is
 * the collapsed rail's avatar-only trigger (same menu, anchored to the avatar).
 * The menu: a balance card
 * (icon tile, amount, indeterminate full-width progress bar, Add Funds /
 * Upgrade), then Usage · Activity · Settings, a divider, Invite & Earn ·
 * Community · Sign out. Radix DropdownMenu, `side=top align=start`, 8px above
 * the button. Everything is inert (placeholder account, no backend) — items
 * just close the menu, except Sign out. The name comes from the signed-in Clerk user;
 * the plan and the amount are still placeholders.
 */
export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { portalContainer } = useChatShell();
  const { user, userMenu } = CHAT_APP;
  const { user: account } = useUser();
  const { signOut } = useClerk();
  // Until Clerk has loaded the user there is nothing to show but the initial's placeholder.
  const name = account?.fullName || account?.primaryEmailAddress?.emailAddress || "";
  const initial = (name[0] ?? "·").toUpperCase();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        {compact ? (
          <button
            type="button"
            aria-label={name || "Account"}
            className={`inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-8 w-8 rounded-full sm:h-9 sm:w-9`}
          >
            <span className="relative flex size-8 shrink-0 overflow-hidden rounded-full h-7 w-7 sm:h-8 sm:w-8">
              <span className="flex size-full items-center justify-center rounded-full bg-primary font-medium text-[10px] text-primary-foreground sm:text-xs">
                {initial}
              </span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            className={`inline-flex items-center whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} hover:text-accent-foreground dark:hover:bg-accent/50 h-auto w-full justify-start gap-2 px-2 py-1.5 hover:bg-muted/50`}
          >
            <span className="relative flex size-8 shrink-0 overflow-hidden rounded-full h-8 w-8">
              <span className="flex size-full items-center justify-center rounded-full bg-primary font-medium text-primary-foreground text-sm">
                {initial}
              </span>
            </span>
            <div className="min-w-0 flex-1 text-left">
              <p className="truncate font-medium text-sm">{name}</p>
              <p className="text-muted-foreground text-xs">{user.plan}</p>
            </div>
          </button>
        )}
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal container={portalContainer}>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          className={USER_MENU_CONTENT}
        >
          <div className="border-border/50 border-b px-4 pt-5 pb-4">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20 text-primary">
                  <CentralIcon name="IconZap" className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-bold text-2xl">{user.balance}</span>
                    <span className="font-medium text-muted-foreground text-sm">
                      {user.balanceLabel}
                    </span>
                  </div>
                </div>
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                data-state="indeterminate"
                className="relative w-full overflow-hidden rounded-full h-2 bg-muted/50"
              >
                <div
                  data-state="indeterminate"
                  className="h-full w-full flex-1 bg-primary transition-all"
                />
              </div>
            </div>
          </div>

          <div className="flex gap-2 border-border/50 border-b p-3">
            <button
              type="button"
              className={`${USER_MENU_BTN_BASE} border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50`}
            >
              <CentralIcon name={userMenu.addFunds.icon} className="mr-1.5 h-4 w-4" />
              {userMenu.addFunds.label}
            </button>
            <button
              type="button"
              className={`${USER_MENU_BTN_BASE} bg-primary text-primary-foreground hover:bg-primary/90`}
            >
              <CentralIcon name={userMenu.upgrade.icon} className="mr-1.5 h-4 w-4" />
              {userMenu.upgrade.label}
            </button>
          </div>

          <DropdownMenu.Group className="p-2">
            {userMenu.primary.map((item) => (
              <DropdownMenu.Item key={item.label} className={USER_MENU_ITEM}>
                <CentralIcon
                  name={item.icon}
                  className="mr-3 h-4 w-4 text-muted-foreground"
                />
                <span>{item.label}</span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Group>

          <DropdownMenu.Separator className="-mx-1 h-px my-0 bg-border/50" />

          <div className="p-2">
            {userMenu.secondary.map((item) => (
              <DropdownMenu.Item
                key={item.label}
                className={USER_MENU_ITEM}
                onSelect={() => {
                  if (item.label === "Sign out") void signOut({ redirectUrl: "/login" });
                }}
              >
                <CentralIcon
                  name={item.icon}
                  className={
                    item.label === "Sign out"
                      ? "mr-3 h-4 w-4"
                      : "mr-3 h-4 w-4 text-muted-foreground"
                  }
                />
                <span>{item.label}</span>
              </DropdownMenu.Item>
            ))}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
