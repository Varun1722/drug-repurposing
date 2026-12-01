/**
 * Class strings shared by the four sidebar pages (Shared Research, Studies,
 * Binder runs, Specimens) — verbatim from chat.bio.xyz's shadcn (new-york)
 * Button / Input markup. The clone's own `components/ui/button` is a newer
 * variant with different radii and heights, so these pages use plain elements.
 */

const BTN_BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

/** shadcn Button, variant default, size default (h-9 px-4). */
export const PAGE_BUTTON = `${BTN_BASE} h-9 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90`;

/** shadcn Button, variant ghost, size icon — the page-header refresh button (h-8 w-8). */
export const PAGE_ICON_BUTTON = `${BTN_BASE} size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-8 w-8`;

/** Row actions trigger (h-11 w-11 ghost icon). */
export const PAGE_ROW_ACTION = `${BTN_BASE} size-9 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-11 w-11`;

/** shadcn Input, sized for the Research Center search (h-8 w-48 pl-9). */
export const PAGE_INPUT =
  "min-w-0 rounded-md border border-input bg-transparent px-3 py-1 shadow-xs outline-none transition-[color,box-shadow] selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 h-8 w-48 pl-9 text-sm";
