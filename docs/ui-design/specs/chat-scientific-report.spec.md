# Scientific Report mode (composer footer + depth pills) — Spec

> Source: live `chat.bio.xyz/chat`, Browser pane, 2026-10-01 (Phase 1 recon below). Scope: the **empty-state composer** only — mode chip, helper copy, "research depth" + "autonomy" pills and their two menus. The post-send flow (questions, plan, run, failed state) is specced separately in `chat-research-flow.spec.md`.
> Small slice → one spec instead of five dimension fragments.

## Behaviour (settled from clicking every mode)

The composer holds exactly one *mode* (chip) — the "+" menu's **Mode** group is what drives it:

| Mode picked | Chip in box | Placeholder | Footer under the box |
|---|---|---|---|
| Fast (default) | none | `Ask anything about biology or research...` | the 4 tool chips (already built) |
| Deep Research | `Deep Research` | `Describe your research goals in detail...` | `<p>` only: "Searches the literature and creates a cited research document. Ask follow-up questions to refine it." |
| Scientific Report | `Scientific Report` | `Describe your research goals in detail...` | the same `<p>` slot with report copy **plus** the two pills |

- The chip is the existing removable pill (`animate-chip-in … rounded-xl … h-7`, × `Clear <label>`); clearing it (× or Backspace on an empty box) returns to **Fast**. Menu check ✓ follows the mode.
- Pills: `Standard | Pro` (research depth) and `Steering | Smart | Autonomous` (autonomy). Defaults **Standard** and **Smart**. Picking a row swaps the pill's label + icon; the selected row gets `bg-muted`. The menu closes on pick. Picking changes nothing else (helper copy stays).
- Depth/autonomy are never cleared by mode switches in the source (not tested) — clone keeps them in composer state.

## Layout (px, live)

Footer is the same `data-slot=composer-footer` wrapper (`flex flex-col items-center min-h-32 sm:min-h-24`).

| 1440 (rail collapsed) | rect `[x,y,w,h]` |
|---|---|
| composer box | `[374.5, 406.5, 768, 54]` |
| mode chip | `[425.5, 419.5, 144.6, 28]` |
| footer | `[374.5, 460.5, 768, 97]` |
| helper `<p>` | `[534.5, 476.5, 448, 39]` (`max-w-md`, `mt-4`, 2 lines) |
| Standard pill | `[649.6, 527.5, 113.5, 30]` |
| Smart pill | `[771.2, 527.5, 96.2, 30]` (8px gap) |

| 390 | rect |
|---|---|
| composer box | `[16, 385, 358, 54]` |
| footer | `[16, 439, 358, 128]` |
| helper `<p>` | `[16, 455, 358, 58.5]` (3 lines) |
| pills | `[86.1,525.5,113.5,30]`, `[207.7,525.5,96.2,30]` |

Pill widths with other labels: `Pro` 81.1, `Steering` 109.7, `Autonomous` 133.

## Markup (verbatim classes)

```html
<div data-slot="composer-footer" class="flex flex-col items-center min-h-32 sm:min-h-24">
  <div class="flex flex-col items-center">
    <p class="mt-4 max-w-md animate-fade-in text-balance px-2 text-center text-muted-foreground text-xs leading-relaxed">…</p>
  </div>
  <!-- report mode only -->
  <div class="mt-3 flex animate-fade-in flex-wrap items-center justify-center gap-2">
    <button type="button" class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border/50 bg-muted/50 px-2.5 py-1.5 font-medium text-muted-foreground text-xs transition-all duration-200 hover:bg-muted/80 hover:text-foreground"
            data-slot="dropdown-menu-trigger">
      <svg class="h-3.5 w-3.5 text-primary"/>  <span>Standard</span>  <svg class="ml-0.5 h-3 w-3 opacity-60"/>  <!-- IconChevronBottom -->
    </button>
    … second pill
  </div>
</div>
```

Computed: pill 12px/16px, padding 6px 10px, radius 10px, bg `bg-muted/50`, border `border-border/50`, text `rgb(161,161,170)`; `<p>` 12px/19.5px `rgb(161,161,170)`.

## Menus (Radix DropdownMenu)

Both: `side=bottom align=end sideOffset=4` (menu top = trigger bottom + 4; right edge = trigger right edge; flips to `top` on collision, seen at 390). Content class = the shared dropdown shell: `z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) scroll-py-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border/50 bg-popover p-1 text-popover-foreground shadow-md …animate-in/out` with width **`w-64`** (depth menu, 256) / **`w-72`** (autonomy menu, 288).

Row (`DropdownMenuItem`): `flex cursor-pointer flex-col items-start gap-1 p-3` (+ `bg-muted` when selected; `rounded-sm text-sm focus:bg-accent`), children:
```html
<div class="flex w-full items-center gap-2"> <svg class="h-4 w-4 text-…"/> <span class="font-medium">Label</span>
  [<span class="text-muted-foreground text-xs">~20 min</span> <span class="ml-auto text-muted-foreground text-xs">Usage based</span>] </div>
<p class="pl-6 text-muted-foreground text-xs">Description</p>
```

| Menu | Row | icon (colour) | meta | description (verbatim) |
|---|---|---|---|---|
| depth `w-64` | Standard | IconSparklesTwo (`text-primary`) | — | Standard literature research workflow |
| | Pro | IconZap (`text-amber-400`) | — | Enhanced literature research with web search and analysis tools |
| autonomy `w-72` | Steering | IconCompassRound (`text-blue-500`) | ~20 min · Usage based | Be in control. 1 iteration, then asks for feedback |
| | Smart | IconBrain (`text-primary`) | ~60 min · Usage based | Collaborative analysis with checkpoints |
| | Autonomous | IconZap (`text-amber-400`) | ~8 hours · Usage based | Fully autonomous multi-step analysis |

Row rects: depth `[x+5, y+5, 246, 80/80]` (menu 256×170); autonomy rows 80/64/64 tall, 278 wide (menu 288×296.6).

Autonomy footer (no separator element — a bordered block): `<div class="mt-1 border-border/50 border-t px-3 py-2.5"><div class="flex items-start gap-2"><svg IconCircleInfo class="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"/><p class="text-[11px] text-muted-foreground leading-relaxed">Funds are reserved upfront when research starts. Unused funds are automatically refunded based on actual iterations used.</p></div></div>` → rect `[x+5, +212, 278, 74.6]`.

## Colours
`--primary` `rgb(142,220,135)` (green), `text-blue-500` `oklch(0.623 0.214 259.815)`, `text-amber-400` `oklch(0.828 0.189 84.429)`; selected row `bg-muted` `rgb(20,20,20)`; popover/borders = the existing chat-app tokens.

## Icons
Three new (captured, `qa/icons-scientific.json` → `central-icons.ts`, 53 total): `IconCompassRound`, `IconBrain` (verbatim, includes the source's duplicated arcs), `IconCircleInfo`. Reused: `IconSparklesTwo`, `IconZap`, `IconChevronBottom`, `IconFileText`.

## Out of scope / inferred
Post-send run UI is in `chat-research-flow.spec.md` (depth/autonomy are passed through to it, the mocked outcome ignores them); one chip at a time (picking a drug-discovery tool resets the mode to Fast, and vice versa — inferred, the source allows only what we saw); mobile "Tools" sheet already exposes the Mode switches — its mode state is shared with the composer.
