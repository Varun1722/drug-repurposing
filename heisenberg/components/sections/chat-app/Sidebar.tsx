"use client";

import { usePathname, useRouter } from "next/navigation";
import { BiosWordmark } from "@/components/icons";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP } from "./content";
import { useConversationStore } from "./conversation-store";
import { CentralIcon } from "./icons";
import { cancelPlanning } from "./research-store";
import { SidebarRail } from "./SidebarRail";
import { useSidebarCollapsed } from "./sidebar-store";
import { UserMenu } from "./UserMenu";

/**
 * Sidebar of chat.bio.xyz/chat — class strings verbatim from the source DOM
 * (docs/chat/authed/RECON.md § Page structure).
 *
 * - `desktop`: 360px, collapsible to a 76px rail (persisted in localStorage).
 *   Both states live in the same `<aside>` so the width transition animates.
 * - `drawer`: the same expanded sidebar inside the mobile Sheet; the collapse
 *   button becomes a close ×, and Search / nav clicks dismiss the drawer
 *   (`onClose`). Never renders as the rail.
 *
 * The search button opens the ⌘K palette and the footer opens the user menu;
 * each nav button navigates to its page (docs/specs/chat-nav-pages.spec.md) and
 * the current page's button is highlighted (`bg-accent text-foreground`) — New
 * Chat never is, as in the source. The wordmark is the shared HOUSE `BiosWordmark` (the
 * source masks `/bios-wordmark.svg`).
 */

/** shadcn Button base shared by every sidebar control in the source. */
const BTN_BASE =
  "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

export function Sidebar({
  variant = "desktop",
  onClose,
}: {
  variant?: "desktop" | "drawer";
  onClose?: () => void;
}) {
  const { nav, projects, recents } = CHAT_APP;
  const { openSearch } = useChatShell();
  const router = useRouter();
  const pathname = usePathname();
  const { order, byId } = useConversationStore();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const rail = variant === "desktop" && collapsed;

  function search() {
    // The palette is modal-adjacent to the Sheet's focus trap, so the drawer
    // gives way to it (the source leaves the drawer open behind the palette).
    onClose?.();
    openSearch();
  }

  return (
    <aside
      className={`flex h-full flex-col bg-background text-sidebar-foreground transition-all duration-300 ease-in-out animate-sidebar-slide-in ${
        rail ? "w-[76px]" : "w-[360px]"
      }`}
    >
      {rail ? (
        <SidebarRail onExpand={() => setCollapsed(false)} />
      ) : (
        <>
          <div className="flex shrink-0 items-center transition-all duration-300 h-[52px] justify-between px-3">
            <button
              type="button"
              className="cursor-pointer transition-opacity hover:opacity-80"
            >
              <BiosWordmark className="h-4 animate-fade-in text-foreground" />
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Search"
                onClick={search}
                className={`inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 dark:hover:bg-accent/50 h-7 w-7 rounded-full text-muted-foreground hover:bg-accent hover:text-foreground`}
              >
                <CentralIcon name="IconMagnifyingGlass" className="h-4 w-4" />
              </button>
              {variant === "drawer" ? (
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={onClose}
                  className={`inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 dark:hover:bg-accent/50 h-7 w-7 rounded-full text-muted-foreground hover:bg-accent hover:text-foreground`}
                >
                  <CentralIcon name="IconCrossMedium" className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="Collapse sidebar"
                  onClick={() => setCollapsed(true)}
                  className={`inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 dark:hover:bg-accent/50 h-7 w-7 rounded-full text-muted-foreground hover:bg-accent hover:text-foreground`}
                >
                  <CentralIcon name="IconSidebarSimpleLeftWide" className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="overflow-hidden transition-all duration-300 px-3 pb-6">
            <div className="flex animate-nav-stagger flex-col gap-1">
              {nav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    // New Chat on `/chat` doesn't remount the page, so drop an unaccepted plan here.
                    if (item.id === "new-chat") cancelPlanning();
                    router.push(item.href);
                    onClose?.();
                  }}
                  className={`inline-flex items-center whitespace-nowrap transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} dark:hover:bg-accent/50 h-auto w-full justify-start gap-2 rounded-lg px-2 py-1.5 font-normal text-sm shadow-none hover:bg-accent hover:text-foreground ${
                    item.id !== "new-chat" && pathname === item.href
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  <CentralIcon name={item.icon} className="h-4 w-4 flex-shrink-0" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden transition-all duration-300 px-3 py-2">
            <div className="mb-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-normal text-muted-foreground text-sm">
                  {projects.label}
                </span>
                <button
                  type="button"
                  aria-label="New project"
                  className="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <CentralIcon name="IconPlusMedium" className="h-4 w-4" />
                </button>
              </div>
              <p className="px-2 py-1 text-muted-foreground text-xs">
                {projects.empty}
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-normal text-muted-foreground text-sm">
                  {recents.label}
                </span>
              </div>
              {order.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                  <CentralIcon
                    name="IconBubble2"
                    className="mb-2 h-8 w-8 text-muted-foreground"
                  />
                  <p className="text-muted-foreground text-sm">{recents.emptyTitle}</p>
                  <p className="mt-1 text-muted-foreground text-xs">
                    {recents.emptyHint}
                  </p>
                </div>
              ) : (
                <div className="mb-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="whitespace-nowrap font-medium text-muted-foreground text-xs">
                      {recents.today}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {order.map((id) => {
                      const chat = byId[id];
                      const active = pathname === `/chat/${id}`;
                      return (
                        <div
                          key={id}
                          className={`group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors ${
                            active
                              ? "bg-accent text-foreground"
                              : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              router.push(`/chat/${id}`);
                              onClose?.();
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-1">
                              <span className="truncate text-foreground">{chat.title}</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label="Chat actions"
                            className="flex-shrink-0 cursor-pointer rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted/50 hover:text-foreground group-hover:opacity-100"
                          >
                            <CentralIcon name="IconDotGrid1x3Horizontal" className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="transition-all duration-300 px-3 py-5">
            <UserMenu />
          </div>
        </>
      )}
    </aside>
  );
}
