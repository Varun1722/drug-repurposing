"use client";

import { useRef, useState } from "react";
import { Dialog, DropdownMenu } from "radix-ui";
import { useChatShell } from "./ChatShellProvider";
import { CentralIcon } from "./icons";
import { Markdown, documentTitle } from "./Markdown";
import { MENU_MOTION, TOOLS_MENU_ITEM } from "./menu-styles";

/**
 * The answer of a reasoning-mode reply, as the source shows it: not inline text
 * but a document artifact — a card ("Ready" + "Open document") under the trace,
 * and a right-hand sheet with the rendered report, a Download menu and a close
 * button (docs/chat/authed/RESEARCH-FLOW-RECON.md § Deep Research success run).
 * Class strings are verbatim. The source renders the whole document inside one
 * `<h1>` (its markdown arrives without newlines); here it is rendered properly.
 * While the reply is still streaming the card reads "Writing..." and can't be
 * opened — the source's in-progress card was not captured, so that is inferred.
 */

const TITLE_MAX = 80;

const cardTitle = (title: string) =>
  title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX).trimEnd()}...` : title;

const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "report";

function downloadMarkdown(title: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug(title)}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

/** "Download as PDF": the rendered document in a print window (the user picks Save as PDF). */
function printPdf(title: string, article: HTMLElement | null) {
  if (!article) return;
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(
    `<!doctype html><title>${title.replace(/[<&]/g, "")}</title><style>body{font:16px/1.6 Georgia,serif;max-width:760px;margin:40px auto;padding:0 24px;color:#111}h1{font-size:24px}h2{font-size:20px}h3{font-size:17px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}hr{border:0;border-top:1px solid #ccc}</style>${article.innerHTML}`,
  );
  w.document.close();
  w.focus();
  w.print();
}

export function AssistantDocument({ text, ready }: { text: string; ready: boolean }) {
  const [open, setOpen] = useState(false);
  const title = documentTitle(text) || "Untitled report";
  const shown = cardTitle(title);

  return (
    <>
      <button
        type="button"
        disabled={!ready}
        onClick={() => setOpen(true)}
        className="group w-full rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted/30 disabled:cursor-default disabled:hover:bg-card"
      >
        <span className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <CentralIcon name="IconFileText" className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-foreground text-sm">{shown}</span>
            <span className="mt-1 inline-flex items-center gap-1.5 text-muted-foreground text-xs">
              {ready ? (
                <CentralIcon name="IconCircleCheck" className="h-3 w-3 text-primary" />
              ) : (
                <CentralIcon name="IconLoader" className="h-3 w-3 animate-spin" />
              )}
              {ready ? "Ready" : "Writing..."}
            </span>
          </span>
          {ready && (
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary text-xs">
              Open document
              <CentralIcon
                name="IconArrowUpRight"
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </span>
          )}
        </span>
      </button>
      {ready && <DocumentDrawer open={open} onOpenChange={setOpen} title={title} text={text} />}
    </>
  );
}

function DocumentDrawer({
  open,
  onOpenChange,
  title,
  text,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: string;
}) {
  const { portalContainer } = useChatShell();
  const bodyRef = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={portalContainer}>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          data-slot="sheet-content"
          className="fixed z-50 flex flex-col bg-background shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-y-0 right-0 h-full border-l sm:max-w-sm gap-0 p-0 [&>button]:hidden w-[min(720px,85vw)] max-w-none"
        >
          <Dialog.Title className="sr-only font-semibold text-foreground">{cardTitle(title)}</Dialog.Title>
          <section className="flex h-full min-h-0 flex-col bg-background">
            <header className="flex shrink-0 items-center gap-2 border-border border-b px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left">
                <CentralIcon name="IconFileText" className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate font-medium text-foreground text-sm">
                  {cardTitle(title)}
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2 py-1 text-muted-foreground text-xs">
                <CentralIcon name="IconCircleCheck" className="h-3 w-3 text-primary" />
                Ready
              </span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Download report"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-2 text-muted-foreground text-sm transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <CentralIcon name="IconArrowWallDown" className="h-4 w-4" />
                    <span>Download</span>
                    <CentralIcon name="IconChevronBottom" className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal container={portalContainer}>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={4}
                    className={`${MENU_MOTION} z-[60] max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) scroll-py-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border/50 bg-popover p-1 text-popover-foreground shadow-md data-[state=closed]:animate-out data-[state=open]:animate-in w-56`}
                  >
                    <DropdownMenu.Item
                      className={TOOLS_MENU_ITEM}
                      onSelect={() => printPdf(title, bodyRef.current)}
                    >
                      <CentralIcon name="IconFileDownload" className="h-4 w-4" />
                      Download as PDF
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      className={TOOLS_MENU_ITEM}
                      onSelect={() => downloadMarkdown(title, text)}
                    >
                      <CentralIcon name="IconFileText" className="h-4 w-4" />
                      Download as Markdown
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close document"
                  className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <CentralIcon name="IconCrossMedium" className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-8">
              <div ref={bodyRef}>
                <Markdown text={text} />
              </div>
            </div>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
