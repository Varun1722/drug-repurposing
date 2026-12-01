# Phase 4 builder agent — common brief

You build ONE section ("unit") of a pixel-accurate clone of https://ai.bio.xyz/ **from its spec**. Project root:
`/Users/varungoyal/Desktop/Experiments/ui-design`; the app is `clone/` (Next.js 16 App Router, React 19, TypeScript strict, Tailwind v4, shadcn/`radix-ui`).
Your unit's authoritative spec is `docs/specs/<unit>.spec.md` (merged from 5 dimension agents; its **"Cross-Agent Corrections & Resolved Discrepancies"** block overrides the fragments). Reference data + screenshots: `docs/qa/sections/<unit>/` (read `docs/qa/sections/README.md` once for the file formats). Extracted data assets (Lottie JSON, cell maps, JSON-LD) are in `docs/qa/assets/<unit>/`.

## Hard rules
1. **Match the spec's computed values exactly.** The source is Tailwind v4 with the same `tablet:`/`phone:`/`lg:` variants the clone defines, so port the spec's verbatim class strings; add arbitrary values (`text-[13px]`, `bg-[#0a0a0a]`) rather than rounding to a nearby utility. No approximations, no "close enough".
2. **Verbatim copy.** All text exactly as in the spec's Content section. This is a one-off clone, so copy lives in the component (or a co-located `content.ts`), same as the existing sections.
3. **Real assets only.** Use files in `clone/public/` (`/hero-matrix-field.png`, `/images/…webp`, etc.) and the SVG markup captured in `docs/qa/sections/<unit>/svgs/` — copy the path data, don't redraw. No placeholder images, no external URLs (hrefs to `https://ai.bio.xyz/...` are fine for routes the clone doesn't implement; in-page `#anchors` stay).
4. **Fonts:** `font-sans` (Geist), `font-mono` (Red Hat Mono), `font-heading` (Space Grotesk stand-in for TWK Everett). Do not add font files. Existing color/radius tokens are in `clone/src/app/globals.css` (`text-bios-fg`, `bg-bios-ink`, …) — use them where the spec says the hex matches exactly.
5. **Implement ALL states in the spec** (hover/focus/active/selected/expanded, mobile variants, autoplay timers, canvas/Lottie animation, reveal effects, `prefers-reduced-motion` where the spec calls for it). Match measured timings (ms, easing) exactly.
6. **Client boundary:** only what needs it (`"use client"` at the smallest sensible component; static markup stays a server component). Follow the spec's "Suggested file/component breakdown".
7. Accessibility parity: the same roles/aria attributes/heading levels/alt text the source has.

## Shared foundation that ALREADY exists (added by the orchestrator — read `clone/src/app/globals.css`; do not re-add)
The spec fragments were written before this landed, so when a fragment says "the clone lacks X" or "add `@utility …` / add `--dl-*` vars", **it is now done — just use the source's class strings verbatim**:
- **`phone:` is `min-width: 390px`** (fixed; the earlier `max-width: 799px` definition was wrong). `tablet:` = ≥800px, `lg:` = ≥1024px. All min-width step-ups. **768px is BELOW `tablet:`** (so 768 uses the `phone:`/base profile, not the desktop one).
- **Type utilities:** `text-display`, `text-display-md/lg/xl`, `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-body-sm`, `text-label-mono` (exact source definitions, variant-capable).
- **Semantic colors:** `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `bg-bg`, `border-border-default`, `border-border-subtle`, `border-border-strong`, `ring-offset-bg`, `decoration-fg-muted/50`, … plus `font-display`.
- **`:root` variables (source names, dark values):** `--bg --hover --active --border-{subtle,default,strong} --text-{primary,secondary,muted} --green --green-deep --bios-color-* --bios-dark-* --bios-border-*` and the per-section scopes `--dl-* --de-* --pl-*`.
- **Base layer now matches the source:** `h1,h2,h3 { font-family: var(--font-display) }` (so a source heading with no font class already renders in the stand-in — don't add one); `html { color-scheme: dark }`; shadcn's global `* { border-border outline-ring/50 }` is removed (default border = currentColor, focus ring = UA default, as in the source); `animate-fade-in` + `@keyframes fade-in`.
- **Dependencies installed:** `lottie-web@5.13.0` (Vision). `@paper-design/shaders-react@0.0.81` (Hero's `MeshGradient`).
- **NOT shared (yours to add in your unit CSS):** the source's section-scoped classes and keyframes — e.g. `glass-stage`, `hero-*`, `sci-*`, `bento-caret`, `cc-stage`, `cc-pixel-grid`, `pipeline-loop-icon`, `blog-theme`, and section-scoped variables like `--blog-card`, `--glass-stage-*`, `--sci-*`, `--cc-stage-*`, `--ml-*`. Copy those rules from `docs/qa/sections/<unit>/custom-css.css` (plus any keyframes/rules your spec says are missing from that file) into your `<unit>.css`.

## Font weight convention (TWK Everett vs the stand-in)
TWK Everett ships only **400 and 700** in the source, so `font-light` (300) and `font-medium` (500) on Everett-rendered text (h1–h3, `font-display`) paint as **Regular 400**. Space Grotesk has every weight, so keep the source's *size/tracking/leading* classes but **replace `font-light`/`font-medium` with `font-normal` on Everett-rendered elements** (and `font-semibold`→`font-bold`), otherwise the stand-in looks lighter/heavier than the source. Geist/Red Hat Mono text keeps the source weights exactly. Note each such substitution in your report's deviations.

## Links and dead ends
Routes that don't exist in the clone → absolute `https://ai.bio.xyz/…` (keep `target`/`rel` exactly as in the spec). In-page anchors stay as-is even if the target isn't built (`#hardware` is deliberately not built). Preserve source quirks the spec calls out (clipped CTAs at certain widths, wrapping labels, inert classes) — don't "fix" them.

## Where you may write (this is what replaces git worktrees — the project is not a git repo)
Builders run in parallel in ONE working tree, so stay in your lane:
- ✅ `clone/src/components/sections/<unit>/**` — all your components, hooks, `content.ts`, unit-local icons, and **one unit-local stylesheet** `<unit>.css` (imported from your entry component) for `@keyframes`, custom classes from the spec's `custom-css.css` findings, and CSS custom properties scoped to your section root (e.g. `.pipeline-root { --pl-edge: #…; }`). Plain CSS only there (no `@apply`).
- ✅ `clone/public/<unit>/**` for unit-specific assets (Lottie JSON, etc.) — copy from `docs/qa/assets/<unit>/`.
- ✅ `clone/src/app/preview/<unit>/page.tsx` — your dev-only preview route (see Verify). The orchestrator deletes all `preview/` routes at the end.
- ❌ **Do NOT edit shared files**: `clone/src/app/{globals.css,layout.tsx,page.tsx}`, `clone/src/components/icons.tsx`, `clone/package.json`, `next.config.ts`, `tsconfig.json`, other units' folders, `docs/**` (except the report file below). If you need a new global token/dependency/shared icon, do it locally (scoped CSS variable / unit-local file) and list it under "Shared-file requests" in your report — the orchestrator will apply it.
- Reusing `clone/src/components/icons.tsx` exports (`BiosMark`, `BiosMarkAnimated`, `BiosWordmark`, `BioWordmark`, `SyncIcon`) and `clone/src/components/ui/button.tsx` by import is fine.
- Dependencies pre-installed for you: everything in `clone/package.json` (incl. `radix-ui`, `lucide-react`, `class-variance-authority`, `tw-animate-css`). Anything else → shared-file request.

## Entry point convention
`clone/src/components/sections/<unit>/index.ts` exports a **named** component (`export { Hero } from "./Hero"` etc. — PascalCase of the unit: `Nav`, `Hero`, `LegibilityCurve`, `Vision`, `MoreTools`, `Pipeline`, `Blog`, `Faq`, `Footer`) rendering the unit's DOM root(s) exactly as the spec's skeleton (same tags/ids/aria-label). Multi-root units (`Footer`) render a fragment of their roots in order. It must not add any wrapper element around the roots (the page stacks them inside `<main>`; the nav renders a bare `<nav>`).

## Verify (do this — never report done without it)
1. **Types + lint** (safe to run concurrently; do NOT run `next build`/`npm run build` — parallel builds fight over `.next`): from `clone/`: `npx tsc --noEmit` and `npx eslint src/components/sections/<unit>`. Zero errors in *your* files (ignore errors in other units' in-progress files).
2. **Preview route** `clone/src/app/preview/<unit>/page.tsx`:
   ```tsx
   import { <Name> } from "@/components/sections/<unit>";
   export default function Page() { return <main id="preview-root"><<Name> /></main>; }
   ```
   The dev server is already running at http://localhost:3000 (do not start/stop servers; if it's down, say so in your report).
3. **Pixel diff against the reference shots** (from the project root; isolated headless browser, safe in parallel):
   `node .claude/skills/webcloner/scripts/compare-section.mjs <unit> http://localhost:3000/preview/<unit> --preview`
   It writes `docs/qa/sections/<unit>/{clone,diff}-<vw>-r<i>.png` and prints a per-viewport/per-root report (PASS < 5%, WARN < 20%). **Read the diff PNGs** (red = differing pixels) and the clone PNG next to `shot-<vw>-r<i>.png`, diagnose (systematic vs one-off), and patch surgically. Iterate until every viewport/root is PASS or the remainder is explained (animated canvas/Lottie/typed text/carousel frames and the Space Grotesk-for-Everett font swap always leave some residue — note the font swap's effect rather than fighting it). `heightDelta` must be ~0: a height mismatch means layout is wrong.
4. **Interactions:** exercise every state the spec lists with a small isolated Playwright script against your preview route (`import { chromium } from '/Users/varungoyal/Desktop/Experiments/ui-design/node_modules/playwright/index.mjs'`) — click/hover/keyboard/timers — and confirm they behave as specified. No console errors (`page.on('console'/'pageerror')`). No horizontal overflow at 1440/1024/768/390 (`document.documentElement.scrollWidth <= innerWidth`).
5. Do **not** use the shared `mcp__Claude_Browser__*` tools (concurrent agents share that pane).

## Report (your final reply, ≤180 words) and file
Write the same content to `docs/specs/<unit>/build-report.md` and reply with it: files created; compare results per viewport/root (before → after if you iterated); **deviations from spec with reasons**; interactions verified; **Shared-file requests** (globals.css tokens/keyframes, dependencies, icons, anything in `page.tsx`); anything you could not do.
