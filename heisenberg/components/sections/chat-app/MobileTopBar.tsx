"use client";

import { useState } from "react";
import { BiosWordmark } from "@/components/icons";
import { CentralIcon } from "./icons";
import { MobileDrawer } from "./MobileDrawer";

/**
 * Mobile top bar (`md:hidden`, 56px): hamburger + wordmark, class strings
 * verbatim from chat.bio.xyz. The hamburger opens the sidebar Sheet.
 */
export function MobileTopBar() {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex h-14 items-center border-border border-b bg-sidebar px-4 md:hidden">
      <button
        type="button"
        aria-label="Open menu"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 mr-3 h-9 w-9"
      >
        <CentralIcon name="IconBarsThree" className="h-5 w-5" />
      </button>
      <BiosWordmark className="h-4 text-foreground" />
      <MobileDrawer open={open} onOpenChange={setOpen} />
    </div>
  );
}
