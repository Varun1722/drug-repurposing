/** Class strings shared by the results panel's controls (same look as the design's own buttons). */
const BTN =
  "inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

export const BTN_PRIMARY = `${BTN} bg-primary text-primary-foreground hover:bg-primary/90`;
export const BTN_OUTLINE = `${BTN} border border-border bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground`;
export const ICON_BTN =
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md font-medium text-sm transition-all outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:pointer-events-none";
export const TH = "h-8 px-2 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap";
export const CODE = "rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]";
export const CHECKBOX = "size-3.5 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40";
