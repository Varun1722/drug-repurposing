"use client";

import { useState } from "react";
import { Dialog, Switch } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CHAT_APP, type ChatTool } from "./content";
import { CentralIcon, type CentralIconName } from "./icons";

/**
 * The composer "+" on mobile (`md:hidden`): a full-height bottom Sheet instead
 * of the desktop dropdown, class strings verbatim from chat.bio.xyz.
 *
 * View 1 — Mode (Fast ✓ / Deep Research / Scientific Report), Add files, a
 * "Tools" row (drills into view 2) and Web search. View 2 — a filter field, the
 * collapsible "Biomedical databases" group (9 switches) and the four drug
 * discovery tools as switches. The × closes the whole sheet from either view.
 *
 * Inferred (not exercised past opening/toggling on the live account): picking
 * a Mode closes nothing and just moves the check; a tool switch selects that
 * tool in the composer (the composer here holds one tool, the source's mobile
 * sheet allows several switches); database switches and Web search are local
 * UI state only. Add files is inert.
 */
const ROW =
  "flex h-9 w-full items-center gap-2.5 rounded-xl px-2 text-left text-[13px] transition-colors cursor-pointer text-foreground hover:bg-muted/70";
const ICON = "h-4 w-4 shrink-0 text-muted-foreground";

function ToolSwitchRow({
  label,
  icon,
  checked,
  onCheckedChange,
}: {
  label: string;
  icon: CentralIconName;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <div className="flex h-9 items-center gap-2 rounded-lg px-1">
      <button
        type="button"
        data-tool-row="true"
        onClick={() => onCheckedChange(!checked)}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 text-left text-[13px] cursor-pointer text-foreground hover:text-foreground"
      >
        <CentralIcon name={icon} className={ICON} />
        <span className="truncate">{label}</span>
      </button>
      <Switch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={label}
        data-slot="switch"
        className="peer inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border shadow-xs outline-none transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80 border-border/70 bg-muted"
      >
        <Switch.Thumb
          data-slot="switch-thumb"
          className="pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0 dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground"
        />
      </Switch.Root>
    </div>
  );
}

export function MobileToolsSheet({
  mode,
  onModeChange,
  toolId,
  onToolChange,
  compact = false,
}: {
  mode: string;
  onModeChange: (mode: string) => void;
  toolId: ChatTool["id"] | null;
  onToolChange: (id: ChatTool["id"] | null) => void;
  /** 36px trigger (conversation composer) instead of 40px (new-chat composer). */
  compact?: boolean;
}) {
  const { portalContainer } = useChatShell();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"main" | "tools">("main");
  const [filter, setFilter] = useState("");
  const [dbOpen, setDbOpen] = useState(false);
  const [dbOn, setDbOn] = useState<ReadonlySet<string>>(new Set());
  const { toolsMenu, databases, tools, mobileTools } = CHAT_APP;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    // The sheet always reopens on its first view with a clean filter.
    setView("main");
    setFilter("");
  }

  const q = filter.trim().toLowerCase();
  const matches = (label: string) => !q || label.toLowerCase().includes(q);
  const dbRows = databases.filter((d) => matches(d.label));
  const toolRows = tools.filter((t) => matches(t.label));

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label="Open tools menu"
          className={`flex cursor-pointer items-center justify-center rounded-full transition-[background-color,color,rotate,scale] duration-150 active:scale-[0.94] md:hidden ${compact ? "h-9 w-9" : "h-10 w-10"} text-muted-foreground hover:bg-muted hover:text-foreground`}
        >
          <CentralIcon name="IconPlusMedium" className="h-5 w-5" />
        </button>
      </Dialog.Trigger>

      <Dialog.Portal container={portalContainer}>
        <Dialog.Overlay className="data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=open]:animate-in" />
        <Dialog.Content
          data-slot="sheet-content"
          aria-describedby={undefined}
          className="fixed z-50 flex flex-col shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-[100dvh] gap-0 overflow-y-auto border-0 bg-background p-0"
        >
          <div className="flex h-full min-h-[620px] flex-col">
            <div className="flex h-[74px] shrink-0 items-center justify-between px-6">
              <Dialog.Title
                data-slot="sheet-title"
                className="font-normal text-foreground text-lg"
              >
                {mobileTools.title}
              </Dialog.Title>
              <button
                type="button"
                aria-label={mobileTools.closeLabel}
                onClick={() => handleOpenChange(false)}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <CentralIcon name="IconCrossMedium" className="h-5 w-5" />
              </button>
            </div>

            {view === "main" ? (
              <div className="flex flex-1 items-end px-3 pb-3">
                <div className="max-h-(--radix-popover-content-available-height) w-full overflow-y-auto border border-border/50 bg-background/95 p-2 shadow-xl rounded-[28px]">
                  <div className="space-y-0.5">
                    {toolsMenu.modes.map((m) => (
                      <button
                        key={m.label}
                        type="button"
                        aria-label={m.label}
                        aria-pressed={m.label === mode}
                        onClick={() => onModeChange(m.label)}
                        className={ROW}
                      >
                        <CentralIcon name={m.icon} className={ICON} />
                        <span className="min-w-0 flex-1 truncate">{m.label}</span>
                        {m.label === mode && (
                          <CentralIcon
                            name="IconCheckmark1"
                            className="h-4 w-4 shrink-0 text-primary"
                          />
                        )}
                      </button>
                    ))}
                    <div className="my-1 h-px bg-border/50" />
                    <button type="button" aria-label={toolsMenu.addFiles.label} className={ROW}>
                      <CentralIcon name={toolsMenu.addFiles.icon} className={ICON} />
                      <span className="min-w-0 flex-1 truncate">{toolsMenu.addFiles.label}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={mobileTools.toolsRow.label}
                      onClick={() => setView("tools")}
                      className={`${ROW} bg-muted/70`}
                    >
                      <CentralIcon name={mobileTools.toolsRow.icon} className={ICON} />
                      <span className="min-w-0 flex-1 truncate">{mobileTools.toolsRow.label}</span>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        <CentralIcon name="IconChevronRight" className="h-4 w-4" />
                      </span>
                    </button>
                    <button type="button" aria-label={mobileTools.webSearch.label} className={ROW}>
                      <CentralIcon name={mobileTools.webSearch.icon} className={ICON} />
                      <span className="min-w-0 flex-1 truncate">{mobileTools.webSearch.label}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 px-3 pb-4">
                <div className="max-h-(--radix-popover-content-available-height) w-full overflow-y-auto border border-border/50 bg-background/95 p-3 min-h-full rounded-[28px] shadow-none">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-muted/40 px-2">
                      <CentralIcon
                        name="IconMagnifyingGlass"
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      />
                      <input
                        type="text"
                        aria-label={mobileTools.filterLabel}
                        placeholder={mobileTools.filterPlaceholder}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        className="h-8 w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground/60"
                      />
                    </div>

                    {(dbRows.length > 0 || !q) && (
                      <section>
                        <button
                          type="button"
                          aria-controls="chat-tool-group-biomedical-databases"
                          aria-expanded={dbOpen || !!q}
                          onClick={() => setDbOpen((v) => !v)}
                          className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-1 text-left text-[13px] text-foreground"
                        >
                          <CentralIcon name={toolsMenu.databases.icon} className={ICON} />
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {toolsMenu.databases.label}
                          </span>
                          <CentralIcon
                            name="IconChevronBottom"
                            className={`${ICON} transition-transform ${dbOpen || q ? "" : "-rotate-90"}`}
                          />
                        </button>
                        {(dbOpen || !!q) && (
                          <div id="chat-tool-group-biomedical-databases" className="mt-0.5 pl-2">
                            <div className="space-y-0.5">
                              {dbRows.map((db) => (
                                <ToolSwitchRow
                                  key={db.label}
                                  label={db.label}
                                  icon={db.icon}
                                  checked={dbOn.has(db.label)}
                                  onCheckedChange={(next) =>
                                    setDbOn((prev) => {
                                      const s = new Set(prev);
                                      if (next) s.add(db.label);
                                      else s.delete(db.label);
                                      return s;
                                    })
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </section>
                    )}

                    {toolRows.length > 0 && (
                      <section>
                        <h3 className="mb-1.5 px-1 font-normal text-muted-foreground text-xs">
                          {toolsMenu.toolsLabel}
                        </h3>
                        <div className="space-y-0.5">
                          {toolRows.map((t) => (
                            <ToolSwitchRow
                              key={t.id}
                              label={t.label}
                              icon={t.icon}
                              checked={toolId === t.id}
                              onCheckedChange={(next) => onToolChange(next ? t.id : null)}
                            />
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
