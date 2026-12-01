"use client";

import { useEffect, useRef, useState } from "react";
import { CHAT_APP } from "./content";
import { CentralIcon } from "./icons";

/**
 * ⌘K command palette — class strings verbatim from chat.bio.xyz (RECON.md §
 * Key behaviors #2): a `bg-black/50` overlay (no blur) and a centered panel at
 * `top-[10%]`, `max-w-2xl`, `rounded-2xl`. The source has no conversations to
 * list on an empty account, so the only row is the preselected "New chat";
 * Enter / click on it just closes the palette (the shell is already the new
 * chat), Escape and the overlay close it too.
 */
export function SearchPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  // Mounted only while open, so the query resets every time it reopens.
  return open ? <PaletteContent onClose={onClose} /> : null;
}

function PaletteContent({ onClose }: { onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const { search } = CHAT_APP;

  useEffect(() => {
    inputRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-label="Search chats"
        className="fixed inset-x-4 top-[10%] z-50 md:inset-x-auto md:left-1/2 md:w-full md:max-w-2xl md:-translate-x-1/2"
      >
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
          <div className="flex items-center gap-3 border-border border-b px-4 py-3">
            <CentralIcon
              name="IconMagnifyingGlass"
              className="h-5 w-5 flex-shrink-0 text-muted-foreground"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onClose();
              }}
              placeholder={search.placeholder}
              className="flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="button"
              aria-label="Close search"
              onClick={onClose}
              className="cursor-pointer rounded-md p-1 transition-colors hover:bg-muted"
            >
              <CentralIcon
                name="IconCrossMedium"
                className="h-5 w-5 text-muted-foreground"
              />
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            <div className="p-2">
              <button
                type="button"
                data-selected="true"
                onClick={onClose}
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-colors bg-muted"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                  <CentralIcon name="IconPlusMedium" className="h-5 w-5 text-primary" />
                </div>
                <span className="font-medium text-foreground">{search.newChat}</span>
              </button>
            </div>
            <div className="flex flex-col items-center justify-center px-4 py-8">
              <CentralIcon
                name="IconBubble2"
                className="mb-2 h-10 w-10 text-muted-foreground"
              />
              <p className="text-center text-muted-foreground text-sm">{search.empty}</p>
            </div>
          </div>

          <div className="border-border border-t bg-muted/30 px-4 py-2">
            <p className="text-center text-muted-foreground text-xs">
              {search.hints.map((hint, i) => (
                <span key={hint.key}>
                  <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                    {hint.key}
                  </kbd>{" "}
                  {hint.label}
                  {i < search.hints.length - 1 ? " · " : ""}
                </span>
              ))}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
