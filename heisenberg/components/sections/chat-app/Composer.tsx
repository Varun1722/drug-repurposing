"use client";

import { useRef, useState } from "react";
import { CHAT_APP, type ChatTool } from "./content";
import { CentralIcon } from "./icons";
import { MobileToolsSheet } from "./MobileToolsSheet";
import { ResearchPills } from "./ResearchPills";
import { ToolsMenu } from "./ToolsMenu";

type ModeLabel = keyof typeof CHAT_APP.modeDetails;
const modeDetails = (mode: string) =>
  mode in CHAT_APP.modeDetails ? CHAT_APP.modeDetails[mode as ModeLabel] : null;

/**
 * Composer + tool chips of the empty chat state — class strings verbatim from
 * the source DOM. Behaviour ported from the source's handlers (RECON.md § Key
 * behaviors #3): clicking a chip *selects* a tool (it never sends), a removable
 * pill appears in the box, the placeholder switches per tool, the chip takes
 * the blue active border, and Backspace on an empty box clears the tool. Send,
 * mic and attach are inert (no backend); the desktop "+" opens ToolsMenu, whose
 * tool rows select a tool exactly like the chips. The mobile "+" opens
 * MobileToolsSheet (a bottom sheet in the source).
 *
 * Modes (docs/specs/chat-scientific-report.spec.md): Deep Research and
 * Scientific Report each put their own removable chip in the box, switch the
 * placeholder and replace the tool chips under the box with a helper line (the
 * report adds the depth/autonomy pills). Clearing the chip returns to Fast. The
 * box shows one chip at a time: picking a tool leaves the mode, and vice versa.
 */
export function Composer({
  variant = "empty",
  busy = false,
  pending = false,
  onSend,
}: {
  /** `empty` = new-chat screen (with tool chips); `conversation` = row under a thread. */
  variant?: "empty" | "conversation";
  /** A reply is streaming: textarea, mic and send are disabled and send shows a stop glyph. */
  busy?: boolean;
  /** A report is being planned: same lock as `busy`, but the prompt stays and send shows a spinner. */
  pending?: boolean;
  /**
   * Called with the trimmed text, the selected mode and the research pills.
   * Without it Send stays inert. Returning `"keep"` leaves the prompt in the box.
   */
  onSend?: (
    text: string,
    mode: string,
    research: { depth: string; autonomy: string },
    toolId: ChatTool["id"] | null,
  ) => void | "keep";
}) {
  const [toolId, setToolId] = useState<ChatTool["id"] | null>(null);
  const [mode, setMode] = useState<string>(CHAT_APP.toolsMenu.defaultMode);
  const [value, setValue] = useState("");
  const [depth, setDepth] = useState<string>(CHAT_APP.research.depth.defaultId);
  const [autonomy, setAutonomy] = useState<string>(CHAT_APP.research.autonomy.defaultId);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const tool = CHAT_APP.tools.find((t) => t.id === toolId) ?? null;
  const details = modeDetails(mode);
  // The one chip in the box: the mode's, else the selected tool's.
  const chip = details
    ? { key: mode, icon: details.icon, label: mode }
    : tool
      ? { key: tool.id, icon: tool.icon, label: tool.label }
      : null;
  const locked = busy || pending;
  const canSend = !!onSend && !locked && value.trim().length > 0;
  // Once the prompt needs a second line the textarea takes the full first row and
  // the controls drop to a row below (the source's expanded composer). Latched in
  // onChange so the wider textarea can't flip it back and forth; cleared with the text.
  const [expanded, setExpanded] = useState(false);
  function onValueChange(el: HTMLTextAreaElement) {
    const next = el.value;
    setValue(next);
    setExpanded(next !== "" && (expanded || next.includes("\n") || el.scrollHeight > 30));
  }
  // Conversation row (live): p-2 with 36px controls = 58px box; new-chat: p-1.5 with 40px = 54px.
  const compact = variant === "conversation";
  const btn = compact ? "h-9 w-9" : "h-10 w-10";

  const fastMode = CHAT_APP.toolsMenu.defaultMode;

  function submit() {
    if (!canSend) return;
    const result = onSend?.(value.trim(), mode, { depth, autonomy }, toolId);
    if (result === "keep") return;
    setValue("");
    setExpanded(false);
    setToolId(null);
  }

  function selectTool(id: ChatTool["id"]) {
    setMode(fastMode);
    setToolId(id);
    textareaRef.current?.focus();
  }

  function changeMode(next: string) {
    setMode(next);
    if (next !== fastMode) setToolId(null);
  }

  function clearChip() {
    setMode(fastMode);
    setToolId(null);
  }

  return (
    <>
      <div className="relative rounded-3xl border border-border/60 bg-card transition-all duration-200 focus-within:border-border focus-within:shadow-sm">
        <div />
        <div className={`flex flex-wrap items-end gap-1 ${compact ? "p-2" : "p-1.5"}`}>
          <div className="flex shrink-0 items-center gap-1">
            <ToolsMenu
              onSelectTool={selectTool}
              mode={mode}
              onModeChange={changeMode}
              compact={compact}
            />
            <MobileToolsSheet
              mode={mode}
              onModeChange={changeMode}
              toolId={toolId}
              onToolChange={(id) => {
                if (id) setMode(fastMode);
                setToolId(id);
              }}
              compact={compact}
            />
          </div>

          {chip && (
            <span
              key={chip.key}
              className="grid shrink-0 animate-chip-in grid-cols-[1fr] self-center"
            >
              <span className="flex h-7 min-w-0 items-center gap-1 overflow-hidden rounded-xl border border-border/60 bg-muted/40 pr-0.5 pl-2 text-foreground text-xs">
                <CentralIcon
                  name={chip.icon}
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                />
                <span className="max-w-32 truncate">{chip.label}</span>
                <button
                  type="button"
                  aria-label={`Clear ${chip.label}`}
                  onClick={() => {
                    clearChip();
                    textareaRef.current?.focus();
                  }}
                  className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <CentralIcon name="IconCrossMedium" className="h-3 w-3" />
                </button>
              </span>
            </span>
          )}

          <div
            className={
              expanded ? "order-first w-full flex-none basis-full px-3 pt-2.5 pb-1" : "min-w-0 flex-1 px-1 py-2"
            }
          >
            <textarea
              ref={textareaRef}
              rows={1}
              enterKeyHint="send"
              value={value}
              disabled={locked}
              onChange={(e) => onValueChange(e.currentTarget)}
              placeholder={
                variant === "conversation"
                  ? CHAT_APP.conversationPlaceholder
                  : details
                    ? details.placeholder
                    : tool
                      ? tool.placeholder
                      : CHAT_APP.placeholder
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                  return;
                }
                if (e.key === "Backspace" && e.currentTarget.value === "" && chip) {
                  e.preventDefault();
                  clearChip();
                }
              }}
              className="field-sizing-content block max-h-48 min-h-6 w-full resize-none bg-transparent text-[15px] text-foreground leading-6 outline-none placeholder:truncate placeholder:text-muted-foreground/50"
            />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label="Dictate message"
              disabled={locked}
              className={`flex items-center justify-center rounded-full transition-[background-color,color,scale] duration-150 ${btn} cursor-pointer text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <CentralIcon name="IconMicrophone" className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Send message"
              disabled={!canSend}
              onClick={submit}
              className={`flex items-center justify-center rounded-full transition-all duration-200 ${btn} ${
                canSend
                  ? "cursor-pointer bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.94]"
                  : "cursor-not-allowed bg-muted text-muted-foreground"
              }`}
            >
              <CentralIcon
                name={
                  pending
                    ? "IconLoader"
                    : busy
                      ? "IconStop"
                      : variant === "conversation"
                        ? "IconArrowUp"
                        : "IconPaperPlane"
                }
                className={`h-4 w-4 ${pending ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>
      </div>

      {variant === "empty" && (
        <div
          data-slot="composer-footer"
          className="flex flex-col items-center min-h-32 sm:min-h-24"
        >
          {details ? (
            <>
              <div className="flex flex-col items-center">
                <p className="mt-4 max-w-md animate-fade-in text-balance px-2 text-center text-muted-foreground text-xs leading-relaxed">
                  {details.helper}
                </p>
              </div>
              {details.pills && (
                <ResearchPills
                  depth={depth}
                  onDepthChange={setDepth}
                  autonomy={autonomy}
                  onAutonomyChange={setAutonomy}
                />
              )}
            </>
          ) : (
            <div className="flex flex-col items-center">
              <div className="mt-4 flex animate-fade-in flex-wrap items-center justify-center gap-2 px-2">
                {CHAT_APP.tools.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTool(t.id)}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium text-xs transition-colors ${
                      t.id === toolId
                        ? `${t.id === "target-analysis" ? "border-bios-amber" : "border-bios-blue/70"} bg-card text-foreground`
                        : "border-border/50 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground"
                    }`}
                  >
                    <CentralIcon name={t.icon} className="h-3.5 w-3.5 shrink-0" />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
