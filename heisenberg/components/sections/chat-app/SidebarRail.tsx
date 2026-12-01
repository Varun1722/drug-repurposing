"use client";

import { usePathname, useRouter } from "next/navigation";
import { Popover, Tooltip } from "radix-ui";
import { BiosMark } from "@/components/icons";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP } from "./content";
import { useConversationStore, type Conversation } from "./conversation-store";
import { CentralIcon } from "./icons";
import { cancelPlanning } from "./research-store";
import { UserMenu } from "./UserMenu";

/** shadcn Button base shared by the rail's icon buttons (verbatim). */
const BTN_BASE =
  "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

/**
 * Icon sizes in the source rail: every glyph is `h-4 w-4` except Studies
 * (IconLab), which is `h-5 w-5 flex-shrink-0` — a quirk of the live markup,
 * kept for fidelity.
 */
const ICON_CLASS: Record<string, string> = {
  studies: "h-5 w-5 flex-shrink-0",
};

/**
 * Collapsed sidebar content (76px rail) — class strings verbatim from
 * chat.bio.xyz (docs/chat/authed/qa/interaction-sweep.json → states.collapsed
 * sidebar rail). Rendered inside the same `<aside>` as the expanded sidebar so
 * the 360px ⇄ 76px width transition animates. The brand mark doubles as the
 * expand button (swapping to the "show sidebar" icon on hover); Recents shrinks
 * to a clock button that opens a "Recent research" popover to its right.
 * Every nav button navigates like its expanded-sidebar twin, and the current
 * page's button is highlighted; they are labelled for accessibility only (the
 * source shows no tooltip).
 *
 * Under the clock sits one icon button per recent chat (newest first): a green
 * brain for Deep Research / Scientific Report chats, a plain bubble for Fast
 * ones — the chat's mode, since the expanded Recents rows carry no icon. Each
 * has a right-hand tooltip with the chat title, opens `/chat/[id]` on click,
 * and the open chat gets `bg-sidebar-accent` (all live-verified on the source;
 * Scientific Report using the brain is inferred, only Fast and Deep Research
 * chats exist on that account).
 */
const chatMode = (c: Conversation) => {
  const reply = c.messages.find((m) => m.role === "assistant");
  return reply && reply.role === "assistant" ? reply.mode : "Fast";
};
export function SidebarRail({ onExpand }: { onExpand: () => void }) {
  const { nav, recents } = CHAT_APP;
  const { openSearch, portalContainer } = useChatShell();
  const router = useRouter();
  const pathname = usePathname();
  const { order, byId } = useConversationStore();

  // The rail lists New Chat, Search, then the other four destinations.
  const [newChat, ...rest] = nav;
  const items = [
    {
      key: newChat.id,
      label: newChat.label,
      icon: newChat.icon,
      href: newChat.href,
      onClick: () => {
        cancelPlanning();
        router.push(newChat.href);
      },
    },
    {
      key: "search",
      label: "Search",
      icon: "IconMagnifyingGlass" as const,
      href: null,
      onClick: openSearch,
    },
    ...rest.map((n) => ({
      key: n.id,
      label: n.label,
      icon: n.icon,
      href: n.href as string | null,
      onClick: () => router.push(n.href),
    })),
  ];

  return (
    <>
      <div className="flex shrink-0 items-center transition-all duration-300 h-auto justify-center py-3">
        <button
          type="button"
          aria-label="Expand sidebar"
          onClick={onExpand}
          className="group flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-accent"
        >
          <span
            aria-hidden="true"
            className="inline-block size-6 animate-logo-spin-in text-foreground transition-opacity group-hover:hidden"
          >
            <BiosMark aria-hidden="true" role="presentation" className="h-full! w-full!" />
          </span>
          <CentralIcon
            name="IconSidebarHiddenLeftWide"
            className="hidden h-4 w-4 text-muted-foreground transition-opacity group-hover:block"
          />
        </button>
      </div>

      <div className="overflow-hidden transition-all duration-300 px-4 pb-4">
        <div className="flex animate-nav-stagger flex-col items-center gap-1">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-label={item.label}
              onClick={item.onClick}
              className={`inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 dark:hover:bg-accent/50 h-10 w-10 rounded-full hover:bg-accent hover:text-foreground ${
                item.key !== "new-chat" && item.href && pathname === item.href
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              <CentralIcon
                name={item.icon}
                className={ICON_CLASS[item.key] ?? "h-4 w-4"}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden transition-all duration-300 px-4 py-2">
        <div className="flex flex-col items-center gap-1">
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label={recents.popoverTitle}
                className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 mb-2 h-10 w-10`}
              >
                <CentralIcon name="IconClock" className="h-5 w-5 text-muted-foreground" />
              </button>
            </Popover.Trigger>
            <Popover.Portal container={portalContainer}>
              <Popover.Content
                side="right"
                align="start"
                sideOffset={8}
                className="z-50 rounded-xl border border-border bg-card p-4 shadow-xl outline-none fade-in-0 zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 animate-in data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 w-72"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 border-border border-b pb-2">
                    <CentralIcon name="IconClock" className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium text-foreground text-sm">
                      {recents.popoverTitle}
                    </span>
                  </div>
                  <div className="max-h-[280px] space-y-1 overflow-y-auto">
                    <p className="py-4 text-center text-muted-foreground text-sm">
                      {recents.emptyTitle}
                    </p>
                  </div>
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          <Tooltip.Provider delayDuration={0}>
            {order.map((id) => {
              const chat = byId[id];
              const fast = chatMode(chat) === "Fast";
              const active = pathname === `/chat/${id}`;
              return (
                <Tooltip.Root key={id}>
                  <Tooltip.Trigger asChild>
                    <button
                      type="button"
                      aria-label={chat.title}
                      onClick={() => router.push(`/chat/${id}`)}
                      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 ${BTN_BASE} size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-10 w-10${active ? " bg-sidebar-accent" : ""}`}
                    >
                      <CentralIcon
                        name={fast ? "IconBubble2" : "IconBrain"}
                        className={fast ? "h-5 w-5" : "h-5 w-5 text-primary"}
                      />
                    </button>
                  </Tooltip.Trigger>
                  <Tooltip.Portal container={portalContainer}>
                    <Tooltip.Content
                      side="right"
                      sideOffset={6}
                      className="z-50 overflow-hidden rounded-lg border border-border bg-card px-3 py-1.5 text-foreground text-xs shadow-lg fade-in-0 zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 animate-in data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 max-w-[200px]"
                    >
                      <p className="font-medium">{chat.title}</p>
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
              );
            })}
          </Tooltip.Provider>
        </div>
      </div>

      <div className="transition-all duration-300 p-4">
        <div className="flex flex-col items-center">
          <UserMenu compact />
        </div>
      </div>
    </>
  );
}
