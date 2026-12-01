"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DropdownMenu, Popover, Tooltip } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { deleteConversation, toggleFavorite, type Conversation } from "./conversation-store";
import { CentralIcon, type CentralIconName } from "./icons";
import { MENU_MOTION, MENU_SEPARATOR, TOOLS_MENU_ITEM } from "./menu-styles";
import { formatRunStamp, RESEARCH_FLOW } from "./research-content";
import { RenameDialog } from "./RenameDialog";

/**
 * 49px header of a Scientific Report chat — class strings verbatim from
 * docs/chat/authed/RESEARCH-FLOW-RECON.md § 8 and "Menus". The status area keeps
 * the source quirk: a failed run still reads "Complete" with a full green bar.
 */

const ICON_BTN =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] size-9";
const GHOST = `${ICON_BTN} hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-8 w-8`;
const OVERLAY_CONTENT = `${MENU_MOTION} z-50 animate-in data-[state=closed]:animate-out`;
const SHARE_ROW = "flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors";

type HeaderProps = {
  conversation: Conversation;
  /** Right panel visibility; the toggle only works once the run has failed. */
  panelOpen: boolean;
  onTogglePanel: () => void;
};

export function ResearchHeader({ conversation, panelOpen, onTogglePanel }: HeaderProps) {
  const run = conversation.research;
  const { header, run: copy } = RESEARCH_FLOW;
  const [renaming, setRenaming] = useState(false);
  if (!run) return null;

  const running = run.status === "running";
  const pct = running ? Math.max(30, ((run.stage + 1) / copy.stages.length) * 100) : 100;
  const tone = running ? "text-amber-400" : "text-primary";

  return (
    <div className="flex items-center justify-between border-border border-b bg-card px-4 py-2">
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5">
            {running ? (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" aria-hidden="true" />
            ) : (
              <CentralIcon name="IconCircleCheck" className="h-3.5 w-3.5 text-primary" />
            )}
            <span className={`font-medium text-xs sm:text-sm ${tone}`}>
              {running ? copy.statusRunning : copy.statusDone}
            </span>
          </div>
          <div className="min-w-[50px] max-w-[100px] flex-1 sm:max-w-[140px]">
            <div className="relative h-1 overflow-hidden rounded-full bg-muted">
              <div
                className={`absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out ${running ? "bg-amber-400" : "bg-primary"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
        <span className="hidden text-muted-foreground text-xs md:inline">
          {formatRunStamp(conversation.createdAt)}
        </span>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          title={panelOpen ? header.togglePanelHide : header.togglePanelShow}
          aria-label={panelOpen ? header.togglePanelHide : header.togglePanelShow}
          aria-pressed={panelOpen}
          aria-disabled={running}
          onClick={running ? undefined : onTogglePanel}
          className={`${ICON_BTN} hover:bg-secondary/80 h-7 w-7 sm:h-8 sm:w-8 ${panelOpen || running ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
        >
          <CentralIcon name="IconSidebarHiddenRightWide" className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
        <div className="hidden sm:flex">
          <ReportButton />
        </div>
        <div className="hidden sm:flex">
          <SharePopover />
        </div>
        <ActionsMenu conversation={conversation} onRename={() => setRenaming(true)} />
      </div>

      <RenameDialog
        open={renaming}
        onOpenChange={setRenaming}
        conversationId={conversation.id}
        title={conversation.title}
      />
    </div>
  );
}

/** Disabled "report" button; the tooltip hangs off the wrapper span (a disabled button fires no pointer events). */
function ReportButton() {
  const { portalContainer } = useChatShell();
  return (
    <Tooltip.Provider delayDuration={200}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span className="inline-flex" tabIndex={0}>
            <button type="button" disabled aria-label="Generate report" className={`${ICON_BTN} hover:bg-accent relative h-8 w-8`}>
              <CentralIcon name="IconFileText" className="h-4 w-4 text-muted-foreground" />
            </button>
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal container={portalContainer}>
          <Tooltip.Content
            side="bottom"
            sideOffset={6}
            className={`${OVERLAY_CONTENT} max-w-xs rounded-md border border-border/50 bg-popover px-3 py-1.5 text-popover-foreground text-xs shadow-md`}
          >
            {RESEARCH_FLOW.header.reportDisabledTip}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

function SharePopover() {
  const { portalContainer } = useChatShell();
  const copy = RESEARCH_FLOW.header.sharePopover;
  const [isPublic, setIsPublic] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      /* clipboard blocked — still show the confirmation like the source */
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }

  const rows: { id: boolean; icon: CentralIconName; label: string; sub: string }[] = [
    { id: false, icon: "IconLock", label: copy.privateLabel, sub: copy.privateSub },
    { id: true, icon: "IconGlobe", label: copy.publicLabel, sub: copy.publicSub },
  ];

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={RESEARCH_FLOW.header.share} title={RESEARCH_FLOW.header.share} className={GHOST}>
          <CentralIcon name="IconShareOs" />
        </button>
      </Popover.Trigger>
      <Popover.Portal container={portalContainer}>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={8}
          className={`${OVERLAY_CONTENT} fade-in-0 zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 w-72 rounded-xl border-0 bg-card p-0 shadow-lg outline-none`}
        >
          <div className="px-4 pt-4 pb-3">
            <h3 className="font-semibold text-sm">{copy.title}</h3>
            <p className="mt-1 text-muted-foreground text-xs">{copy.sub}</p>
          </div>
          <div className="space-y-0.5 px-2 pb-2">
            {rows.map((r) => {
              const selected = isPublic === r.id;
              return (
                <button
                  key={r.label}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setIsPublic(r.id)}
                  className={`${SHARE_ROW} ${selected ? "bg-primary/10" : "hover:bg-muted/50"}`}
                >
                  <CentralIcon name={r.icon} className={`h-4 w-4 shrink-0 ${selected ? "text-primary" : "text-muted-foreground"}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block font-medium text-sm ${selected ? "text-primary" : "text-foreground"}`}>{r.label}</span>
                    <span className="block text-muted-foreground text-xs">{r.sub}</span>
                  </span>
                  {selected && <CentralIcon name="IconCheckmark1" className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
          <div className="border-border border-t p-3">
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-secondary px-3 font-medium text-secondary-foreground text-sm transition-all hover:bg-secondary/80"
            >
              <CentralIcon name={copied ? "IconCheckmark1" : "IconChainLink2"} className="h-4 w-4" />
              {copied ? copy.copied : copy.copyLink}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ActionsMenu({ conversation, onRename }: { conversation: Conversation; onRename: () => void }) {
  const { portalContainer } = useChatShell();
  const router = useRouter();
  const labels = RESEARCH_FLOW.header.menu;

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(conversation.research?.objective ?? "");
    } catch {
      /* clipboard blocked */
    }
  }

  function remove() {
    deleteConversation(conversation.id);
    router.replace("/chat");
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" data-slot="dropdown-menu-trigger" aria-label="More actions" className={GHOST}>
          <CentralIcon name="IconDotGrid1x3Horizontal" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={portalContainer}>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className={`${MENU_MOTION} z-50 w-48 min-w-[8rem] overflow-hidden rounded-md border border-border/50 bg-popover p-1 text-popover-foreground shadow-md animate-in data-[state=closed]:animate-out`}
        >
          <DropdownMenu.Item className={TOOLS_MENU_ITEM} onSelect={onRename}>
            <CentralIcon name="IconPencil" className="mr-2 h-4 w-4" />
            {labels.rename}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={TOOLS_MENU_ITEM} onSelect={() => toggleFavorite(conversation.id)}>
            <CentralIcon name="IconStar" className="mr-2 h-4 w-4" />
            {conversation.favorite ? labels.unfavorite : labels.favorite}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={TOOLS_MENU_ITEM} onSelect={copyReport}>
            <CentralIcon name="IconSquareBehindSquare1" className="mr-2 h-4 w-4" />
            {labels.copy}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={TOOLS_MENU_ITEM}>
            <CentralIcon name="IconBranch" className="mr-2 h-4 w-4" />
            {labels.branch}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className={MENU_SEPARATOR} />
          <DropdownMenu.Item
            data-variant="destructive"
            className={`${TOOLS_MENU_ITEM} text-destructive focus:bg-destructive/10 focus:text-destructive`}
            onSelect={remove}
          >
            <CentralIcon name="IconTrashCan" className="mr-2 h-4 w-4 text-destructive" />
            {labels.delete}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
