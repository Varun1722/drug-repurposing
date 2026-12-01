/**
 * Class strings shared by the dropdown menus — verbatim from chat.bio.xyz's
 * shadcn `DropdownMenu*` markup (the `data-[variant=destructive]` branches are
 * dropped: no item in the empty-state UI uses the destructive variant, "Sign
 * out" is the default variant).
 */

/** Open/close motion for Radix content (tw-animate-css classes). */
export const MENU_MOTION =
  "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2";

/** Composer "+" menu (`bg-popover`, bordered, `shadow-md`). */
export const TOOLS_MENU_CONTENT = `${MENU_MOTION} z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] scroll-py-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border/50 bg-popover p-1 text-popover-foreground shadow-md data-[state=closed]:animate-out data-[state=open]:animate-in w-72 origin-bottom animate-menu`;

/** "Biomedical databases" submenu. */
export const TOOLS_SUBMENU_CONTENT = `${MENU_MOTION} z-50 min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-md border border-border/50 bg-popover p-1 text-popover-foreground shadow-lg data-[state=closed]:animate-out data-[state=open]:animate-in w-64`;

/** A tools-menu / submenu row. */
export const TOOLS_MENU_ITEM =
  "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[inset]:pl-8 data-[disabled]:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0";

/** The submenu trigger row (adds the open state). */
export const TOOLS_SUB_TRIGGER =
  "flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent data-[inset]:pl-8 data-[state=open]:text-accent-foreground [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0";

export const MENU_LABEL =
  "px-2 py-1.5 data-[inset]:pl-8 font-normal text-muted-foreground text-xs";

export const MENU_SEPARATOR = "-mx-1 my-1 h-px bg-border";

/** Scientific Report depth / autonomy menus (width = `w-64` | `w-72`). */
export const RESEARCH_MENU_CONTENT = `${MENU_MOTION} z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) scroll-py-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border/50 bg-popover p-1 text-popover-foreground shadow-md data-[state=closed]:animate-out data-[state=open]:animate-in`;

/** A depth / autonomy row: icon + label (+ meta) over a description. `bg-muted` is added when selected. */
export const RESEARCH_MENU_ITEM =
  "relative select-none rounded-sm text-sm outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[inset]:pl-8 data-[disabled]:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 flex cursor-pointer flex-col items-start gap-1 p-3";

/** User menu (borderless `bg-card` card with a soft glow + ring). */
export const USER_MENU_CONTENT = `${MENU_MOTION} z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) scroll-py-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border-border/50 text-popover-foreground data-[state=closed]:animate-out data-[state=open]:animate-in w-72 border-0 bg-card p-0 shadow-[0_0_50px_rgba(0,0,0,0.3)] ring-1 ring-white/10 dark:shadow-[0_0_50px_rgba(0,0,0,0.5)]`;

export const USER_MENU_ITEM =
  "relative flex select-none items-center gap-2 text-sm outline-hidden focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[inset]:pl-8 data-[disabled]:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 cursor-pointer rounded-lg px-3 py-2.5";

/** Buttons inside the user-menu balance card (shadcn Button, size sm). */
export const USER_MENU_BTN_BASE =
  "inline-flex items-center justify-center whitespace-nowrap transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive rounded-md gap-1.5 px-3 h-9 flex-1 font-medium text-sm";
