# blog-page — Spec (`/blog` listing)

> **Lean spec (single author, no dimension sub-agents)** — chosen by the user in Phase 3 because the
> source markup is captured verbatim. Covers the 3 *new* regions (page shell, hero banner, filter bar +
> grid + empty state). Nav, `PostCard` and `SiteFooter` are **reused** and keep their existing specs
> (`nav.spec.md`, `blog.spec.md`, `footer.spec.md`). Not to be confused with `blog.spec.md`, which is the
> *homepage* `#blog` teaser section.
>
> **Sources (all under `docs/blog/`):** `qa/dom-hero.html`, `qa/dom-listing.html`,
> `qa/dom-listing-empty.html` (verbatim markup, exact class strings) · `qa/interaction-sweep.json`
> (computed styles, hover diffs, 15-width responsive sweep) · `qa/styles.json` · `RECON.md` ·
> `screenshots/{desktop,tablet,mobile}.png`, `screenshots/state-*.png`.
> Values are **computed px from the live page at 1440 unless a breakpoint is stated**.
> Things I could not observe are marked **[INFERRED]**.

## 0. Decisions & resolved discrepancies

| # | Decision | Source |
|---|---|---|
| D1 | Scope is the `/blog` listing only. Article pages are out. Card links stay the **absolute live URLs** already in `BLOG.posts[].href`. | user, Phase 1 |
| D2 | **Keep HOUSE branding.** Card 2 copy comes from the shared `BLOG.posts` (HOUSE). Page `<title>`/description use HOUSE. Do not "fix" to BIOS. | user, Phase 1 |
| D3 | Nav / footer / homepage-teaser "Blog" links → local `/blog` (**applied in Phase 5** ✅ — `nav/content.ts`, `footer/content.ts`, `blog/content.ts` `viewAll`). | user, Phase 3 |
| D4 | H1 uses `font-normal`, not the source's `font-light`. twkEverett has no 300 face so the source paints Regular 400; Space Grotesk has a real 300, so `font-normal` is what matches. Same deviation `PostCard`/`Blog.tsx` already make. | RECON, `Blog.tsx` |
| D5 | Filter state is client-side only: no URL sync, no network, instant swap, no transition. | sweep |

## 1. Layout

### 1.1 Shell (route `/blog`)

```
<main class="flex min-h-screen w-full flex-col">          ← NOT the homepage's `flex-1 … overflow-x-clip`
  <Nav />                                                   ← reused, fixed 50px, z-30
  <div class="flex-1">
    <BlogHero />                                            ← <header>, NOT <section>
    <BlogListing />                                         ← <section class="blog-theme …">
  </div>
  <SiteFooter />                                            ← reused; its own `mt-auto` needs the flex-col main
</main>
```

- `<body class="min-h-full flex flex-col">` and `<html … h-full antialiased>` already exist in `layout.tsx`.
- The source wraps `<nav>` in a zero-height `div.relative`; the clone's `Nav` is `position:fixed` itself, so no wrapper is needed.
- Do **not** import `Footer` (it adds `ApiCta` + `ClosingCta`); import `SiteFooter` (exported in Phase 2).
- **Footer variant (found in Phase 4):** the live `/blog` footer's bottom row is only `© 2026 BIO` + `Berlin · Bengaluru` (the live homepage footer is identical). The clone's `SiteFooter` had a third item, the CC BY 3.0 favicon credit, which adds one 14.3px line + 8px gap below 1024px (+22.3px page height) and, with `justify-between`, pushes the location text to the centre on desktop. `SiteFooter` now takes `showAttribution` (default `true`, homepage unchanged); `/blog` passes `false`.

### 1.2 Hero (`<header>`)

```html
<header class="relative isolate mt-[50px] h-[240px] w-full overflow-hidden tablet:h-[300px] lg:h-[340px]">
  <Image fill loading="eager" alt="" src="/images/blog-header.webp" sizes="100vw" class="object-cover object-center" />
  <div class="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/15" aria-hidden="true"></div>
  <div class="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" aria-hidden="true"></div>
  <div class="relative z-10 mx-auto flex h-full max-w-[1440px] flex-col justify-end pb-8 tablet:pb-10 px-3 tablet:px-8 lg:px-4">
    <h1 class="text-balance text-headline-1 font-normal leading-[1.16] tracking-normal text-white tablet:text-headline-1-lg">Research notes and logs.</h1>
    <p class="mt-3 max-w-[52ch] text-pretty text-body-lg leading-[1.6] text-white/80">Papers, lab notebooks, features we shipped, and the things that didn't work.</p>
  </div>
</header>
```
- `mt-[50px]` exists only because the nav is fixed (out of flow). Hero occupies y 50–390 at ≥1024.
- Image loading: the source hero `<img>` is **not** lazy (no `loading` attribute, whereas the card covers carry `loading="lazy"`). Use `loading="eager"`. **Do not use `priority`** — Next 16 deprecated it in favour of `preload` (`node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md`), and the docs say to prefer `loading="eager"` / `fetchPriority="high"` over `preload` in most cases.
- `sizes="100vw"` is **[INFERRED]**: the live `srcset` is a full width-descriptor list (640w, 750w, 828w…), which Next only emits when `sizes` is set; 100vw is the only sensible value for a full-bleed `fill` image. Default `quality` (75) matches the live URLs (`q=75`).
- Layer order: image, gradient-r, gradient-t, text (z-10). Gradients are `aria-hidden`.
- Text block is bottom-anchored (`justify-end`). At 1440: H1 box y 234–280 (46.4 tall), sub y 292–350, hero bottom 390 (= 40 bottom padding).
- Image is a static asset: **no** parallax (hero scrolls 1:1 — top 50 → −70 at scroll 120), **no** entrance animation, **no** canvas/video.

### 1.3 Listing section

```html
<section class="blog-theme pt-12 pb-24 px-3 tablet:px-8 lg:px-4">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="mt-10">
      <div class="flex flex-wrap items-center gap-2"> …4 <button> + 1 <span> chip… </div>
      <div class="flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3 mt-8"> …PostCard × N… </div>
      <!-- OR, when the filter matches nothing: -->
      <p class="mt-10 font-mono text-body text-fg-muted">Nothing here yet — check back soon.</p>
    </div>
  </div>
</section>
```
- `.blog-theme` scopes `--blog-*` tokens; already defined in `sections/blog/blog.css` (import it).
- The grid and the empty `<p>` are **mutually exclusive siblings** of the pill row inside `div.mt-10`.
- Grid: `<800` flex column, gap 12 · `800–1023` 2-col grid, gap 20 · `≥1024` 3-col grid, gap 20. With 2 cards on ≥1024 the third column is simply empty (cards stay 456px wide at 1440; there is no `justify` centring).

### 1.4 Breakpoints (measured at 15 widths, 360→2560; `tablet` = 800px, `lg` = 1024px)

| Property | < 800 | 800–1023 | ≥ 1024 |
|---|---|---|---|
| Hero height | 240 | 300 | 340 |
| H1 size / line-height | 30px / 34.8px | 40px / 46.4px | 40px / 46.4px |
| Hero + section side padding | 12 | 32 | 16 |
| Hero bottom padding | 32 | 40 | 40 |
| Card layout | 1 col | 2-col grid | 3-col grid |
| Card cover aspect | 2 : 1 | 8 : 5 | 8 : 5 |
| Card excerpt | hidden | shown | shown |
| Nav | hamburger + drawer | inline links + CTA | inline links + CTA |

- Content width caps at 1440 and centres (grid left edge 80 @1600, 240 @1920, 560 @2560). No horizontal overflow at any width.
- Section vertical padding (`pt-12` = 48, `pb-24` = 96) does **not** change with breakpoint.
- Pills wrap (`flex-wrap`): 2 rows at 390, 1 row at 768 (screenshot-confirmed).

## 2. Typography (computed)

| Element | Family | Size / line-height | Weight | Letter-spacing | Transform | Clone class tokens |
|---|---|---|---|---|---|---|
| H1 (<800) | display stack | 30px / 34.8px | 400 (D4) | normal | none | `text-headline-1 leading-[1.16] tracking-normal` |
| H1 (≥800) | display stack | 40px / 46.4px | 400 (D4) | normal | none | `tablet:text-headline-1-lg` |
| Hero sub | Geist | 18px / 28.8px | 400 | normal | none | `text-body-lg leading-[1.6]`, `max-w-[52ch]` (≈620.6px) |
| Pill (all states) and chip | Red Hat Mono | 11px / 14.3px | 400 | 1.54px (0.14em) | uppercase | `font-mono text-label-mono uppercase` |
| Empty state `<p>` | Red Hat Mono | 14px / 23.1px | 400 | normal | none | `font-mono text-body` |

- "Display stack" = `twkEverett → Geist` in the source. In the clone a global base rule (`globals.css`: `h1, h2, h3 { font-family: var(--font-display) }`, `--font-display` = Space Grotesk → Geist) already applies it — **add no font class to the H1**, just use the `<h1>` element.
- All `text-*` utilities above exist in `globals.css` and produce these exact px values (verified against the `@utility` definitions).
- `text-balance` on H1, `text-pretty` on sub.

## 3. Colors (computed)

| Role | Value | Token / class |
|---|---|---|
| Page / section / card / cover background | `#050608` (`rgb(5,6,8)`) | `--bg`; `--blog-card/-cover/-cover-muted` all resolve to it |
| Hero H1 | `#ffffff` | `text-white` |
| Hero sub | white @ 80% (`oklab(1 0 0 / .8)`) | `text-white/80` |
| Hero overlay 1 | `to-right`: black 75% → 45% (50%) → 15% | `bg-gradient-to-r from-black/75 via-black/45 to-black/15` |
| Hero overlay 2 | `to-top`: black 55% → transparent | `bg-gradient-to-t from-black/55 to-transparent` |
| Pill — active | bg `#c9d4e4`, text `#050608`, **no border** | `bg-[var(--blog-pill-bg)] text-[var(--blog-pill-fg)]` |
| Pill — inactive | bg `#050608`, text `#939aa6`, border 1px `rgba(201,212,228,.12)` | `border border-border-default bg-[var(--blog-cover-muted)] text-fg-secondary` |
| Pill — inactive hover | text → `#c9d4e4` | `hover:text-fg` |
| Count chip | transparent bg, text `#939aa6`, border 1px **dashed** `rgba(201,212,228,.18)` | `border border-dashed border-border-strong text-fg-muted` |
| Empty-state text | `#939aa6` | `text-fg-muted` |

- Single theme (`data-theme="dark"`); no `prefers-color-scheme` handling; no backdrop-blur; no shadows on these regions.
- Pill radius is `rounded-full` (computes to `3.35544e7px` — that is Tailwind's pill constant, not a bug).

## 4. Spacing (vertical rhythm at 1440 — reproduces the live y-coordinates exactly)

```
  0 ─ nav (fixed, 50)
 50 ─ hero header (340) ───────────────────────────────── 390
390 ─ section: pt-12 (48) → 438
438 ─ div.mt-10 (40)      → 478   ← pill row top
478 ─ pill row (28.3)     → 506.3
506 ─ grid mt-8 (32)      → 538.3 ← card top     |  empty <p> mt-10 (40) → 546.3
538 ─ cards (480.7)       → 1019
1019 ─ section pb-24 (96) → 1115  ← footer top (border-t)
```

| Item | Value |
|---|---|
| Pill padding | `px-4 py-1.5` = 16 / 6 px |
| Pill row | `gap-2` (8px) |
| Pill heights | inactive + chip **28.3px** (11px text → 14.3 line + 12 pad + 2 border) · **active "All" 26.3px** (no border → 2px shorter; `items-center` leaves it 1px lower, y 479 vs 478). Replicate by giving the active pill no border class — do not "normalise". |
| Hero text gap | sub `mt-3` (12px) |
| Empty state | `p.mt-10`; section height collapses to 275.4px; page 1618 → **1168** |

## 5. Components, states, content

### 5.1 Component inventory

| Component | Kind | New? | Notes |
|---|---|---|---|
| `BlogHero` | server | new | static; `next/image` `fill` + `priority` |
| `BlogListing` | **client** (`"use client"`) | new | owns `active` state; renders pills, chip, grid or empty state |
| `PostCard` | server (works inside a client parent) | **reused** | from `sections/blog/PostCard` — do not fork |
| `Nav`, `SiteFooter` | server | reused | |

Suggested files: `src/app/blog/page.tsx` (server, `metadata`), `src/components/sections/blog-page/{BlogHero,BlogListing,content}.ts(x)`, `index.ts`. **Read `node_modules/next/dist/docs/` first** (clone `AGENTS.md`: this is not the Next.js in training data).

### 5.2 Filter behaviour

- State: `useState<"all" | "announcement" | "paper" | "model">("all")`.
- Pills, in order: **All**, **Announcements**, **Papers**, **Models**. `type="button"`, `aria-pressed={active}`.
- `All` shows every post. Others show posts whose lower-cased `tag` equals the category. Only `announcement` is observable on the live site (both posts); **`paper` / `model` tag strings are [INFERRED]** — the live page shows the empty state for both, which any non-matching tag reproduces.
- **Chip = total post count, never filtered** (`{BLOG.posts.length} entries`, reads "2 entries" — observed constant while Papers/Models show nothing). Always plural in the source; do not special-case 1. **[INFERRED]** that it derives from the list length rather than a literal.
- Empty result → render the `<p>` *instead of* the grid.
- Filter swap is instant: sampled every frame for 900ms — cards/empty text are opacity 1, transform none from frame one. **No fade/slide.** Only the pill's own `transition-colors` (0.15s `cubic-bezier(.4,0,.2,1)`) animates.
- No URL change, no network request, no scroll change on click.

### 5.3 State matrix

| Element | default | hover | active/pressed | focus-visible | disabled |
|---|---|---|---|---|---|
| Pill (inactive) | as §3 | text `#939aa6 → #c9d4e4` | — | **browser default ring** (no custom focus classes in source) | n/a |
| Pill (active) | as §3 | **no change** (no hover class) | — | browser default | n/a |
| Count chip | as §3 | none (a `<span>`, not interactive) | — | not focusable | n/a |
| Card | see `blog.spec.md` | border `.12→.18` alpha, cover `scale(1.03)` over 500ms, title `→ #8edc87` | — | (PostCard) | n/a |
| Hero / text | static | none | — | — | — |

### 5.4 Content (verbatim)

- **H1:** `Research notes and logs.`
- **Sub:** `Papers, lab notebooks, features we shipped, and the things that didn't work.`
- **Pills:** `All` · `Announcements` · `Papers` · `Models` (stored sentence-case; uppercase is CSS)
- **Chip:** `2 entries`
- **Empty state:** `Nothing here yet — check back soon.` (spaced em dash U+2014)
- **Cards:** read from `BLOG.posts` (`sections/blog/content.ts`) — *Designing Medicine, One Binder at a Time* and *Introducing HOUSE*. Live says "Introducing BIOS"; D2 keeps HOUSE.
- **Metadata (HOUSE per D2):** title `Blog · HOUSE`; description `Research notes, lab logs, models we shipped and longer reads from the HOUSE team building agentic systems for drug design.`; `twitter:card` = `summary_large_image`; OG title/description mirror title and a shorter description. Favicon: existing `/icon.svg`.

### 5.5 Assets (local only)

| Use | Path | Notes |
|---|---|---|
| Hero | `/images/blog-header.webp` | 2560×1463, 650,914 B — downloaded in Phase 2 |
| Card covers | `/images/7149320d…-1600x905.webp`, `/images/89332df4…-1600x896.webp` | already present; referenced by `BLOG.posts` |

## 6. Known deviations (expected in the Phase 6 diff)

1. **Brand text HOUSE vs live BIOS** — nav wordmark + CTA, footer wordmark + "HOUSE Chat", card 2 title/excerpt, page title/description.
2. **Nav has 5 links vs live 7** (no Hardware, no Atlas); drawer follows.
3. **Font:** Space Grotesk stands in for twkEverett (H1, card titles); H1/card titles `font-normal`.
4. **Card links** are absolute live URLs (article pages not built).
5. **Favicon credit omitted on `/blog` only** (matches live). It is a CC BY 3.0 attribution for `/icon.svg` and still renders in the homepage footer — keep it on at least one page.

## 7. Phase 6 acceptance targets (live reference, 1440 unless stated)

| Check | Live value |
|---|---|
| Doc height, All | 1618 (empty state 1168) |
| Hero rect | y 50–390 (340 tall) |
| Pill row | top 478, height 28.3; "All" top 479, height 26.3 |
| First card | x 16, y 538.3, 456 × 480.7 |
| Footer top | 1115 |
| Live doc height by width (px) | 360: 1627 · 390: 1657 · 600: 1806 · 767: 1973 · 800: 1586 · 1023: 1608 · 1024: 1601 · 1280: 1632 · 1440: 1618 · 1920: 1624 |

Heights may differ by a few px where HOUSE/BIOS or the font stand-in re-wraps text; that is expected, anything larger is a bug.

## 8. Spec quality checklist (skill §3.3)

- [x] Layout, typography, colors, spacing, components present (single merged doc; no per-dimension fragments by design)
- [x] Typography in exact computed px, verified against the clone's `@utility` tokens
- [x] Colors exact rgb/hex with their token names
- [x] Spacing reproduces live y-coordinates arithmetically (478 / 538.3 / 1115)
- [x] All interactive states listed (pill, chip, card, hero)
- [x] All text verbatim; HOUSE substitution called out, not silent
- [x] Responsive documented at 1440 / 1024 / 800 / 768 / 390 (+360, 600, 799, 1600, 1920, 2560)
- [x] Assets reference local `public/` paths
- [x] Interaction model decided (client-side filter, instant, no URL sync)
- [ ] **Not verified:** exact `tag` strings for Papers/Models; whether the chip derives from list length. Both **[INFERRED]** above; neither is observable on the live site today.

## 9. Screenshot reference

`docs/blog/screenshots/desktop.png` — hero 0–390 (crop y 50–390), pills ≈ y 478, cards y 538–1019, footer y 1115+ ·
`state-filter-papers-empty.png` (empty state) · `state-card-hover.png` · `tablet.png` · `mobile.png` · `state-mobile-drawer-open.png`.
