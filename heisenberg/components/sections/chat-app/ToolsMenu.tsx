"use client";

import { useState } from "react";
import { DropdownMenu } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP, type ChatTool } from "./content";
import { CentralIcon } from "./icons";
import {
  MENU_LABEL,
  MENU_SEPARATOR,
  TOOLS_MENU_CONTENT,
  TOOLS_MENU_ITEM,
  TOOLS_SUB_TRIGGER,
  TOOLS_SUBMENU_CONTENT,
} from "./menu-styles";

/**
 * The composer's desktop "+" button and its dropdown (RECON.md § Key behaviors
 * #4): Add files · Mode (Fast ✓ / Deep Research / Scientific Report) ·
 * Biomedical databases ▸ · Drug discovery tools. Radix DropdownMenu, `side=top
 * align=start`, 12px above the button. While open the "+" turns into a green
 * ×, exactly as the source toggles its classes.
 *
 * Inferred (not exercised on the live account): picking a Mode moves the
 * checkmark, and a tool row selects that tool in the composer like its chip.
 * "Add files" and the database searches are inert (no uploads / backend).
 */
export function ToolsMenu({
  onSelectTool,
  mode,
  onModeChange,
  compact = false,
}: {
  onSelectTool: (id: ChatTool["id"]) => void;
  mode: string;
  onModeChange: (mode: string) => void;
  /** 36px trigger (conversation composer) instead of 40px (new-chat composer). */
  compact?: boolean;
}) {
  const { portalContainer } = useChatShell();
  const [open, setOpen] = useState(false);
  const { toolsMenu, databases, tools } = CHAT_APP;

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Open tools menu"
          className={`hidden cursor-pointer items-center justify-center rounded-full transition-[background-color,color,rotate,scale] duration-150 active:scale-[0.94] md:flex ${compact ? "h-9 w-9" : "h-10 w-10"} ${
            open
              ? "rotate-45 bg-primary/10 text-primary"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <CentralIcon name="IconPlusMedium" className="h-5 w-5" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal container={portalContainer}>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={12}
          className={TOOLS_MENU_CONTENT}
        >
          <DropdownMenu.Item className={TOOLS_MENU_ITEM}>
            <CentralIcon name={toolsMenu.addFiles.icon} />
            <span className="flex-1 truncate">{toolsMenu.addFiles.label}</span>
          </DropdownMenu.Item>

          <DropdownMenu.Separator className={MENU_SEPARATOR} />
          <DropdownMenu.Label className={MENU_LABEL}>{toolsMenu.modeLabel}</DropdownMenu.Label>
          {toolsMenu.modes.map((m) => (
            <DropdownMenu.Item
              key={m.label}
              className={TOOLS_MENU_ITEM}
              onSelect={() => onModeChange(m.label)}
            >
              <CentralIcon name={m.icon} />
              <span className="flex-1 truncate">{m.label}</span>
              {m.label === mode && (
                <CentralIcon name="IconCheckmark1" className="ml-auto text-primary" />
              )}
            </DropdownMenu.Item>
          ))}

          <DropdownMenu.Separator className={MENU_SEPARATOR} />
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger className={TOOLS_SUB_TRIGGER}>
              <CentralIcon name={toolsMenu.databases.icon} />
              <span className="flex-1 truncate">{toolsMenu.databases.label}</span>
              <CentralIcon name="IconChevronRight" className="ml-auto size-4" />
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal container={portalContainer}>
              <DropdownMenu.SubContent className={TOOLS_SUBMENU_CONTENT}>
                {databases.map((db) => (
                  <DropdownMenu.Item key={db.label} className={TOOLS_MENU_ITEM}>
                    <CentralIcon name={db.icon} />
                    <span className="flex-1 truncate">{db.label}</span>
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>

          <div>
            <DropdownMenu.Label className={MENU_LABEL}>{toolsMenu.toolsLabel}</DropdownMenu.Label>
            {toolsMenu.tools.map((item, i) => (
              <DropdownMenu.Item
                key={item.label}
                className={TOOLS_MENU_ITEM}
                onSelect={() => onSelectTool(tools[i].id)}
              >
                <CentralIcon name={item.icon} />
                <span className="flex-1 truncate">{item.label}</span>
              </DropdownMenu.Item>
            ))}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
