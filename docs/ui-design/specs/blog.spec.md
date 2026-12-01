# blog — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/blog/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/blog/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
1. **Regime correction:** the dispatch note "768 is below `lg:` and above `tablet:`" is wrong for this site — `tablet:` is `min-width:800px`, so 768 is in the phone-only regime (1-col cards, no excerpt, 30px h2, `py-20`/`px-3`). The 800–1023 band (2-col cards, px-8, py-45) isn't one of the four extraction viewports; numbers for it are in the "Intermediate regimes" table (measured live at 800/900/1023).
2. **Excerpt is not clamped** (see Interaction model) — Typography/Components must not add an ellipsis or `line-clamp-2` effect; the brief's `…` is an abbreviation artifact. Clone's Tailwind 4.3.3 reproduces the same class order (verified), so the verbatim class string is correct.
3. **Custom utilities missing in `clone/src/app/globals.css`** (Typography/Colors agents own the final values, but layout heights depend on them): `text-headline-1` (`font-size:1.875rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)`), `tablet:text-headline-1-lg` (`2.5rem`, same lh/ls), `text-headline-3` (`1.125rem; lh var(--tw-leading,1.35)`), `text-body` (`0.875rem; lh var(--tw-leading,1.65)`), `text-body-lg` (`1.125rem; lh 1.65`), `text-label-mono` (`0.6875rem; lh var(--tw-leading,1.3); ls var(--tw-tracking,.14em)`), plus color utilities `text-fg` (`var(--text-primary)` #c9d4e4), `text-fg-secondary` and `text-fg-muted` (both resolve to rgb(147,154,166) in dark), `text-green` (#8edc87), `border-border-strong` (`--border-strong` #c9d4e42e), `decoration-fg-muted/50`, and the variables `--pl-border` (= #c9d4e41f), `--blog-card`/`--blog-cover` (= #050608). None of these exist in the clone yet (grep found no `text-headline`/`text-body` etc. anywhere in `clone/src`). Computed line-heights that must come out: h2 46.4/34.8 (`leading-[1.16]`), sub-p 30.96 (`leading-[1.72]`), h3 24.3, tag 14.3, excerpt/link 23.1.
4. **Colors:** `hover.json` confirms the hover deltas listed above; `--text-secondary` == `--text-muted` in dark, hence the "Blog →" link has no visible hover change.
5. **Global base conflict:** the clone's `@layer base { * { @apply border-border outline-ring/50 } }` would tint the keyboard focus ring green/50 instead of the source's currentColor `rgb(201,212,228)` default ring, and `border-border` is overridden here by the explicit border color classes (fine). Minor; mention to whoever owns globals.
6. **Not verified:** the exact focus-ring color the UA draws (`outline: auto 1px` computed color reads `rgb(201,212,228)`); behavior of `next/image` srcset selection in the clone (source picked `w=384` at DPR 1 @1440 because `sizes` ends `360px`) — keep `sizes` verbatim to get the same soft rendering; did not test print/`prefers-reduced-motion` (no animation exists, but the 500 ms image scale has no `motion-reduce:` guard in the source).

### Typography agent
1. **Clone lacks the source's type utilities and colour aliases.** `clone/src/app/globals.css` defines none of `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`. Either add them as `@utility` blocks with the exact CSS in "CSS Variables / tokens" (keep the `var(--tw-leading, …)` / `var(--tw-tracking, …)` indirection so `leading-[1.16]`/`tracking-normal` still win), or translate: `text-headline-1` = `text-[30px] leading-[1.1] tracking-[-0.02em]`; `tablet:text-headline-1-lg` = `tablet:text-[40px]`; `text-headline-3` = `text-[18px] leading-[1.35]`; `text-body` = `text-[14px] leading-[1.65]`; `text-body-lg` = `text-[18px] leading-[1.65]`; `text-label-mono` = `text-[11px] leading-[1.3] tracking-[0.14em]`; `text-fg` -> `text-bios-fg`; `text-fg-secondary`/`text-fg-muted` -> `text-bios-muted` (both `#939aa6`); `group-hover:text-green` -> `group-hover:text-bios-green`; `hover:border-border-strong` -> `hover:border-bios-border-strong` (`#c9d4e42e`); `--pl-border` = `#c9d4e41f` = `bios-border`. Note the h2's `tracking-normal` must survive (letter-spacing 0, not -0.8px).
2. **`font-heading` must be added explicitly** to the h2 and both h3s (source gets Everett from a global `h1,h2,h3` rule, not a class). Same applies to any other section that leans on that global rule (worth grepping other units' `h1/h2/h3` for a missing font-family class).
3. **Weight decision for the Space Grotesk stand-in (cross-section):** source `font-light` (300) actually renders TWK Everett **Regular** (no 300 face exists; measured identical widths). `next/font` Space Grotesk is a variable 300–700 font, so `font-light` renders a truly lighter cut than the source. Built sections (how-it-works) currently use `font-light` + `font-heading`. Widths match either way (485.8 vs 484.9px), so wrapping is unaffected; only stroke weight differs. Pick one convention globally: `font-light` for consistency with built sections, or `font-normal` (400) for closest visual match to Everett Regular. I recommend 400 if fidelity is the priority.
4. **Excerpts are not clamped in the source** (CSS cascade quirk) and the brief's `…` is a truncation artefact of the brief, not the site. The clone must render full text; card heights depend on it (cards 480.72px at 1440, 464.53px at 1024). This affects the layout agent's heights: at 1024 card A body has a 2-line title and 6-line excerpt, card B 1-line title and 5-line excerpt (grid stretch equalises to 464.53px). Do not add `line-clamp` to excerpts.
5. **Tag text is lowercase in the DOM** (`announcement`) with `uppercase`; don't store `ANNOUNCEMENT` in the data unless `uppercase` is also kept (both work visually; lowercase matches the source's `textContent`).
6. **Hover diff gap:** `hover.json` reports no change for the "Blog →" link, but the underline colour animates `rgba(147,154,166,.5)` -> `rgb(147,154,166)` (text colour is identical because `--text-secondary` = `--text-muted`). Components agent should include that.
7. **Arrow glyph** renders in Arial (Geist Fallback) at 14.7px wide because U+2192 is outside Geist's latin unicode-range; keep it as a text `→` in a span with `aria-hidden="true"` (not an SVG) to match.
8. **Light theme scope** (`[data-theme="light"] .blog-theme`) exists in `custom-css.css` but is unreachable; `blog-theme` has no visible effect in the dark theme (`--blog-card`/`--blog-cover` both resolve to `#050608`, the section background). Colours agent: confirm `bg-[var(--blog-card)]` = `rgb(5, 6, 8)` (measured on the card `a` and on the cover wrapper).
9. **Not verified:** keyboard focus-visible styling of the card/link anchors (no focus utilities in the class strings; browser default ring assumed); behaviour in non-Chromium engines for the unclamped-excerpt cascade (`-webkit-line-clamp` on `display:block` is Chromium-specific; measured in Chrome 153 only). Line-break map was measured with the real Everett/Geist/Red Hat Mono faces loaded; with Space Grotesk the h2/h3 breaks were checked by width arithmetic (canvas `measureText`), not by rendering the clone.

### Colors agent
1. **Class-string porting is not verbatim for colours.** The clone's `globals.css` lacks `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`, `decoration-fg-*`, and the `--bg`/`--blog-*`/`--pl-border` variables. Use the Palette-table translations (`text-bios-fg`, `text-bios-muted`, `group-hover:text-bios-green`, `border-bios-border`, `hover:border-bios-border-strong`, `bg-bios-ink`, `decoration-bios-muted/50 hover:decoration-bios-muted`). All resolved values match existing `--color-bios-*` tokens exactly — no NEW token needed. Other dimensions' agents quoting `text-fg*` classes for this unit should be told the same.
2. **Focus ring:** the source has no custom focus style (UA `outline: auto 1px`, offset 1px). The clone's global `* { @apply outline-ring/50 }` (in `@layer base`) sets `outline-color` to `rgba(142, 220, 135, 0.5)` on everything, so keyboard focus on the cards / "Blog" link will show a green-tinted ring instead of the source's neutral UA ring. Low visual impact; decide at merge whether to leave it (accessible) or reset `outline-color` on these anchors.
3. **`hover.json` under-reports the "Blog →" link** as "no change": its `text-decoration-color` does go `rgba(147,154,166,0.5)` → `rgb(147,154,166)` on hover (probe). Text colour genuinely does not change.
4. **Image `scale`, not `transform`:** hover zoom is Tailwind v4's individual `scale: 1.03` property (computed `transform` stays `none`); in the clone `group-hover:scale-[1.03]` + `transition-transform duration-500` reproduces it. Components/animation agents: transition is `transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)`.
5. **Local cover files are 1200×630**, not 1600×905/896 (file names carry the original Sanity asset size). They are already the `w=1200&h=630` crops the source requested (`fit=crop`, `rect=0,33,1600,840` / `rect=0,28,1600,840`, `q=85`); `object-cover` into the 454×282.75 box (1440) crops ~42px left/right. Don't crop again.
6. **Unused variables:** `--blog-pill-bg/fg` and `--blog-cover-muted` are defined by `.blog-theme` but nothing in the current DOM uses them (no pill). Tag is plain uppercase text (`announcement` in DOM, rendered uppercase by CSS).
7. **Reveal-on-scroll (colour side):** none — element `opacity` is `1`/`transform: none` before, at 100 ms and 1.6 s after scrolling into view; images lazy-load and pop in over the `#050608` placeholder with no fade. (Layout/animation agents: nothing to implement for reveal in this unit as far as opacity/transform go.)
8. Nothing here conflicts with `docs/RECON.md` (not consulted); not verified: pixel colour of the live photos (only sampled from the local `webp` files, which match the shot-1440 screenshot visually).

### Spacing agent
- **Excerpt clamp is a no-op (contradicts the unit brief's "CSS line-clamp / truncated with …").** `content.txt` and the DOM hold the full, untruncated excerpt; `tablet:block` overrides `tablet:line-clamp-2`'s `display:-webkit-box`, so all lines render (4 @1440). Layout/Typography/Components must not add an ellipsis or a 2-line max-height. If the builder copies the class verbatim, verify in the built CSS that computed `display` is `block` (Tailwind ordering); safest is to omit `tablet:line-clamp-2` on the excerpt only.
- **Padding is 32px at 800–1023 (`tablet:px-8`)**, not captured by the 4 standard viewports; 2-col card grid and 48px header column-gap apply in that band too. Below 390 `py` drops to 64px.
- **Not yet defined in `clone/src`** (grep for `headline-1`, `label-mono`, `text-body`, `pl-border`, `--blog` found nothing): utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-label-mono`, `text-body`, `text-body-lg` and the CSS var `--pl-border` (`#c9d4e41f`); the source's `text-fg*` / `text-green` / `border-border-strong` names likewise need mapping to the clone's `text-bios-*` / `border-bios-*` tokens. Section heights depend on their exact line-heights (see "Sizes that behave like spacing"); Typography/Colors specs must supply them or the section will not hit 990 / 1004 / 1271 / 917.
- **`--pl-border` is not scoped by `blog-theme`** (it is the page-level token, `rgba(201,212,228,0.12)`); card + cover borders both use it. `hover:border-border-strong` resolves to `rgba(201,212,228,0.18)` in the measured dark theme (hover.json) — token naming vs `--pl-border-strong: #c9d4e42e` (0.18) is consistent. Colors dimension owns the values; the `[data-theme="light"] .blog-theme` block is unreachable in the default dark render.
- **Third grid column is intentionally empty** at ≥1024 (3-col grid, 2 posts). Layout dimension: don't switch to 2 cols at lg.
- **`h2` wraps to 2 lines at 800 / 900 / 1023 / 1024** (header col 344–464px) and is one line at 1279 / 1440 (col 591.5+); the exact flip width between 1024 and 1279 was not bisected. When it wraps, the header grid is 92.78px tall (drives section height 1004.41 @1024). Typography owns `text-balance`.
- Unverified: none of the values above are `[UNVERIFIED]`; the `sizes`/srcset/quality of the cover images and cover object-position are outside this dimension.

### Components, Content & Behavior agent
1. **`blog-theme` is a no-op in dark mode** (the site is permanently `<html data-theme="dark">`; only one `[data-theme]` element exists, no toggle in the DOM). Only the base `.blog-theme` block applies: `--blog-card: var(--bg)`, `--blog-cover: var(--bg)`, `--blog-cover-muted: var(--bg)` (unused), `--blog-pill-bg: var(--bios-color-fg)` (unused), `--blog-pill-fg: var(--bios-color-ink)` (unused) → resolved: card bg and cover bg = `#050608` / `rgb(5, 6, 8)` (same as page `--bg`), section bg transparent. The whole `[data-theme="light"] .blog-theme { … }` block (`--bg #f3f1ea`, `--blog-card #fbfaf5`, `--blog-cover #ece9df` …) is dead code for the clone — do not port. Colours agent: confirm `--pl-border` = `#c9d4e41f` (= `bg-bios-border` value, rgba(201,212,228,0.12)) and hover border = `#c9d4e42e` (`border-bios-border-strong`, rgba(201,212,228,0.18)).
2. **Excerpt is unclamped** (see headline finding 2). Layout/spacing agents: card heights depend on the wrapped line count of the full excerpt (4/5/6 lines at 1440/800/1024 for card 1), so do not assume a 2-line clamp when sizing cards.
3. **Grid has an empty third track** at ≥1024 px (`lg:grid-cols-3`, 2 cards), and **768 is < `tablet:` (800)** — that is why 768 is the stacked layout without excerpts.
4. **Token names in the source classes do not exist in the clone's `globals.css`** (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`, `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `--pl-border`, `--blog-card`, `--blog-cover`). Typography/colours specs must give the mapping (e.g. `text-fg` → `text-bios-fg` #c9d4e4; `text-fg-muted` = `text-fg-secondary` = #939aa6 → `text-bios-muted`; `text-green` → `text-bios-green` #8edc87), or add these `@theme`/`@utility` definitions. Note `fg-muted` and `fg-secondary` are the same colour here (`--text-muted` = `--text-secondary` = `#939aa6`), which is why the "Blog →" hover shows no text-colour change.
5. **Focus ring will not match unless globals is adjusted**: source shows Chrome's auto ring `rgb(153, 200, 255) auto 1px` (offset 1px) because `color-scheme: dark` is set and no author `outline-*` is applied. The clone's `@layer base { * { @apply border-border outline-ring/50 } }` overrides `outline-color` with green/50 and the clone's `<html>` has no `color-scheme: dark`. To match: add `color-scheme: dark` to `html` and don't set `outline-color` on `a` (or scope the base rule away).
6. **Asset quirks (informational, no action required)**: `89332df4…-1600x896.webp` is JPEG bytes named `.webp` (browsers and Next's optimizer sniff it fine; a static-file server will send `image/webp`). Both local files are 1200×630 (already cropped), so they're sharper than what the source's optimizer actually returned in my measurements (`naturalWidth` 359–512 px for `w=384…1920` requests, cause not determined — `[UNVERIFIED]`). Expect the clone's covers to look slightly crisper than the live site.
7. **Hrefs**: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog` — none exist in the clone → per the common brief map to `https://ai.bio.xyz/…` at build time (then plain `<a>`; the source uses `next/link` with viewport prefetch, which the clone must not replicate for non-existent routes). The top-nav "Blog" link is also `/blog`; nothing in the page links to `#blog` as an in-page anchor.
8. `hover.json` under-reports the "Blog →" link (missing `text-decoration-color` alpha 0.5 → 1, 150 ms); corrected above.
9. No conflicts with `docs/RECON.md` found (RECON not re-read in full; I only relied on the dispatch briefs). One brief correction: the unit brief's "the visible copy is truncated with `…`" is not true of the live DOM/rendering.

---

# Layout

### Layout Analysis — Blog

> Section `#blog` ("Research notes and logs."), sits between `section#how-it-works` (previous sibling) and `section#faq` (next sibling), both inside `<main class="flex w-full flex-1 flex-col overflow-x-clip">`.
> Sources: `docs/qa/sections/blog/{elements.<vw>.jsonl,dom.html,custom-css.css,hover.json,anims.json,shot-<vw>-r0.png}` plus isolated Playwright runs against `https://ai.bio.xyz/` (scripts in the scratchpad `blog-layout/`: `widths.mjs`, `css.mjs`, `behav.mjs`; `window.innerWidth` asserted each run). Paths (`r0.0.1…`) are element `p` values from the jsonl.
> Root height: 989.72 / 1004.41 / 1270.98 / 917.28 px at 1440 / 1024 / 768 / 390 (matches `meta.json`).

#### Interaction model (DECIDED)

The section is **static + hover-only**. No JS-driven behavior of any kind.

| Part | Mode | Evidence |
|---|---|---|
| Section, header, grid, cards | **static** | `anims.json`: no running animations, no keyframes. Snapshot of every element's `opacity/transform/visibility/filter` and full `outerHTML` (minus srcset) before scrolling, after scrolling `#blog` into view, and after 12 s idle: **identical** (opacity 1, transform none, visibility visible). **No reveal-on-scroll, no timers, no rAF.** |
| Cover images | **lazy-load only** | `loading="lazy" decoding="async"` (`next/image` `fill`). Before scroll `img.complete=false, currentSrc=""`; after scroll `complete=true`, `currentSrc=…&w=384&q=75`. No fade-in — the `<img>` has no opacity transition and `bg-[var(--blog-cover)]` (#050608) is identical to the card, so nothing pops. |
| Card (whole card = one `<a>`) | **hover-driven (pointer devices only)** | Class `hover:border-border-strong` and `group-hover:*` variants are compiled inside `@media (hover: hover)` (verified in the source stylesheet) — on touch nothing happens. |
| ↳ card border | hover | `rgba(201,212,228,0.12)` → `rgba(201,212,228,0.18)`, `transition-colors` = `0.15s cubic-bezier(0.4,0,0.2,1)` (hover.json path `r0.0.1.0.0`; 133 ms sample 0.133 → settles 0.18). |
| ↳ title `h3` | hover | `group-hover:text-green`: `rgb(201,212,228)` → `rgb(142,220,135)`, 0.15s cubic-bezier(0.4,0,0.2,1). |
| ↳ cover `img` | hover | `group-hover:scale-[1.03]` → CSS `scale: 1.03` (individual `scale` property, NOT `transform`). `transition-transform duration-500` → `transition: transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)`. Scale origin = center (`transform-origin: 50% 50%`); measured img rect at rest `454×282.75`, hover settled `467.62×291.23` at x10.19 (=17−6.81). It is clipped by the cover's `overflow-hidden` — **cover rect never changes** (454×283.75). Reverse transition runs at the same 500 ms. |
| ↳ tag / excerpt / cover border / card bg | none | no computed-style change on hover (no lift, no shadow, no underline, no arrow). Card bg stays `rgb(5,6,8)`. |
| "Blog →" link | hover classes exist but **no visible change** | `hover:text-fg-secondary hover:decoration-fg-secondary`, but in the dark theme `--text-secondary` == `--text-muted` == `rgb(147,154,166)` (measured rest vs hover +400 ms: color and decoration-color unchanged). `hover.json` says `NO visible computed-style change`. Keep the classes verbatim; do not invent a hover color. The `→` span has no transform/transition. |
| Focus | keyboard | Default browser focus ring only: `:focus-visible` → `outline: auto 1px`, `outline-offset: 1px`, color = currentColor `rgb(201,212,228)`; no custom `focus-visible:` classes. Tab order: card 1 → card 2 → "Blog →". |

**Whole card is one `<a>`** (`a.group`) — there is no separate "Read"/CTA link. Three `<a>` total; hrefs verbatim: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog`.

**Truncation — resolved (the brief's `…` is not in the site):**
- Title `h3` has `line-clamp-2` and it **is effective** (tested by injecting 6× the title → exactly 2 lines, 48.59 px). Note the computed `display` reads `flow-root` (blockified flex item); clamp still works. Real titles only ever wrap to 2 lines (see 1024/390 below), so the clamp never actually cuts a character.
- Excerpt `p` has `hidden … tablet:line-clamp-2 tablet:block`. In the compiled CSS (and in Tailwind 4.3.3 used by `clone/`, verified by compiling the class list with `@tailwindcss/node`) `.tablet\:line-clamp-2` is emitted **before** `.tablet\:block`, so `display: block` wins over `display: -webkit-box` and **the clamp is defeated**. The excerpt is shown in full (injected 3× text → 11 lines, `scrollHeight == clientHeight`). Full text is in the DOM; **not JS-truncated, not CSS-clamped.** `…` appears only in the dispatch brief's abbreviation. Keep the class string verbatim (it reproduces this) but **assert computed `display:block` and 4 lines @1440 in QA**.
- Below 800px the excerpt is `display:none` (`hidden`), still present in the DOM.

#### DOM skeleton

```
main.flex.w-full.flex-1.flex-col.overflow-x-clip
└─ section#blog  (r0)  cls="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45"
   └─ div  (r0.0)  cls="mx-auto w-full max-w-[1440px]"
      ├─ div  (r0.0.0)  HEADER GRID  cls="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 "
      │  ├─ h2  (r0.0.0.0)  cls="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg"
      │  │     text: "Research notes and logs."
      │  └─ div  (r0.0.0.1)  cls="flex flex-col gap-6"        (single child; the gap-6 is inert)
      │     └─ p  (r0.0.0.1.0)  cls="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary"
      │           text: "Papers, lab notebooks, features we shipped, and the things that didn't work."
      ├─ div  (r0.0.1)  cls="mt-10"
      │  └─ div  (r0.0.1.0)  CARDS  cls="flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3 "
      │     ├─ a  (r0.0.1.0.0)  CARD 1  href="/blog/designing-medicine-one-binder-at-a-time"
      │     │     cls="group flex flex-col overflow-hidden rounded-[6px] border border-[color:var(--pl-border)] bg-[var(--blog-card)] transition-colors hover:border-border-strong"
      │     │  ├─ div  (…0.0)  COVER  cls="relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[color:var(--pl-border)] bg-[var(--blog-cover)] tablet:aspect-[8/5]"
      │     │  │  └─ img  (…0.0.0)  cls="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      │     │  │        alt="" loading="lazy" decoding="async" data-nimg="fill"
      │     │  │        style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent"
      │     │  │        sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"   (decorative — empty alt)
      │     │  └─ div  (…0.1)  BODY  cls="flex min-w-0 flex-1 flex-col p-4 tablet:p-5"
      │     │     ├─ h3  (…1.0)  cls="line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3"
      │     │     │       text: "Designing Medicine, One Binder at a Time"
      │     │     ├─ p   (…1.1)  TAG  cls="mt-2 font-mono text-label-mono uppercase text-fg-muted"
      │     │     │       DOM text is lowercase "announcement" — uppercased by the `uppercase` class (innerText shows ANNOUNCEMENT)
      │     │     └─ p   (…1.2)  EXCERPT  cls="mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block"
      │     │             text: "Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment."
      │     └─ a  (r0.0.1.0.1)  CARD 2  ×1 identical structure, href="/blog/introducing-bios"
      │           h3: "Introducing BIOS"   tag: "announcement"
      │           excerpt: "Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer."
      └─ div  (r0.0.2)  cls="mt-6 flex justify-end"
         └─ a  (r0.0.2.0)  href="/blog"
               cls="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary"
               text: "Blog " + <span aria-hidden="true">→</span>   (r0.0.2.0.0, decorative)
```

Card ↔ image mapping (verified against `srcset` in `dom.html` and by viewing both local files):
- **Card 1** ("Designing Medicine…") ← `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` (blurred green vertical-streak "forest"). Source URL: `https://cdn.sanity.io/images/u5m1n653/production/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format`.
- **Card 2** ("Introducing BIOS") ← `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` (two hands / lightning). Source URL: same host/path with `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format`.
- Despite the `-1600x905`/`-1600x896` filenames, the local files are **already the crop result: 1200×630 each (aspect 1.905)** (`sips` checked). Nothing more to crop.
- `next/image` request params in the source: `fill`, `sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"`, default quality 75 (`&q=75`), srcset widths 384/640/750/828/1080/1200/1920/2048/3840/5120/6016/7680, `loading="lazy"`. At 1440 the browser fetched `w=384` (natural 359×189 per jsonl) and upscales it to 454 CSS px — the source is intentionally soft. Port the `sizes` string verbatim.

#### Container

- **Root** `<section id="blog" class="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45">`: `display:block`, `position:static`, width = viewport (1440/1024/768/390), `overflow: visible`, **no `min-height`/fixed height** (content-sized), **no background** (`rgba(0,0,0,0)` — the page/body bg `rgb(5,6,8)` shows through), no z-index, no `isolation`. There are no background layers/canvases/pseudo-elements; the section is a single flat layer.
- **`blog-theme` scope** (custom CSS, `custom-css.css`): only defines custom properties — it does not set any layout property.
  - `.blog-theme { --blog-card: var(--bg); --blog-cover: var(--bg); --blog-cover-muted: var(--bg); --blog-pill-bg: var(--bios-color-fg); --blog-pill-fg: var(--bios-color-ink); }`
  - `[data-theme="light"] .blog-theme { … }` — **never applies** (`<html data-theme="dark">`, site is permanently dark).
  - Resolved values measured on the live `#blog` (dark): `--bg #050608`, `--blog-card #050608`, `--blog-cover #050608`, `--blog-cover-muted #050608`, `--blog-pill-bg #c9d4e4`, `--blog-pill-fg #050608`, `--pl-border #c9d4e41f` (= `rgba(201,212,228,0.12)`), `--border-strong #c9d4e42e` (= 0.18), `--text-primary #c9d4e4`, `--green #8edc87`. `--blog-cover-muted`, `--blog-pill-*` are **unused** in this section's markup (no pill; the tag is plain mono text).
  - Net effect vs neighbours: cards/covers are the same color as the page (`#050608`); cards are distinguished only by the 1px `rgba(201,212,228,0.12)` border.
- **Inner wrapper** `div.mx-auto.w-full.max-w-[1440px]`: `max-width:1440px`, centered. Horizontal section padding steps **12 → 32 → 16 px** (non-monotonic, same as `#how-it-works`):

  | viewport | padding-x | class | padding-y | class |
  |---|---|---|---|---|
  | < 390 | 12 | `px-3` | 64 | `py-16` |
  | 390–799 | 12 | `px-3` | 80 | `phone:py-20` |
  | 800–1023 | 32 | `tablet:px-8` | **180** | `tablet:py-45` |
  | ≥ 1024 | 16 | `lg:px-4` | 180 | `tablet:py-45` |

  Wrapper width: 1408 @1440, 992 @1024, 744 @768, 366 @390; for viewports ≥ 1472 it caps at 1440 (verified @1500 wrapper x=30, @1920 x=240, cards then 466.66 px each).

#### Grid / Flex Config

| Node (path) | Display | Template / direction | Gap (row / col) | Align / justify | Notes |
|---|---|---|---|---|---|
| `r0.0.0` header grid | `grid` | `grid-cols-1` (<800: 1 col = full width, implicit rows `34.8px 61.9px` @768/390) → `tablet:grid-cols-2` = `repeat(2,minmax(0,1fr))`: **672px 672px** @1440, **464px 464px** @1024, 344px 344px @800 | `gap-y-3` **12px** (<800) → `tablet:gap-y-5` **20px** (≥800); `gap-x-12` **48px** (<1024, only matters ≥800) → `lg:gap-x-16` **64px** (≥1024) | `items-start` (`align-items:flex-start`) | Children: h2 (col 1), `div.flex.flex-col.gap-6` (col 2, or row 2 when stacked). Children are top-aligned, not stretched. |
| `r0.0.0.1` | `flex`, `flex-direction:column` | — | `gap-6` 24px (one child, inert) | default stretch | The `p` inside is capped by `max-w-[48ch]` = **572.83px** (Geist 18px), left-aligned in the column (not centered): @1440 col is 672 → p 572.8; @1024 col 464 → p 464; @768 col 744 → p 572.8; @390 p 366. |
| `r0.0.1.0` card grid | `flex` col (<800) → `tablet:grid` (≥800) | <800: `flex-col`; 800–1023: `tablet:grid-cols-2` = `repeat(2,minmax(0,1fr))` → 358px×2 @800, 408px×2 @900, 469.5px×2 @1023; ≥1024: `lg:grid-cols-3` = `repeat(3,minmax(0,1fr))` → **456px 456px 456px** @1440 (`gridTemplateRows` = one auto row `480.72px`), 317.33/317.33/317.34 @1024 | `gap-3` **12px** (<800) → `tablet:gap-5` **20px** row+col (≥800) | grid default `align-items:stretch` → cards in a row are **equal height** (tallest sets it) | **Only 2 posts but 3 columns at ≥1024: the 3rd column is empty** (x 968–1424 @1440). Cards do NOT stretch/center to fill; do not switch to `grid-cols-2` at lg. |
| `a.group` card (r0.0.1.0.0/.1) | `flex`, `flex-direction:column` | — | — | default stretch | `overflow:hidden`, `border-radius:6px`, `border:1px solid rgba(201,212,228,0.12)`, `background-color:rgb(5,6,8)`, `cursor:pointer`. Box-sizing border-box: cover width = card − 2px. |
| cover `div` (…0.0) | `block`, `position:relative` | — | — | — | `aspect-ratio: 2 / 1` (<800) → `8 / 5` (≥800); `width:100%`, `flex-shrink:0` (never squashed by the flex column); `border-bottom:1px solid rgba(201,212,228,0.12)`; `overflow:hidden`. `aspect-ratio` applies to the **border-box**, so the img (content box) is 1px shorter than the cover (see geometry). |
| cover `img` (…0.0.0) | `block`, `position:absolute` | — | — | — | `next/image fill`: inline `position:absolute;height:100%;width:100%;inset:0`; `object-fit:cover`, `object-position:50% 50%` (default center). Box-to-image crop: image is 1.905:1; in the 8:5 (1.6) box it fills height and crops ≈8% off each side; in the 2:1 box it fills width and crops ≈2.4% off top and bottom. |
| body `div` (…0.1) | `flex`, column | — | — | — | `flex:1 1 0%` (`flex-1`, computed `flex-basis:0%`) so it absorbs leftover height in the stretched card; `min-w-0`; padding **16px** (<800, `p-4`) / **20px** (≥800, `tablet:p-5`). Children are normal-flow blocks: h3 → tag (`mt-2` 8px) → excerpt (`mt-4` 16px). No `mt-auto`; when a card is stretched the extra space sits at the **bottom** (visible under card 2 at 1024). |
| link row `r0.0.2` | `flex` | row | — | `justify-end` | `mt-6` 24px above; link is `whitespace-nowrap`, `display:block`, width = content (47.41px), right edge = wrapper right edge. Arrow `<span aria-hidden>` is `inline` (14.7 × 18 px box). |

#### Breakpoint Behavior

Regimes (min-width step-ups): `phone:` ≥390 · `tablet:` ≥800 · `lg:` ≥1024. **1440 = phone+tablet+lg; 1024 = phone+tablet+lg (exactly at lg); 768 = phone only — 768 is BELOW `tablet:` (800), not above it (the dispatch text "above `tablet:`" is wrong; verified: at 768 and 799 every `tablet:` rule is inert and the layout is the single-column stack); 390 = phone only.**

| Aspect | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Regime | phone·tablet·lg | phone·tablet·lg | phone (below tablet) | phone (exactly at 390) |
| Root height | 989.72 | 1004.41 | 1270.98 | 917.28 |
| Section padding (y / x) | 180 / 16 (`tablet:py-45`, `lg:px-4`) | 180 / 16 | 80 / 12 (`phone:py-20`, `px-3`) | 80 / 12 |
| Wrapper content width | 1408 | 992 | 744 | 366 |
| Header grid | 2 cols 672 + 64 + 672 | 2 cols 464 + 64 + 464 | 1 col 744 (rows 34.8 + 12 + 61.9) | 1 col 366 (same rows) |
| Header grid height | 61.9 | 92.8 (h2 wraps to 2 lines: "Research" / "notes and logs." via `text-balance`) | 108.7 | 108.7 |
| h2 size (`text-headline-1` → `tablet:text-headline-1-lg`) | 40 / 46.4 | 40 / 46.4 | 30 / 34.8 | 30 / 34.8 |
| Sub-paragraph | 572.8 × 61.9 (2 lines), x=752 | 464 × 61.9 (2 lines), x=544 | 572.8 × 61.9 (2 lines) | 366 × 61.9 (2 lines) |
| Header → cards gap | `mt-10` 40 | 40 | 40 | 40 |
| Cards container | grid 3 cols (`lg:grid-cols-3`), 2nd row none, gap 20 | grid 3 cols 317.3, gap 20 | flex-col, gap 12 | flex-col, gap 12 |
| Cards visible | 2 (col 1–2; col 3 empty) | 2 (col 1–2; col 3 empty) | 2 stacked full width | 2 stacked full width |
| Card size | 456 × 480.7 each | 317.3 × 464.5 each (equal, stretched) | 744 × 451.6 each | 366 × 286.9 / 366 × 262.6 (heights differ — card 1 title wraps to 2 lines, no equal-height because flex-col not grid) |
| Cover aspect / size | 8/5 → 454 × 283.75 | 8/5 → 315.3 × 197.1 | 2/1 → 742 × 371 | 2/1 → 364 × 182 |
| Body padding | 20 | 20 | 16 | 16 |
| Title lines (18px/24.3) | 1 (24.3) | card1: 2 lines (48.6), card2: 1 | 1 | card1: 2 lines (48.6), card2: 1 |
| Excerpt (`hidden` → `tablet:block`) | shown, 4 lines (92.4) | shown, card1 6 lines (138.6), card2 5 lines (115.5) | **display:none** | **display:none** |
| Link row | right-aligned, y=786.6 | right-aligned, y=801.3 | right-aligned, y=1167.9 | right-aligned, y=814.2 |

Intermediate regimes measured live (not covered by the four extraction viewports):

| vw | pad y/x | header | cards | cover | excerpt | root h |
|---|---|---|---|---|---|---|
| 360–389 | 64 / 12 (`phone:` inactive) | 1 col | flex-col | 2/1 (@360: 334×167) | none | 890.1 @360, 905.1 @375, 884.3 @389 |
| 600 | 80 / 12 | 1 col | flex-col | 2/1 574×287 | none | 1103 |
| 799 | 80 / 12 | 1 col | flex-col | 2/1 773×386.5 | none | 1302 |
| **800** (tablet cutover) | **180 / 32** | 2 cols 344+48+344 | **2 cols** 358+20+358 | **8/5** 356×222.5 | shown, 5 lines (115.5) | 1006.7 |
| 900 | 180 / 32 | 2 cols 394 | 2 cols 408 | 8/5 406×253.8 | shown, 5 lines | 1013.7 |
| 1023 | 180 / 32 | 2 cols 455.5 (gap 48) | 2 cols 469.5 | 8/5 467.5×292.2 | shown, 4 lines | 1029 |
| 1024 (lg cutover) | 180 / **16** | 2 cols 464 (gap **64**) | **3 cols** 317.3 | 8/5 | shown | 1004.4 |
| 1280 | 180 / 16 | 2 cols 592 | 3 cols 402.7 | 8/5 400.7×250.4 | 5 lines | 1003.8 |
| ≥1472 | 180 / 16, wrapper capped 1440 | 2 cols 688 | 3 cols 466.66 | 8/5 464.7×290.4 | 4 lines | 996.4 |

Height contributions are all content-driven; the section height therefore *changes with excerpt line-wrap* (e.g. 1004 @1024 vs 990 @1440). Do not hard-code heights.

#### Z-index / Position

- The only positioning in the section: **cover `div` = `position:relative`** (containing block for the img) and **img = `position:absolute; inset:0; width/height:100%`** (inline style from `next/image fill`). No `top/left` offsets on any relative element, no fixed/sticky elements, no `z-index` anywhere, no `isolation`, no `pointer-events` overrides, no pseudo-elements (`before/after` absent in the jsonl).
- Clipping: cover `overflow:hidden` clips the hover-scaled image; card `overflow:hidden` + `border-radius:6px` clips the cover's top corners (cover has no own radius). Section itself is not clipped (`overflow:visible`); horizontal overflow is handled by the parent `main.overflow-x-clip`.
- Stacking: hovered image scales *inside* the cover without leaving it — no z-index needed, and no shadow to layer.
- Every text node is normal flow; `h3` is a flex item of the body column (`display` computes to `flow-root`).

#### Measured geometry

Root-relative coordinates (root `#blog` top = y 0, left = x 0), from `elements.<vw>.jsonl` (rects are `getBoundingClientRect`, so fractional).

**1440** (section 1440 × 989.72; page y 7396 → 8386)

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| section (r0) | 0 | 0 | 1440 | 989.72 |
| wrapper (r0.0) | 16 | 180 | 1408 | 629.72 |
| header grid (r0.0.0) | 16 | 180 | 1408 | 61.91 |
| h2 (r0.0.0.0) | 16 | 180 | 672 | 46.39 |
| sub-p (r0.0.0.1.0) | 752 | 180 | 572.83 | 61.91 |
| cards wrapper `mt-10` (r0.0.1) / grid (r0.0.1.0) | 16 | 281.9 | 1408 | 480.72 |
| card 1 (r0.0.1.0.0) | 16 | 281.9 | 456 | 480.72 |
| card 1 cover (…0.0) | 17 | 282.9 | 454 | 283.75 |
| card 1 img (…0.0.0) | 17 | 282.9 | 454 | 282.75 |
| card 1 body (…0.1) | 17 | 566.7 | 454 | 194.97 |
| card 1 h3 | 37 | 586.7 | 414 | 24.30 |
| card 1 tag | 37 | 619.0 | 414 | 14.30 |
| card 1 excerpt | 37 | 649.3 | 414 | 92.38 |
| card 2 (r0.0.1.0.1) | 492 | 281.9 | 456 | 480.72 |
| card 2 cover / img | 493 | 282.9 | 454 | 283.75 / 282.75 |
| card 2 body / h3 / tag / excerpt | 493 / 513 / 513 / 513 | 566.7 / 586.7 / 619.0 / 649.3 | 454 / 414 / 414 / 414 | 194.97 / 24.30 / 14.30 / 92.38 |
| (empty 3rd grid column) | 968 | 281.9 | 456 | — |
| link row (r0.0.2) | 16 | 786.6 | 1408 | 23.09 |
| "Blog →" link (r0.0.2.0) | 1376.6 | 786.6 | 47.41 | 23.09 |
| arrow span | 1409.3 | 788.6 | 14.7 | 18 |

Vertical budget @1440: 180 (pad) + 61.91 (header) + 40 (`mt-10`) + 480.72 (cards) + 24 (`mt-6`) + 23.09 (link) + 180 (pad) = 989.72. Card height = 1 border + 283.75 cover (incl. its 1px bottom border) + body 194.97 (20 + 24.3 + 8 + 14.3 + 16 + 92.38 + 20) + 1 border.

**1024** (section 1024 × 1004.41)

| Element | x | y | w | h |
|---|---|---|---|---|
| header grid / h2 (2 lines) | 16 | 180 | 992 / 464 | 92.78 |
| sub-p | 544 | 180 | 464 | 61.91 |
| cards grid | 16 | 312.8 | 992 | 464.53 |
| card 1 / card 2 | 16 / 353.3 | 312.8 | 317.33 | 464.53 (both) |
| cover / img | card+1 | 313.8 | 315.33 | 197.08 / 196.08 |
| body | card+1 | 510.9 | 315.33 | 265.45 |
| card 1 h3 (2 lines) / tag / excerpt (6 lines) | 37 | 530.9 / 587.5 / 617.8 | 275.33 | 48.59 / 14.30 / 138.56 |
| card 2 h3 / tag / excerpt (5 lines) | 374.3 | 530.9 / 563.2 / 593.5 | 275.33 | 24.30 / 14.30 / 115.47 |
| link | 960.6 | 801.3 | 47.41 | 23.09 |

**768** (section 768 × 1270.98): wrapper x12 y80 w744; header grid 744 × 108.70 (h2 744×34.80 at y80; sub-p 572.83×61.91 at y126.8); cards grid x12 y228.7 744×915.19; card 1 x12 y228.7 744×451.59 (cover 742×371 at x13 y229.7; img 742×370; body y600.7 742×78.59 pad 16; h3 y616.7 710×24.3; tag y649.0 710×14.3; excerpt `display:none`); card 2 x12 y692.3 744×451.59 (12px gap); link x708.6 y1167.9 47.41×23.09.

**390** (section 390 × 917.28): wrapper x12 y80 w366; header grid 366 × 108.70; cards grid x12 y228.7 366×561.48; card 1 x12 y228.7 366×286.89 (cover 364×182 at y229.7; img 364×181; body y411.7 364×102.89; h3 2 lines 332×48.59 at y427.7; tag y484.3); card 2 x12 y527.6 366×262.59 (cover y528.6; body y710.6 364×78.59; h3 y726.6 332×24.3; tag y758.9); link x330.6 y814.2 47.41×23.09.

#### Anti-patterns to avoid

- **Do not add a reveal/fade/slide-in animation, `IntersectionObserver`, or stagger** — the source section has none (verified before/after scroll and 12 s idle).
- **Do not clamp the excerpt to 2 lines** and do not append `…`: the source shows the full text (4 lines @1440). Port `tablet:line-clamp-2 tablet:block` verbatim (it renders `display:block`) and check computed `display:block`, height 92.4 @1440.
- **Do not make the excerpt visible below 800px** (768 is *below* `tablet:` → `display:none`); do not "fix" 768 to two columns.
- **Do not use `grid-cols-2` at ≥1024** or center the two cards: it is `lg:grid-cols-3` with an empty third column; cards are 456px @1440, not 692px.
- **Do not set card or cover heights.** Card height is content-driven (equal within a grid row via stretch); cover height comes only from `aspect-[2/1]` / `tablet:aspect-[8/5]` (border-box, so img is 1px shorter). Never use `h-[…]`, `vh`, or `min-h` for the section.
- **Do not put the image in `background-image` or as a plain `<img>` with fixed size** — use `next/image fill` inside the `relative` cover with `object-cover`, and keep the hover scale on the `<img>` (with cover `overflow-hidden`), not on the card.
- **Do not add a separate CTA/"Read more" or turn the title into its own link** — the whole card is one `<a>`; hover states use `group` on it.
- **Do not add hover lift, shadow, card background change, tag pill, or arrow motion** — only border → 0.18 alpha, title → `#8edc87`, image scale 1.03.
- **Do not animate hover on touch** — keep utilities from the framework so `@media (hover:hover)` gating is preserved (Tailwind v4's `hover:`/`group-hover:` already do this).
- **Do not use a monotonic padding scheme:** x-padding is 12 → 32 → 16 (`px-3 tablet:px-8 lg:px-4`); y is 64 (<390) → 80 (390–799) → 180 (≥800).
- **Do not center or widen the sub-paragraph**: it is left-aligned in column 2 with `max-w-[48ch]`.
- **Do not render the tag in uppercase text** — DOM text is lowercase `announcement`, uppercased by CSS only.
- **Do not add a light-theme block** for `blog-theme` — it never applies on the permanently dark site.

#### Assets needed

- No new assets: both cover images are already in `clone/public/images/` as 1200×630 crops (see mapping above); if re-fetching is ever needed use the exact Sanity URLs with `rect`, `w=1200&h=630&q=85&fit=crop&auto=format` listed in the DOM-skeleton section. No SVGs/icons in this section (the `→` is a text glyph in a span).

### Flags for merge

1. **Regime correction:** the dispatch note "768 is below `lg:` and above `tablet:`" is wrong for this site — `tablet:` is `min-width:800px`, so 768 is in the phone-only regime (1-col cards, no excerpt, 30px h2, `py-20`/`px-3`). The 800–1023 band (2-col cards, px-8, py-45) isn't one of the four extraction viewports; numbers for it are in the "Intermediate regimes" table (measured live at 800/900/1023).
2. **Excerpt is not clamped** (see Interaction model) — Typography/Components must not add an ellipsis or `line-clamp-2` effect; the brief's `…` is an abbreviation artifact. Clone's Tailwind 4.3.3 reproduces the same class order (verified), so the verbatim class string is correct.
3. **Custom utilities missing in `clone/src/app/globals.css`** (Typography/Colors agents own the final values, but layout heights depend on them): `text-headline-1` (`font-size:1.875rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)`), `tablet:text-headline-1-lg` (`2.5rem`, same lh/ls), `text-headline-3` (`1.125rem; lh var(--tw-leading,1.35)`), `text-body` (`0.875rem; lh var(--tw-leading,1.65)`), `text-body-lg` (`1.125rem; lh 1.65`), `text-label-mono` (`0.6875rem; lh var(--tw-leading,1.3); ls var(--tw-tracking,.14em)`), plus color utilities `text-fg` (`var(--text-primary)` #c9d4e4), `text-fg-secondary` and `text-fg-muted` (both resolve to rgb(147,154,166) in dark), `text-green` (#8edc87), `border-border-strong` (`--border-strong` #c9d4e42e), `decoration-fg-muted/50`, and the variables `--pl-border` (= #c9d4e41f), `--blog-card`/`--blog-cover` (= #050608). None of these exist in the clone yet (grep found no `text-headline`/`text-body` etc. anywhere in `clone/src`). Computed line-heights that must come out: h2 46.4/34.8 (`leading-[1.16]`), sub-p 30.96 (`leading-[1.72]`), h3 24.3, tag 14.3, excerpt/link 23.1.
4. **Colors:** `hover.json` confirms the hover deltas listed above; `--text-secondary` == `--text-muted` in dark, hence the "Blog →" link has no visible hover change.
5. **Global base conflict:** the clone's `@layer base { * { @apply border-border outline-ring/50 } }` would tint the keyboard focus ring green/50 instead of the source's currentColor `rgb(201,212,228)` default ring, and `border-border` is overridden here by the explicit border color classes (fine). Minor; mention to whoever owns globals.
6. **Not verified:** the exact focus-ring color the UA draws (`outline: auto 1px` computed color reads `rgb(201,212,228)`); behavior of `next/image` srcset selection in the clone (source picked `w=384` at DPR 1 @1440 because `sizes` ends `360px`) — keep `sizes` verbatim to get the same soft rendering; did not test print/`prefers-reduced-motion` (no animation exists, but the 500 ms image scale has no `motion-reduce:` guard in the source).

---

# Typography

### Typography — Blog

> Unit: `#blog` (`<section id="blog" class="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45">`), y=7396–8386 @1440 (h=990).
> Data sources: `docs/qa/sections/blog/elements.{1440,1024,768,390}.jsonl`, `custom-css.css`, `hover.json`, `dom.html`, `content.txt`, the four `shot-*-r0.png`, `docs/qa/styles.json`, `docs/qa/sections/_fonts.json`, plus isolated headless-Chromium (Playwright, Chrome 153) probes in `scratchpad/blog-typography/` (`probe.mjs`, `lines.mjs`, `base.mjs`, `plat.mjs`, `sg.mjs`): live `getComputedStyle`, per-character line-break capture, CDP `CSS.getPlatformFontsForNode`, hover diffs, compiled-stylesheet rule dump. `window.innerWidth` asserted at every viewport.
> All paths are `r0.…` element paths from the jsonl files. Text in this unit is small: 1 h2, 1 lede `<p>`, 2 cards (h3 + tag `<p>` + excerpt `<p>` each), 1 footer link with an arrow span.

#### Type Scale (exact computed values, 1440px)

Colour tokens resolve through `.blog-theme`/`:root` variables (`--text-primary`=`#c9d4e4`, `--text-secondary`=`--text-muted`=`#939aa6`, `--green`=`#8edc87`). `blog-theme` changes nothing in the (only, dark) theme; see "CSS Variables / tokens".

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| Section heading `h2` (`r0.0.0.0`) | Research notes and logs. | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px (30px <800px) | 300 (renders the **Regular 400** face, see Font Families) | 46.4px (= 1.16 x 40; 34.8px at 30px) | normal (0) | none | `rgb(201, 212, 228)` | `twkEverett` (resolved face: TWK Everett Regular). Set by global `h1,h2,h3{font-family:var(--font-display)}`, not by a class |
| Lede `p` (`r0.0.0.1.0`) | Papers, lab notebooks, features we shipped… | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` | 18px | 400 | 30.96px (= 1.72 x 18) | normal | none | `rgb(147, 154, 166)` | `Geist` (Geist-Regular) |
| Card title `h3` x2 (`r0.0.1.0.0.1.0`, `r0.0.1.0.1.1.0`) | Designing Medicine, One Binder at a Time / Introducing BIOS | `line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3` | 18px | 300 (renders Everett Regular 400) | 24.3px (= 1.35 x 18) | normal | none | `rgb(201, 212, 228)`; on card hover `rgb(142, 220, 135)` | `twkEverett` (global heading rule, no class) |
| Category tag `p` x2 (`r0.0.1.0.0.1.1`, `r0.0.1.0.1.1.1`) | announcement (DOM is lowercase; renders ANNOUNCEMENT) | `mt-2 font-mono text-label-mono uppercase text-fg-muted` | 11px | 400 | 14.3px (= 1.3 x 11) | 1.54px (= .14em x 11) | `uppercase` | `rgb(147, 154, 166)` | `Red Hat Mono` (RedHatMono-Regular) |
| Excerpt `p` x2 (`r0.0.1.0.0.1.2`, `r0.0.1.0.1.1.2`) | Announcing a pipeline that designs a… / Today we're launching BIOS, a… | `mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block` | 14px | 400 | 23.1px (= 1.65 x 14) | normal | none | `rgb(147, 154, 166)` | `Geist` (Geist-Regular) |
| Footer link `a` (`r0.0.2.0`) | Blog → | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | `Geist` for "Blog " (5 glyphs) |
| Link arrow `span` (`r0.0.2.0.0`, `aria-hidden="true"`, no class) | → (U+2192) | (none; inherits from `a`) | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | Geist stack, but the glyph is **not in Geist's latin subset** so it renders in `Geist Fallback` = Arial (ArialMT, 1 glyph, box 14.7 x 18px at 1440) |

Decoration on the footer link (computed, `r0.0.2.0`): `text-decoration-line: underline; text-decoration-style: solid; text-decoration-thickness: auto; text-underline-offset: 4px; text-decoration-color: color-mix(in oklab, #939aa6 50%, transparent)` (computed as `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` = `rgba(147, 154, 166, 0.5)`). The underline is drawn continuously under the arrow span too (propagated decoration; the span's own computed `text-decoration-line` is `none`).

Text alignment on every element: `text-align: start` (left in LTR). `-webkit-text-fill-color` equals `color` everywhere (no gradient/stroke).

**Height cross-check (1440, card 1):** card body = 20 (`p-5`) + h3 24.3 + 8 (`mt-2`) + tag 14.3 + 16 (`mt-4`) + excerpt 92.375 (4 x 23.1) + 20 = 194.97 = measured `r0.0.1.0.0.1` h 194.969. Cards 456 x 480.72.

#### Font Families

- **twkEverett** (project `font-heading` = Space Grotesk stand-in): section `h2` and both card `h3`. It comes from the **global unlayered rule `h1, h2, h3 { font-family: var(--font-display) }`** (found via `base.mjs`); none of these headings carries a font-family class in the source. **The clone must add `font-heading` to the h2 and both h3s explicitly** (Tailwind preflight only gives `h1..h6 { font-size: inherit; font-weight: inherit }`). Computed stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. CDP `getPlatformFontsForNode` confirms the h2/h3 glyphs are drawn by `TWKEverett-Regular` (custom font, 24 glyphs / 16 glyphs), not the fallback.
- **Geist** (`font-sans`, body default): lede, both excerpts, "Blog" link text. Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. CDP: `Geist-Regular`, variable face (weight range 100–900), used at 400 only here.
- **Red Hat Mono** (`font-mono`): only the two category tags. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. CDP: `RedHatMono-Regular` (face range 300–700; used at 400).
- **Arial via `Geist Fallback`**: the `→` glyph only. `Geist Fallback` = `@font-face { src: local("Arial"); ascent-override: 95.94%; descent-override: 28.16%; line-gap-override: 0%; size-adjust: 104.76% }`. Geist's primary woff2 `unicode-range` includes `U+2191, U+2193` but not `U+2192`, so the arrow falls through. Measured arrow advance 14.7px = 14px x 1.0476 x 1.0em. The clone uses `next/font` Geist (latin subset) and should fall through the same way; if the arrow looks different, hard-set it rather than change Geist.
- Other fallback faces (for reference): `twkEverett Fallback` = Arial, `ascent-override: 91.9%; descent-override: 19.2%; line-gap-override: 0%; size-adjust: 109.91%`; `Red Hat Mono Fallback` = Arial, `ascent-override: 75.64%; descent-override: 22.66%; size-adjust: 134.59%`.
- **TWK Everett has only two faces: 400 (`TWKEverett_Regular…otf`) and 700 (`TWKEverett_Bold…otf`)** (`_fonts.json`). The headings ask for `font-weight: 300`; there is no 300 face, so the browser picks Regular 400 (no synthesis: `font-synthesis: weight style small-caps` only synthesises bold when a heavier weight is requested). Measured with canvas: `"Research notes and logs."` at 40px = **484.88px at weight 300 and at 400 (identical)**, 507.36 at 700, 451.36 in Geist, 498.52 in `twkEverett Fallback`; the live h2 text range measures 484.89px. So the source visually shows Everett Regular; `font-light` is nominal only.
- **Space Grotesk stand-in check** (`sg.mjs`, Google Fonts variable 300–700): `"Research notes and logs."` at 40px = 485.8px (300 and 400 within 0.1px), at 30px = 364.3px; `"Designing Medicine, One Binder at a Time"` at 18px = 356.1px (300) / 356.8px (400); `"Introducing BIOS"` at 18px = 145.0px. These reproduce every source wrap decision (h2 wraps only at 1024 because 485.8 > 464px column; the long h3 fits at 1440 (414px) and 768 (710px), wraps to 2 lines at 1024 (275.33px) and 390 (332px)). Space Grotesk 300 is a genuinely lighter cut than Everett Regular; see Flags.
- **Font features:** none. `font-feature-settings: normal`, `font-variation-settings: normal`, `font-variant-numeric: normal`, `font-kerning: auto`, `font-optical-sizing: auto`, `text-rendering: auto`, `hyphens: manual`, `word-spacing: normal`, `text-indent: 0`. `<html>` has class `antialiased` → `-webkit-font-smoothing: antialiased` (+ `-moz-osx-font-smoothing: grayscale`); the clone's `layout.tsx` already applies `antialiased`.

#### CSS Variables / tokens

**The type utilities here are hand-authored (not Tailwind theme scales and not in `styles.json`'s `--text-*`)**. Exact compiled rules (`@layer utilities`, dumped from the live stylesheet in `probe.mjs`; rem at 16px root):

| Utility | Resolved CSS |
|---|---|
| `text-headline-1` | `font-size: 1.875rem (30px); line-height: var(--tw-leading, 1.1); letter-spacing: var(--tw-tracking, -.02em)` |
| `tablet:text-headline-1` | same as above inside `@media (min-width: 800px)` |
| `tablet:text-headline-1-lg` | `@media (min-width: 800px) { font-size: 2.5rem (40px); line-height: var(--tw-leading, 1.1); letter-spacing: var(--tw-tracking, -.02em) }` (the un-prefixed `.text-headline-1-lg` is not emitted in this build) |
| `text-headline-3` and `tablet:text-headline-3` | `font-size: 1.125rem (18px); line-height: var(--tw-leading, 1.35)` (no letter-spacing) |
| `text-body-lg` | `font-size: 1.125rem (18px); line-height: var(--tw-leading, 1.65)` |
| `text-body` | `font-size: 0.875rem (14px); line-height: var(--tw-leading, 1.65)` |
| `text-label-mono` | `font-size: 0.6875rem (11px); line-height: var(--tw-leading, 1.3); letter-spacing: var(--tw-tracking, .14em)` |
| `leading-[1.16]` | `--tw-leading: 1.16; line-height: 1.16` (overrides the 1.1 default via the `--tw-leading` var: 40px -> 46.4px, 30px -> 34.8px) |
| `leading-[1.72]` | `--tw-leading: 1.72; line-height: 1.72` (18px -> 30.96px, overrides body-lg's 1.65) |
| `tracking-normal` | `--tw-tracking: var(--tracking-normal); letter-spacing: var(--tracking-normal)`, `--tracking-normal: 0em`. This **cancels the -0.02em (-0.8px / -0.6px) that `text-headline-1*` would otherwise apply** — the blog h2 has letter-spacing 0, unlike the how-it-works h2 (-0.8px) |
| `font-light` | `font-weight: var(--font-weight-light)` = 300 |
| `text-balance` / `text-pretty` | `text-wrap: balance` / `text-wrap: pretty` |
| `max-w-[48ch]` | `max-width: 48ch` = 572.832px at 18px Geist (1ch = 11.934px) |
| `uppercase` | `text-transform: uppercase` |
| `underline-offset-4` | `text-underline-offset: 4px` |
| `decoration-fg-muted/50` | `text-decoration-color: color-mix(in oklab, var(--text-muted) 50%, transparent)` |
| `hover:decoration-fg-secondary` | `text-decoration-color: var(--text-secondary)` (inside `@media (hover: hover)`) |
| `hover:text-fg-secondary` | `color: var(--text-secondary)` (inside `@media (hover: hover)`) |
| `group-hover:text-green` | `color: var(--green)` (`:is(:where(.group):hover *)`, inside `@media (hover: hover)`) |
| `text-fg` / `text-fg-secondary` / `text-fg-muted` | `color: var(--text-primary)` / `var(--text-secondary)` / `var(--text-muted)` |
| `font-mono` | `font-family: var(--bios-font-mono)` |
| `line-clamp-2`, `tablet:line-clamp-2` | `-webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; overflow: hidden` |
| `transition-colors` (Tailwind default) | `transition-property: color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to; duration 0.15s; timing cubic-bezier(0.4, 0, 0.2, 1)` |

Font variables: `--bios-font-sans` = `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono` = `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`; `--bios-font-display` = `--font-display` = `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--font-twk-everett` = `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif` (defined, not used by this unit); `--font-weight-light: 300`; `--default-font-family` = the sans stack. Base: `body { background: var(--bg); color: var(--text-primary); font-family: var(--font-sans) }`.

`.blog-theme` scope (`custom-css.css`) — colour only, **no typography rules**:
- Base (dark, the only theme the site runs; `<html data-theme="dark">`): `.blog-theme { --blog-card: var(--bg); --blog-cover: var(--bg); --blog-cover-muted: var(--bg); --blog-pill-bg: var(--bios-color-fg); --blog-pill-fg: var(--bios-color-ink) }`. Resolved on `#blog`: `--bg #050608`, `--text-primary #c9d4e4`, `--text-secondary #939aa6`, `--text-muted #939aa6`, `--green #8edc87`, `--pl-border #c9d4e41f`, `--border-strong #c9d4e42e`, `--blog-card #050608`, `--blog-cover #050608`, `--blog-pill-bg #c9d4e4`, `--blog-pill-fg #050608`.
- `[data-theme="light"] .blog-theme` would remap `--text-primary #1a1812`, `--text-secondary #57544c`, `--text-muted #87837a`, `--green #1f9e12`, `--bg #f3f1ea`, `--blog-card #fbfaf5`, `--blog-cover #ece9df`, etc. Not reachable in the source (`data-theme` is `dark`; `docs/qa/sections/README.md` says there is no toggle), so **do not implement it**.
- `--blog-pill-bg`/`--blog-pill-fg` (and `bg-[var(--blog-pill-bg)]`, `text-[var(--blog-pill-fg)]`, `--blog-cover-muted`) are compiled utilities but **unused** by the current DOM: the category "tag" is plain mono text, not a pill.

#### Responsive Type Changes

Only one type breakpoint matters, `tablet:` = `min-width: 800px`. There is no `phone:` or `lg:` type step on any element here. 1024 behaves like 1440 (both >= 800), 768 like 390 (both < 800).

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| h2 `r0.0.0.0` | 40px / 300 / 46.4px / ls normal; 1 line, box 672 x 46.39 | 40px / 300 / 46.4px / normal; **2 lines** (`text-balance`), box 464 x 92.78 | 30px / 300 / 34.8px / normal; 1 line, box 744 x 34.8 | 30px / 300 / 34.8px / normal; 1 line, box 366 x 34.8 (text 364px wide; nearly full) |
| Cause | `tablet:text-headline-1-lg` (40px) + `leading-[1.16]` + `tracking-normal` | same | base `text-headline-1` (30px) + same overrides | same as 768 |
| lede `r0.0.0.1.0` | 18px / 400 / 30.96px; box 572.83 x 61.91 (2 lines) | 18px / 30.96px; box 464 x 61.91 (2 lines) | 18px / 30.96px; box 572.83 x 61.91 (2 lines) | 18px / 30.96px; box 366 x 61.91 (2 lines) |
| Cause | `text-body-lg leading-[1.72]`; never changes. `max-w-[48ch]` (572.83px) caps it at 1440/768; column is narrower than the cap at 1024 (464) and 390 (366) | | | |
| h3 `r0.0.1.0.*.1.0` | 18px / 300 / 24.3px / normal; card A 1 line, box 414 x 24.3 | 18px / 24.3px; card A **2 lines** (48.59), card B 1 line; box 275.33 wide | 18px / 24.3px; 1 line each, box 710 wide | 18px / 24.3px; card A **2 lines** (48.59), card B 1 line; box 332 wide |
| Cause | `text-headline-3` and `tablet:text-headline-3` are the same value; nothing changes with width, only the column width does | | | |
| tag `p` | 11px / 400 / 14.3px / 1.54px / uppercase | identical | identical | identical |
| excerpt `p` | 14px / 400 / 23.1px, **4 lines** (92.375px) in both cards, box 414 wide | 14px / 23.1px, card A **6 lines** (138.56px), card B **5 lines** (115.47px); box 275.33 wide | `display: none` | `display: none` |
| Cause | `hidden` -> `tablet:block` at >= 800px | | `hidden` below 800px | |
| "Blog" link | 14px / 400 / 23.1px, box 47.41 x 23.09, right-aligned | identical | identical | identical |

**Measured wrap map (per-character line-break capture; a trailing space belongs to the line before the break).** Reproduce these breaks; a Space Grotesk h2/h3 preserves them (see Font Families).

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| h2 | `Research notes and logs.` | `Research` / `notes and logs.` | `Research notes and logs.` | `Research notes and logs.` |
| lede | `Papers, lab notebooks, features we shipped, and the things that` / `didn't work.` | `Papers, lab notebooks, features we shipped, and the` / `things that didn't work.` | `Papers, lab notebooks, features we shipped, and the things that` / `didn't work.` | `Papers, lab notebooks, features we shipped,` / `and the things that didn't work.` |
| h3 A | 1 line | `Designing Medicine, One` / `Binder at a Time` | 1 line | `Designing Medicine, One Binder at a` / `Time` |
| h3 B | 1 line | 1 line | 1 line | 1 line |
| excerpt A | `Announcing a pipeline that designs a therapeutic peptide binder` / `in under an hour for under $7, and the autonomous robotic lab` / `that synthesizes and validates those designs, closing the loop` / `between idea and experiment.` | `Announcing a pipeline that designs a` / `therapeutic peptide binder in under an` / `hour for under $7, and the autonomous` / `robotic lab that synthesizes and validates` / `those designs, closing the loop between` / `idea and experiment.` | hidden | hidden |
| excerpt B | `Today we're launching BIOS, a powerful AI Scientist. BIOS` / `coordinates specialized subagents for literature search and data` / `analysis, planning and executing multi-step research workflows` / `while you steer.` | `Today we're launching BIOS, a powerful AI` / `Scientist. BIOS coordinates specialized` / `subagents for literature search and data` / `analysis, planning and executing multi-` / `step research workflows while you steer.` | hidden | hidden |

The 1024 excerpt B break `multi-` / `step` is the browser breaking at the hyphen in "multi-step" (`hyphens: manual`, no `&shy;`); it happens naturally at that width in Geist.

#### Text Treatments

- **text-transform:** only the category tag: `uppercase` on lowercase DOM text `announcement` (renders `ANNOUNCEMENT`; `innerText` returns `ANNOUNCEMENT`, `textContent` returns `announcement`). Letter-spacing 1.54px (.14em) applies on top. Everything else `none`.
- **text-wrap:** h2 `balance` (only visible at 1024 where it yields `Research` / `notes and logs.` instead of a greedy `Research notes and` / `logs.`); lede `pretty`; everything else default `wrap`; footer link `nowrap` (`whitespace-nowrap`).
- **max-width in ch:** lede `max-w-[48ch]` = 572.832px (Geist 18px). Only relevant at >= 768 up to 1440 where the column is wider than that.
- **Line clamp — important, measured, and different from what the classes suggest:**
  - Card **titles** (`line-clamp-2`): effective (`-webkit-line-clamp: 2`, `overflow: hidden`, Chrome reports `display: flow-root`). No title in the data ever needs more than 2 lines (worst case: 2 lines at 1024 and 390), so **no ellipsis is ever rendered**.
  - Card **excerpts** (`tablet:line-clamp-2 tablet:block`): **NOT clamped.** In the compiled CSS `tablet:block` (`display:block`) comes after `tablet:line-clamp-2` (`display:-webkit-box`) and wins, and `-webkit-line-clamp` only works with `-webkit-box`/`flow-root`. Proof: computed `display: block` with `-webkit-line-clamp: 2`, and the boxes are 92.375px (4 lines) at 1440 and 138.56/115.47px (6/5 lines) at 1024; a control element with the same text at `display:block` also measures 92.375px, whereas `display:-webkit-box` would give 46.19px (2 lines). `overflow: hidden` stays but has no effect.
  - **The `…` in the unit brief is not in the DOM or the render.** `dom.html`, `content.txt`, and screenshots at 1440/1024 all show the full excerpts ending "…closing the loop between idea and experiment." / "…while you steer." with no ellipsis. The clone must render the full text unclamped (4 lines at 1440, 6/5 at 1024). If the clone's Tailwind orders `line-clamp-2` after `block`, it *would* clamp; verify the excerpt is 92.4px tall at 1440, and if not, drop `tablet:line-clamp-2`.
- **Text decoration:** only the footer link (underline, offset 4px, colour at 50% opacity, thickness auto). No gradient text, `background-clip: text`, `text-shadow`, `-webkit-text-stroke`, blinking cursor, tabular numerals, drop caps, or `::first-line`/`::first-letter`/`::before`/`::after` generated content on any text element (checked).
- **Hover typography** (`(hover: hover)` only, all `transition: 0.15s cubic-bezier(0.4, 0, 0.2, 1)` on colour properties):
  - Card `a` hover: h3 `color` `rgb(201, 212, 228)` -> `rgb(142, 220, 135)` (`group-hover:text-green`, `transition-colors` on the h3). Card border `rgba(201, 212, 228, 0.12)` -> `rgba(201, 212, 228, 0.18)` (`hover:border-border-strong`). Tag, excerpt: no change (confirmed). Weight/size/letter-spacing never change. (Image zoom `group-hover:scale-[1.03]`, 500ms, is the layout/components agent's.)
  - "Blog →" hover (`hover.json` says "no visible computed-style change" because it does not diff decoration colour; measured with Playwright): `color` stays `rgb(147, 154, 166)` (`--text-secondary` equals `--text-muted`); **`text-decoration-color` goes from `rgba(147, 154, 166, 0.5)` to `rgb(147, 154, 166)`** (opaque). 0.15s cubic-bezier(0.4, 0, 0.2, 1).
- **Reveal-on-scroll:** no animation on any text (`anims.json`: no running animations, no keyframes); text is fully opaque (`opacity: 1`) at rest.

#### Verbatim text inventory

DOM order. No `sr-only` text, no `aria-label`, no `title`, no tooltips in this unit. Both `<img>` have `alt=""` (decorative; images are the layout/components agent's). Apostrophes are straight `'` (U+0027). `<html lang="en">`.

| # | Path | Element | Text (verbatim) | Notes |
|---|---|---|---|---|
| 1 | `r0.0.0.0` | `h2` | `Research notes and logs.` | |
| 2 | `r0.0.0.1.0` | `p` | `Papers, lab notebooks, features we shipped, and the things that didn't work.` | |
| 3 | `r0.0.1.0.0` | `a` card 1 | (no own text) | `href="/blog/designing-medicine-one-binder-at-a-time"`; no aria-label, accessible name from its contents |
| 3a | `r0.0.1.0.0.0.0` | `img` | (alt) `` (empty) | `alt=""` |
| 3b | `r0.0.1.0.0.1.0` | `h3` | `Designing Medicine, One Binder at a Time` | |
| 3c | `r0.0.1.0.0.1.1` | `p` (tag) | `announcement` | DOM lowercase; CSS `uppercase` renders `ANNOUNCEMENT` |
| 3d | `r0.0.1.0.0.1.2` | `p` (excerpt) | `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.` | full text, unclamped; `hidden` below 800px |
| 4 | `r0.0.1.0.1` | `a` card 2 | (no own text) | `href="/blog/introducing-bios"` |
| 4a | `r0.0.1.0.1.0.0` | `img` | (alt) `` (empty) | `alt=""` |
| 4b | `r0.0.1.0.1.1.0` | `h3` | `Introducing BIOS` | |
| 4c | `r0.0.1.0.1.1.1` | `p` (tag) | `announcement` | renders `ANNOUNCEMENT` |
| 4d | `r0.0.1.0.1.1.2` | `p` (excerpt) | `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.` | full text, unclamped; `hidden` below 800px |
| 5 | `r0.0.2.0` | `a` | `Blog ` + `<span aria-hidden="true">→</span>` (`textContent` = `Blog →`) | `href="/blog"`. JSX: `Blog <span aria-hidden="true">→</span>` (one space between the word and the span) |
| 5a | `r0.0.2.0.0` | `span` | `→` (U+2192) | `aria-hidden="true"`, no class |

Hrefs, verbatim: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog`. (Routes that do not exist in the clone map to `https://ai.bio.xyz/…` at build time.)

Recommended DOM shape for the text nodes (matches the source; the clone will need the token utilities or their arbitrary-value equivalents, see Flags):

```tsx
<h2 className="text-balance font-heading text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Research notes and logs.</h2>
<p className="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Papers, lab notebooks, features we shipped, and the things that didn't work.</p>
<h3 className="line-clamp-2 font-heading text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3">…</h3>
<p className="mt-2 font-mono text-label-mono uppercase text-fg-muted">announcement</p>
<p className="mt-4 hidden text-body text-fg-secondary tablet:block">…</p>   {/* tablet:line-clamp-2 is a no-op in the source; omit it */}
```

### Flags for merge

1. **Clone lacks the source's type utilities and colour aliases.** `clone/src/app/globals.css` defines none of `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`. Either add them as `@utility` blocks with the exact CSS in "CSS Variables / tokens" (keep the `var(--tw-leading, …)` / `var(--tw-tracking, …)` indirection so `leading-[1.16]`/`tracking-normal` still win), or translate: `text-headline-1` = `text-[30px] leading-[1.1] tracking-[-0.02em]`; `tablet:text-headline-1-lg` = `tablet:text-[40px]`; `text-headline-3` = `text-[18px] leading-[1.35]`; `text-body` = `text-[14px] leading-[1.65]`; `text-body-lg` = `text-[18px] leading-[1.65]`; `text-label-mono` = `text-[11px] leading-[1.3] tracking-[0.14em]`; `text-fg` -> `text-bios-fg`; `text-fg-secondary`/`text-fg-muted` -> `text-bios-muted` (both `#939aa6`); `group-hover:text-green` -> `group-hover:text-bios-green`; `hover:border-border-strong` -> `hover:border-bios-border-strong` (`#c9d4e42e`); `--pl-border` = `#c9d4e41f` = `bios-border`. Note the h2's `tracking-normal` must survive (letter-spacing 0, not -0.8px).
2. **`font-heading` must be added explicitly** to the h2 and both h3s (source gets Everett from a global `h1,h2,h3` rule, not a class). Same applies to any other section that leans on that global rule (worth grepping other units' `h1/h2/h3` for a missing font-family class).
3. **Weight decision for the Space Grotesk stand-in (cross-section):** source `font-light` (300) actually renders TWK Everett **Regular** (no 300 face exists; measured identical widths). `next/font` Space Grotesk is a variable 300–700 font, so `font-light` renders a truly lighter cut than the source. Built sections (how-it-works) currently use `font-light` + `font-heading`. Widths match either way (485.8 vs 484.9px), so wrapping is unaffected; only stroke weight differs. Pick one convention globally: `font-light` for consistency with built sections, or `font-normal` (400) for closest visual match to Everett Regular. I recommend 400 if fidelity is the priority.
4. **Excerpts are not clamped in the source** (CSS cascade quirk) and the brief's `…` is a truncation artefact of the brief, not the site. The clone must render full text; card heights depend on it (cards 480.72px at 1440, 464.53px at 1024). This affects the layout agent's heights: at 1024 card A body has a 2-line title and 6-line excerpt, card B 1-line title and 5-line excerpt (grid stretch equalises to 464.53px). Do not add `line-clamp` to excerpts.
5. **Tag text is lowercase in the DOM** (`announcement`) with `uppercase`; don't store `ANNOUNCEMENT` in the data unless `uppercase` is also kept (both work visually; lowercase matches the source's `textContent`).
6. **Hover diff gap:** `hover.json` reports no change for the "Blog →" link, but the underline colour animates `rgba(147,154,166,.5)` -> `rgb(147,154,166)` (text colour is identical because `--text-secondary` = `--text-muted`). Components agent should include that.
7. **Arrow glyph** renders in Arial (Geist Fallback) at 14.7px wide because U+2192 is outside Geist's latin unicode-range; keep it as a text `→` in a span with `aria-hidden="true"` (not an SVG) to match.
8. **Light theme scope** (`[data-theme="light"] .blog-theme`) exists in `custom-css.css` but is unreachable; `blog-theme` has no visible effect in the dark theme (`--blog-card`/`--blog-cover` both resolve to `#050608`, the section background). Colours agent: confirm `bg-[var(--blog-card)]` = `rgb(5, 6, 8)` (measured on the card `a` and on the cover wrapper).
9. **Not verified:** keyboard focus-visible styling of the card/link anchors (no focus utilities in the class strings; browser default ring assumed); behaviour in non-Chromium engines for the unclamped-excerpt cascade (`-webkit-line-clamp` on `display:block` is Chromium-specific; measured in Chrome 153 only). Line-break map was measured with the real Everett/Geist/Red Hat Mono faces loaded; with Space Grotesk the h2/h3 breaks were checked by width arithmetic (canvas `measureText`), not by rendering the clone.

---

# Colors

### Colors — Blog

Unit `#blog` on https://ai.bio.xyz/ ("Research notes and logs." + 2 post cards + "Blog →" link).
Sources: `docs/qa/sections/blog/elements.{1440,1024,768,390}.jsonl`, `hover.json`, `custom-css.css`, `dom.html`, `anims.json`,
`docs/qa/styles.json`, plus my own isolated-Playwright probes (1440×900, `window.innerWidth` asserted = 1440; scripts in
`scratchpad/blog-colors/probe*.mjs`) for things the static dump does not carry: compiled utility rules (`.text-fg { color: var(--text-primary) }` …),
`text-decoration-color`, individual `scale` property, focus ring, `prefers-color-scheme` emulation, pseudo-element/effect sweep, pre-scroll state.

**Headline result:** this section is *colour-plain*. Everything is one of five flat values — `#050608` surface, `#c9d4e4` text,
`#939aa6` secondary text, `#c9d4e41f` hairline (→ `#c9d4e42e` on hover), `#8edc87` hover accent. **No gradients, no shadows, no filters, no
backdrop-blur, no blend modes, no overlays on the cover images, no pseudo-elements, no canvas/SVG/Lottie, no opacity < 1.**
The `blog-theme` scope re-maps nothing visible in the (only-ever-active) dark theme — see "CSS Custom Properties".

#### Palette

Computed values are from `elements.1440.jsonl` (`s.color`, `s.backgroundColor`, `s.borderTop…`) and confirmed by probe. Section-root `#blog` (r0) has **no**
`backgroundColor` (transparent); the page's `<body>` paints `rgb(5, 6, 8)` behind it (ancestor chain: `SECTION#blog` transparent → `MAIN` transparent → `BODY` `rgb(5, 6, 8)`).

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page surface behind the section | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--color-bios-ink`) — already applied to `<body>` by `@layer base` | `<body>` (section r0 itself is transparent) |
| Card surface | `#050608` = `rgb(5, 6, 8)` (source class `bg-[var(--blog-card)]` → `--blog-card: var(--bg)` → `#050608`) | `bg-bios-ink` | r0.0.1.0.0, r0.0.1.0.1 (the two `<a>` cards) |
| Cover "placeholder" surface (visible until the lazy `<img>` decodes; no fade-in) | `#050608` = `rgb(5, 6, 8)` (source `bg-[var(--blog-cover)]` → `--blog-cover: var(--bg)`) | `bg-bios-ink` | r0.0.1.0.0.0, r0.0.1.0.1.0 (the `aspect-[2/1] tablet:aspect-[8/5]` wrapper divs) |
| Primary text (h2 + card titles) | `#c9d4e4` = `rgb(201, 212, 228)` (source `text-fg` → `var(--text-primary)`) | `text-bios-fg` (`--color-bios-fg`) | h2 r0.0.0.0 ("Research notes and logs."); h3 r0.0.1.0.0.1.0, r0.0.1.0.1.1.0 (rest state) |
| Secondary text (sub-paragraph, excerpts) | `#939aa6` = `rgb(147, 154, 166)` (source `text-fg-secondary` → `var(--text-secondary)`) | `text-bios-muted` (`--color-bios-muted`) | sub `<p>` r0.0.0.1.0; excerpts r0.0.1.0.0.1.2, r0.0.1.0.1.1.2 |
| Category tag text ("ANNOUNCEMENT") | `#939aa6` = `rgb(147, 154, 166)` (source `text-fg-muted` → `var(--text-muted)`; same hex as secondary) | `text-bios-muted` | r0.0.1.0.0.1.1, r0.0.1.0.1.1.1 |
| "Blog →" link text + arrow | `#939aa6` = `rgb(147, 154, 166)` (source `text-fg-muted`; `hover:text-fg-secondary` is the *same* hex → no text change) | `text-bios-muted` | a r0.0.2.0, span r0.0.2.0.0 (arrow `→` inherits) |
| "Blog →" underline, rest | `color-mix(in oklab, #939aa6 50%, transparent)` — computed `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` ≡ **`rgba(147, 154, 166, 0.5)`** (source `decoration-fg-muted/50`) | `decoration-bios-muted/50` (Tailwind v4 emits the same color-mix) | r0.0.2.0 |
| "Blog →" underline, hover | `#939aa6` = `rgb(147, 154, 166)` full alpha (source `hover:decoration-fg-secondary`) | `hover:decoration-bios-muted` | r0.0.2.0 |
| Card border (all 4 sides) | `#c9d4e41f` = `rgba(201, 212, 228, 0.12)` (source `border-[color:var(--pl-border)]` → `--pl-border: #c9d4e41f`; 0x1f/255 = 0.1216) | `border-bios-border` (`--color-bios-border: #c9d4e41f`) — exact match. `--pl-border` itself is **NEW** (not registered) | r0.0.1.0.0, r0.0.1.0.1 |
| Cover divider (`border-b`, 1px, under the image) | `#c9d4e41f` = `rgba(201, 212, 228, 0.12)` (same `--pl-border`) | `border-bios-border` | r0.0.1.0.0.0, r0.0.1.0.1.0 |
| Card border, hover | `#c9d4e42e` = `rgba(201, 212, 228, 0.18)` (source `hover:border-border-strong` → `var(--border-strong)`; 0x2e/255 = 0.1804) | `hover:border-bios-border-strong` (`--color-bios-border-strong: #c9d4e42e`) | r0.0.1.0.0, r0.0.1.0.1 |
| Card-title hover accent | `#8edc87` = `rgb(142, 220, 135)` (source `group-hover:text-green` → `var(--green)`) | `group-hover:text-bios-green` (`--color-bios-green: #8edc87`) | h3 r0.0.1.0.0.1.0, r0.0.1.0.1.1.0 |
| Image `color` (inline `color:transparent`, next/image boilerplate) | `transparent` | n/a — inherited from `next/image` inline style; irrelevant visually | img r0.0.1.0.0.0.0, r0.0.1.0.1.0.0 |

**Class-porting warning.** The source colour utilities `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`,
`decoration-fg-muted/50`, `hover:decoration-fg-secondary`, `bg-[var(--blog-card)]`, `bg-[var(--blog-cover)]`, `border-[color:var(--pl-border)]` are **not defined
in `clone/src/app/globals.css`** (it only has `--color-bios-*` + shadcn aliases). These classes cannot be pasted verbatim — translate as in the
column above. (`border-border` *does* exist in the clone via shadcn `--color-border: var(--border)` = `#c9d4e41f`, but there is no `border-border-strong`.)
Compiled source rules (probe): `.text-fg{color:var(--text-primary)}`, `.text-fg-secondary{color:var(--text-secondary)}`, `.text-fg-muted{color:var(--text-muted)}`,
`.text-green{color:var(--green)}`, `.border-border-strong{border-color:var(--border-strong)}`, `.decoration-fg-muted/50{text-decoration-color:color-mix(in oklab,var(--text-muted) 50%,transparent)}`.

Same values at 1024 / 768 / 390: `color` keys in `elements.{1024,768,390}.jsonl` are identical to 1440 for every path (h2 `rgb(201, 212, 228)`, all `<p>`/link/arrow `rgb(147, 154, 166)`),
and the class strings contain no width-conditional colour variants (only layout/type variants). At 768/390 the excerpt `<p>` is `display:none` (`hidden tablet:block`) — colour irrelevant there.

#### Backgrounds

- **Section (`#blog`, r0):** no background — transparent over `<body>` `#050608`. No `background-image`, no gradient, no mesh/noise, no blend mode
  (probe over `#blog` + all descendants: `backgroundImage: none` everywhere; `custom-css.css` defines no background rules for `.blog-theme`).
- **Card (`<a>`):** solid `#050608` (`rgb(5, 6, 8)`) — visually identical to the page, so the card reads as an outlined box only because of its 1px `rgba(201,212,228,0.12)` border.
- **Cover wrapper:** solid `#050608` beneath the photo. It is only ever visible pre-load (lazy img; verified `img.complete=false, naturalWidth=0` until scrolled into view, then it appears with **no opacity/fade transition** — computed `opacity: 1` before, during and after).
- **Cover images** (`<img>`, `object-cover`, absolutely fills the padded box 454×282.75 @1440): real photos, **no overlay/scrim/gradient on top** (no sibling/child/pseudo layer exists — `dom.html` shows the wrapper `<div>` contains only the `<img>`). Local copies in `clone/public/images/`:
  - Card 1 (`/blog/designing-medicine-one-binder-at-a-time`): `7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` — file is actually **1200×630** px (already the Sanity `rect=0,33,1600,840&w=1200&h=630` crop; the `1600x905` in the name is the original asset). Sampled tones after cover-fit to 454×283: overall `#435241`, top 12% strip `#d4e0de` (pale blue-white sky), bottom 12% `#050d09`, centre `#2f3c1c`.
  - Card 2 (`/blog/introducing-bios`): `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` — also **1200×630**. Overall `#474e41`, top strip `#485347`, bottom strip `#2e3429`, centre `#707e69`.
  (Sample numbers are a sanity check for the builder — Lanczos-resized averages from the local files via PIL, not from the live DOM.)
- **Stacking order (bottom → top), per card:** `<body>` `#050608` → card `<a>` `#050608` + 1px border → cover wrapper `#050608` (+1px bottom hairline) → `<img>` photo. Nothing above the photo.

#### Borders, Shadows, Effects

| Element (path) | Property | Value |
|---|---|---|
| Card `<a>` (r0.0.1.0.0, r0.0.1.0.1) | `border` | `1px solid rgba(201, 212, 228, 0.12)` all four sides (`#c9d4e41f`) |
| Card `<a>` | `border-radius` | `6px` (`rounded-[6px]`) — not a colour, listed for completeness; `overflow: hidden` clips the photo to it |
| Cover wrapper (r0.0.1.0.x.0) | `border-bottom` | `1px solid rgba(201, 212, 228, 0.12)`; other sides none (does **not** change on card hover — probe: stays `0.12` while card border goes `0.18`) |
| Text underline (r0.0.2.0) | `text-decoration` | `underline`, thickness `auto`, `text-underline-offset: 4px`, colour per Palette |
| All elements | `box-shadow` | `none` (probe over every node in `#blog`) |
| All elements | `filter` / `backdrop-filter` | `none` / `none` — **no blur anywhere in this unit** |
| All elements | `mix-blend-mode` | `normal` |
| All elements | `opacity` | `1` (no element < 1; `opacity` key absent from every viewport's element dump) |
| All elements | `text-shadow` | `none` |
| All elements | `::before` / `::after` | none generated (`before`/`after` absent in all records; probe found zero pseudo-elements with `content`) |
| Translucent layers (alpha < 1) | — | Only: card/divider border `rgba(201,212,228,0.12)` → hover `0.18`, and the underline `rgba(147,154,166,0.5)` |
| Outline (rest) | `outline` | `none` (computed shows `rgb(201, 212, 228) none 3px` = UA default `currentColor`, style none — no ring) |

#### Interactive state colors

`hover.json` (2 entries), extended by my probe (mid-transition sampled at ~80 ms, settled at 900 ms):

| Trigger → element | Property | From → To | Transition |
|---|---|---|---|
| Hover **card** `<a>` (r0.0.1.0.0 / r0.0.1.0.1) | `border-color` (4 sides) | `rgba(201, 212, 228, 0.12)` → `rgba(201, 212, 228, 0.18)` (`#c9d4e41f` → `#c9d4e42e`) | `transition-colors`: `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` **0.15s `cubic-bezier(0.4, 0, 0.2, 1)`** (mid-sample @~80ms: `0.133` ✔) |
| Hover card → its **h3** (`group-hover:text-green`) | `color` (and same-valued border/outline/text-decoration colours) | `rgb(201, 212, 228)` → `rgb(142, 220, 135)` (`#c9d4e4` → `#8edc87`) | `transition-colors` 0.15s `cubic-bezier(0.4, 0, 0.2, 1)` (mid-sample: `rgb(191, 213, 212)`) |
| Hover card → **cover `<img>`** (`group-hover:scale-[1.03]`) | `scale` (individual CSS property; computed `transform` stays `none`) | `none` → `1.03` | `transition-transform duration-500`: `transform, translate, scale, rotate` **0.5s `cubic-bezier(0.4, 0, 0.2, 1)`**. Zoom is clipped by the wrapper's `overflow-hidden`. Colour/filter of the image: no change. |
| Hover card → tag `<p>` (`text-fg-muted`), excerpt `<p>` (`text-fg-secondary`), cover divider, card background | — | **no change** (`#939aa6` stays, divider stays `0.12`, bg stays `#050608`) | — |
| Hover **"Blog →"** `<a>` (r0.0.2.0) | `text-decoration-color` | `rgba(147, 154, 166, 0.5)` (`oklab(0.684402 -0.00289336 -0.0191464 / 0.5)`) → `rgb(147, 154, 166)` | `transition-colors` 0.15s `cubic-bezier(0.4, 0, 0.2, 1)` |
| Hover "Blog →" | `color` | `rgb(147, 154, 166)` → `rgb(147, 154, 166)` — **no change** (`hover:text-fg-secondary` and `text-fg-muted` resolve to the same `#939aa6`). Note `hover.json` reports the link as "NO visible computed-style change" because its differ ignores `text-decoration-color`; the underline *does* brighten (probe). | — |
| Focus (keyboard `:focus-visible`) on card / on "Blog" link | outline | **No custom focus style** in the section, `blog-theme`, or `custom-css.css`. Browser-default ring: `outline: auto 1px`, `outline-offset: 1px`; computed colour `rgb(193, 210, 233)` on the card (kbd), `rgb(147, 154, 166)` on the link. No `box-shadow`/border change on focus. | none |
| Active (mouse-down) on card | — | no change (border, title, bg all as rest) | — |
| `::selection` | — | no custom selection colours (computed transparent/unset) | — |
| Tap highlight | `-webkit-tap-highlight-color` | `rgba(0, 0, 0, 0)` | — |

Hover language of this section: **border-brightening + green title + slow image zoom** (colour-based, plus `scale`; no `filter`).
The whole card is one `<a>` (group), so the h3 turns green and the image zooms whenever the pointer is anywhere over the card. Both cards behave identically (second card probed: border `0.18`, h3 `rgb(142, 220, 135)`, scale `1.03`).

#### Canvas / SVG / Lottie colors

None. `svgs/` is empty, 0 `<canvas>`, 0 `<svg>`, `anims.json` = `{"animationNamesUsed": [], "running": [], "keyframes": []}`. The only glyph is the `→` (U+2192) in
`<span aria-hidden="true">` r0.0.2.0.0, a text character in Geist coloured `#939aa6` by inheritance (not an icon).

#### CSS Custom Properties

`custom-css.css` (whole file, verbatim rules):
```
.blog-theme { --blog-card: var(--bg); --blog-cover: var(--bg); --blog-cover-muted: var(--bg); --blog-pill-bg: var(--bios-color-fg); --blog-pill-fg: var(--bios-color-ink); }
[data-theme="light"] .blog-theme { --bg: #f3f1ea; --hover: #e7e4da; --active: #dcd8cc; --border-subtle: #d9d5c8; --border-default: #d2cdbe; --border-strong: #c4beac; --text-primary: #1a1812; --text-secondary: #57544c; --text-muted: #87837a; --green: #1f9e12; --green-deep: #1f9e12; --blog-card: #fbfaf5; --blog-cover: #ece9df; --blog-cover-muted: #f0ede3; --blog-pill-bg: #1a1812; --blog-pill-fg: #f3f1ea; }
```
Resolved on `#blog` (probe, `getComputedStyle(#blog).getPropertyValue`):

| Property | Resolved value | Read by this unit? | Registered in clone `globals.css`? |
|---|---|---|---|
| `--bg` | `#050608` | yes, via `--blog-card`/`--blog-cover` | **No** (equivalent: `--color-bios-ink`) |
| `--blog-card` | `#050608` | yes — card `bg-[var(--blog-card)]` | **No** → use `bg-bios-ink` |
| `--blog-cover` | `#050608` | yes — cover wrapper `bg-[var(--blog-cover)]` | **No** → use `bg-bios-ink` |
| `--blog-cover-muted` | `#050608` | **no** — defined, referenced by nothing in the DOM | No (skip) |
| `--blog-pill-bg` | `#c9d4e4` (`var(--bios-color-fg)`) | **no** — there is no pill; the tag is bare text (`p`, no background/padding/border) | No (skip) |
| `--blog-pill-fg` | `#050608` (`var(--bios-color-ink)`) | **no** | No (skip) |
| `--pl-border` | `#c9d4e41f` | yes — card border + cover divider | **No** → use `border-bios-border` (same hex) |
| `--border-strong` | `#c9d4e42e` | yes — `hover:border-border-strong` | **No** → `hover:border-bios-border-strong` |
| `--text-primary` | `#c9d4e4` | yes — `text-fg` (h2, h3) | **No** → `text-bios-fg` |
| `--text-secondary` | `#939aa6` | yes — `text-fg-secondary` (sub, excerpts, link hover) | **No** → `text-bios-muted` |
| `--text-muted` | `#939aa6` | yes — `text-fg-muted` (tag, link, underline) | **No** → `text-bios-muted` |
| `--green` | `#8edc87` | yes — `group-hover:text-green` | **No** → `text-bios-green` (`--color-bios-green: #8edc87` ✔) |
| `--hover` / `--active` / `--border-subtle` / `--border-default` / `--green-deep` | `#22252b` / `#2a2e36` / `#c9d4e414` / `#c9d4e41f` / `#8fd63c` | no (only re-declared in the dead light block) | n/a |
| `--bios-color-fg` / `--bios-color-ink` | `#c9d4e4` / `#050608` | only inside the unused `--blog-pill-*` | n/a (`--color-bios-fg`/`-ink` exist) |

Recommended Phase-4 approach: **do not port any of these variables**; write the section with the bios utilities from the Palette table. If a scope class is wanted for
parity, a single `--pl-border`-style alias is unnecessary — every resolved value already exists as a `--color-bios-*` token, so **no NEW tokens are required for this unit.**

#### Dark/light, transparency, blur

- The site is permanently dark: `<html data-theme="dark">` (static; also `color-scheme: dark` computed on the section and `<html>`). No stylesheet contains a `prefers-color-scheme` media rule (probe walked every `CSSMediaRule`: 0 matches), and re-loading with Playwright `colorScheme: 'light'` yields identical values (body `rgb(5, 6, 8)`, card `rgb(5, 6, 8)`, h2 `rgb(201, 212, 228)`, `--bg: #050608`, card border `rgba(201, 212, 228, 0.12)`).
- The `[data-theme="light"] .blog-theme { … }` block in `custom-css.css` (cream `#f3f1ea` palette, cards `#fbfaf5`, covers `#ece9df`, green `#1f9e12`, pill `#1a1812`/`#f3f1ea`) is **dead code** on the live site — nothing sets `data-theme="light"`. **Do not port it.**
- `backdrop-filter` / `filter: blur()` occurrences in this unit: **none**.
- Translucent values: only the two border alphas (`0.12` rest / `0.18` hover) and the `0.5`-alpha underline; text colours are opaque (`-webkit-text-fill-color` equals `color`).

### Flags for merge

1. **Class-string porting is not verbatim for colours.** The clone's `globals.css` lacks `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`, `decoration-fg-*`, and the `--bg`/`--blog-*`/`--pl-border` variables. Use the Palette-table translations (`text-bios-fg`, `text-bios-muted`, `group-hover:text-bios-green`, `border-bios-border`, `hover:border-bios-border-strong`, `bg-bios-ink`, `decoration-bios-muted/50 hover:decoration-bios-muted`). All resolved values match existing `--color-bios-*` tokens exactly — no NEW token needed. Other dimensions' agents quoting `text-fg*` classes for this unit should be told the same.
2. **Focus ring:** the source has no custom focus style (UA `outline: auto 1px`, offset 1px). The clone's global `* { @apply outline-ring/50 }` (in `@layer base`) sets `outline-color` to `rgba(142, 220, 135, 0.5)` on everything, so keyboard focus on the cards / "Blog" link will show a green-tinted ring instead of the source's neutral UA ring. Low visual impact; decide at merge whether to leave it (accessible) or reset `outline-color` on these anchors.
3. **`hover.json` under-reports the "Blog →" link** as "no change": its `text-decoration-color` does go `rgba(147,154,166,0.5)` → `rgb(147,154,166)` on hover (probe). Text colour genuinely does not change.
4. **Image `scale`, not `transform`:** hover zoom is Tailwind v4's individual `scale: 1.03` property (computed `transform` stays `none`); in the clone `group-hover:scale-[1.03]` + `transition-transform duration-500` reproduces it. Components/animation agents: transition is `transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)`.
5. **Local cover files are 1200×630**, not 1600×905/896 (file names carry the original Sanity asset size). They are already the `w=1200&h=630` crops the source requested (`fit=crop`, `rect=0,33,1600,840` / `rect=0,28,1600,840`, `q=85`); `object-cover` into the 454×282.75 box (1440) crops ~42px left/right. Don't crop again.
6. **Unused variables:** `--blog-pill-bg/fg` and `--blog-cover-muted` are defined by `.blog-theme` but nothing in the current DOM uses them (no pill). Tag is plain uppercase text (`announcement` in DOM, rendered uppercase by CSS).
7. **Reveal-on-scroll (colour side):** none — element `opacity` is `1`/`transform: none` before, at 100 ms and 1.6 s after scrolling into view; images lazy-load and pop in over the `#050608` placeholder with no fade. (Layout/animation agents: nothing to implement for reveal in this unit as far as opacity/transform go.)
8. Nothing here conflicts with `docs/RECON.md` (not consulted); not verified: pixel colour of the live photos (only sampled from the local `webp` files, which match the shot-1440 screenshot visually).

---

# Spacing

### Spacing — Blog

> Section `#blog` ("Research notes and logs."), root class `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`.
> Sources: `docs/qa/sections/blog/elements.{1440,1024,768,390}.jsonl` (paths `r0…`), `dom.html`, `custom-css.css`, `hover.json`,
> screenshots at all four viewports, plus an isolated Playwright probe (scratchpad `blog-spacing/probe.mjs`, `reveal.mjs`) at
> 320 / 389 / 390 / 599 / 767 / 799 / 800 / 900 / 1023 / 1024 / 1279 / 1440 / 1920 (`window.innerWidth` asserted each run).
> Tailwind v4 base `--spacing: .25rem` (4px) — `styles.json` line 175. All px are computed values; every class string below is verbatim from `cls`.
> `blog-theme` custom CSS only remaps **colors** (`--blog-card`, `--blog-cover`, `--blog-pill-*`, light-theme palette); it has **no spacing rules**.
> Section has margin 0 at every viewport (no gap to neighbours; `#pipeline` above and `#faq` below abut it).

#### Section container

Section `r0` (`display:block`, `box-sizing:border-box`) — `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`

| Viewport | padding T/B | padding L/R | Producing classes | Section height |
|---|---|---|---|---|
| 1440 | **180px** | **16px** | `tablet:py-45` (45×4) · `lg:px-4` | 989.72px |
| 1024 | **180px** | **16px** | `tablet:py-45` · `lg:px-4` | 1004.41px |
| 768 | **80px** | **12px** | `phone:py-20` · `px-3` | 1270.98px |
| 390 | **80px** | **12px** | `phone:py-20` · `px-3` | 917.28px |

Full breakpoint ramp (verified with the probe, not just the four captures):

| Band | py | px | Notes |
|---|---|---|---|
| < 390 (320, 389) | 64px (`py-16`) | 12px (`px-3`) | `phone:` not active |
| 390 – 799 | 80px (`phone:py-20`) | 12px (`px-3`) | 390/599/767/799 identical |
| 800 – 1023 | 180px (`tablet:py-45`) | **32px** (`tablet:px-8`) | 800/900/1023 measured; the 32px band is not in the four standard captures |
| ≥ 1024 | 180px | 16px (`lg:px-4`) | 1024/1279/1440/1920 identical |

Inner wrapper `r0.0`: `mx-auto w-full max-w-[1440px]`, padding 0, margin auto. Width = viewport − 2×px: **1408** @1440, **992** @1024, **744** @768, **366** @390. The 1440px cap binds only from viewport ≥ 1472 (1920 → 1440px wide, centred; probe-verified). At exactly 1440 it does **not** bind (content = 1408).
Content x-range @1440: 16 → 1424.

#### Component spacing

Paths are relative to root `r0`; `X` = card index (`r0.0.1.0.0` / `r0.0.1.0.1`). Values are 1440 unless noted; per-viewport deltas are in "Responsive spacing changes".

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section `r0` | 180px 16px 180px 16px | 0 | – | `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45` |
| Container `r0.0` | 0 | 0 auto (`mx-auto`) | – | `mx-auto w-full max-w-[1440px]` |
| Header grid `r0.0.0` (1408×61.91) | 0 | 0 | col **64px**, row **20px** (`grid-template-columns: 672px 672px`) | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ` (note trailing space in source) |
| Heading `h2` `r0.0.0.0` (672×46.39) | 0 | 0 | – | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` (40px / 46.4px) |
| Sub wrapper `r0.0.0.1` (672×61.91) | 0 | 0 | 24px (`row-gap`/`column-gap`) — **inert**: single child | `flex flex-col gap-6` |
| Sub paragraph `r0.0.0.1.0` (572.83×61.91) | 0 | 0 | – | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` (18px / 30.96px, 2 lines) |
| Cards wrapper `r0.0.1` (1408×480.72) | 0 | **top 40px** | – | `mt-10` |
| Card grid `r0.0.1.0` | 0 | 0 | col **20px**, row **20px** (`456px 456px 456px`) | `flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3 ` |
| Card `a` `X` (456×480.72) | 0 (children start at border-box + 1px) | 0 | 0 (flex-col, children touch) | `group flex flex-col overflow-hidden rounded-[6px] border border-[color:var(--pl-border)] bg-[var(--blog-card)] transition-colors hover:border-border-strong` — border **1px** all sides, radius 6px |
| Cover `X.0` (454×283.75) | 0 | 0 | – | `relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[color:var(--pl-border)] bg-[var(--blog-cover)] tablet:aspect-[8/5]` — `border-bottom: 1px` (counted inside the 283.75) |
| Image `X.0.0` (454×282.75) | 0 | 0 | – | `object-cover transition-transform duration-500 group-hover:scale-[1.03]` + inline `position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent` (next/image `fill`) |
| Card body `X.1` (454×194.97) | **20px** all sides | 0 | 0 (spacing via child margins) | `flex min-w-0 flex-1 flex-col p-4 tablet:p-5` |
| Title `h3` `X.1.0` (414×24.30; ≤2 lines = 48.59) | 0 | 0 | – | `line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3` (18px / 24.3px) |
| Category tag `p` `X.1.1` (414×14.30) | 0 | **top 8px** | – | `mt-2 font-mono text-label-mono uppercase text-fg-muted` (11px / 14.3px) |
| Excerpt `p` `X.1.2` (414×92.38 = 4 lines) | 0 | **top 16px** | – | `mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block` (14px / 23.1px) |
| "Blog →" row `r0.0.2` (1408×23.09) | 0 | **top 24px** | – | `mt-6 flex justify-end` |
| "Blog →" link `r0.0.2.0` (47.41×23.09) | 0 | 0 | – | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` — href `/blog`; label `Blog ` + `<span aria-hidden="true">→</span>` (`r0.0.2.0.0`, 14.7×18 inline, 768/390 at x=741.3/363.3) |

Card hrefs (whole card is one `<a>`, no separate CTA): X=0 `/blog/designing-medicine-one-binder-at-a-time`, X=1 `/blog/introducing-bios`. Footer link `/blog`.
No dividers or separators besides the 1px `border-b` under the cover. No tooltips, badges (the tag is plain mono text, no padding/pill box), or buttons.

#### Vertical rhythm

Measured @1440, y relative to section top (`rect` bottoms → next tops). Sum check: 180 + 61.91 + 40 + 480.72 + 24 + 23.09 + 180 = **989.72** ✓.

1. Section top **0** → header grid top **180** — `padding-top` on section (`tablet:py-45`).
2. Header grid **180 → 241.91** (61.91). Two columns, `items-start`: `h2` 180 → 226.39 (46.39, one line) and sub paragraph 180 → 241.91 (2 × 30.96). **There is no vertical h2→sub gap at ≥800** — they are side-by-side and both start at y=180; the grid row is as tall as the taller cell (the sub). The 20px `row-gap` only shows when they stack (<800: 12px, see below).
3. Header grid bottom 241.91 → cards wrapper top **281.91** = **40px** — `margin-top` on `r0.0.1` (`mt-10`); constant at all viewports.
4. Card `281.91 → 762.63` (480.72), internal stack:
   - 1px border-top (281.91 → 282.91)
   - cover 282.91 → 566.66 (283.75 incl. 1px `border-b`; image 282.75)
   - body top 566.66 → `padding-top` **20px** → h3 top 586.66 (24.30) → bottom 610.96
   - h3 → tag **8px** (`mt-2` on tag) → tag 618.96 → 633.26 (14.30)
   - tag → excerpt **16px** (`mt-4` on excerpt) → 649.26 → 741.64 (92.38, 4 lines × 23.1)
   - excerpt → card inner bottom **20px** (`padding-bottom` of body) → 761.64
   - 1px border-bottom → 762.63
5. Card grid bottom 762.63 → "Blog →" row top **786.63** = **24px** — `margin-top` on `r0.0.2` (`mt-6`).
6. Row 786.63 → 809.72 (23.09) → section bottom **989.72** = **180px** `padding-bottom`.

Horizontal rhythm @1440: cards at x=16 and x=492 (456 wide, **20px** column gap); 3rd grid column (x 968 → 1424) is empty — only two posts. Card text inset = 1px border + 20px padding = x 37 / 513. Header: `h2` x 16 → 688; **64px** column gap; sub column x 752 → 1424, paragraph text width 572.83 (`48ch`) so right edge 1324.83.

Vertical rhythm @768/390 (stacked): section top 0 → grid 80 (`phone:py-20`) → `h2` 80 → 114.8 (34.8) → **12px** (`gap-y-3` row-gap) → sub 126.8 → 188.7 (61.91) → **40px** → cards 228.7 → card→card **12px** (`gap-3`, `flex-col`) → last card bottom → **24px** → Blog row (23.09) → **80px** → end. Card 1 @768 = 228.7 → 680.3; card 2 = 692.3 → 1143.9; row 1167.9 → 1191.0; end 1271.0 ✓. @390: cards 228.7 → 515.6 and 527.6 → 790.2; row 814.2 → 837.3; end 917.3 ✓.

#### Spacing scale detected

Ascending, unique across all four viewports and the probe bands (Tailwind step in parens; `--spacing` = 4px):

`1px (border)`, `8px (2)`, `12px (3)`, `16px (4)`, `20px (5)`, `24px (6)`, `32px (8)`, `40px (10)`, `48px (12)`, `64px (16)`, `80px (20)`, `180px (45)`

Non-scale / derived values that appear as sizes: `572.83px` (`max-w-[48ch]`, 1ch = 11.934px in Geist 18px), `6px` radius (`rounded-[6px]`, not spacing), line-heights `14.3 / 23.1 / 24.3 / 30.96 / 46.4 / 34.8px`. 64px only appears as `lg:gap-x-16` (header column gap) and as the sub-390 section `py-16`; 32px only as `tablet:px-8` (800–1023 band).

#### Responsive spacing changes

Variants: `phone:` = min-width 390, `tablet:` = min-width 800, `lg:` = min-width 1024. Cells are computed px.

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding T/B | 180 | 180 | 80 | 80 | `py-16 phone:py-20 tablet:py-45` (64 below 390) |
| Section padding L/R | 16 | 16 | 12 | 12 | `px-3 tablet:px-8 lg:px-4` (32 at 800–1023) |
| Container width | 1408 | 992 | 744 | 366 | derived (`w-full`, viewport − 2×px; capped 1440 at ≥1472) |
| Header grid columns | 2 × 672 | 2 × 464 | 1 × 744 | 1 × 366 | `grid-cols-1 tablet:grid-cols-2` |
| Header column-gap | 64 | 64 | 48 (unused, 1 col) | 48 (unused) | `gap-x-12 lg:gap-x-16` (48 used at 800–1023) |
| Header row-gap (h2 → sub when stacked) | 20 (unused) | 20 (unused) | **12** (used) | **12** (used) | `gap-y-3 tablet:gap-y-5` |
| `h2` height / lines | 46.39 / 1 | 92.78 / 2 | 34.80 / 1 | 34.80 / 1 | font-size 40→30 (`text-headline-1` / `tablet:text-headline-1-lg`); wraps at 1024 because the col is 464px |
| Header grid height | 61.91 | 92.78 | 108.70 | 108.70 | derived (content) |
| Header → cards | 40 | 40 | 40 | 40 | `mt-10` (no variant) |
| Card layout | grid, 3 cols | grid, 3 cols | flex-col | flex-col | `flex flex-col … tablet:grid tablet:grid-cols-2 … lg:grid-cols-3` (2 cols at 800–1023) |
| Card gap (row & col) | 20 | 20 | 12 | 12 | `gap-3 tablet:gap-5` |
| Card width | 456 | 317.33 | 744 | 366 | derived (grid `1fr` cols / `w-full` flex item) |
| Card height | 480.72 (both) | 464.53 (both) | 451.59 (both) | 286.89 / 262.59 | derived (content; grid rows stretch, flex-col does not) |
| Cover aspect | 8/5 | 8/5 | 2/1 | 2/1 | `aspect-[2/1] tablet:aspect-[8/5]` |
| Cover height (incl. 1px border-b) | 283.75 | 197.08 | 371.00 | 182.00 | derived from width ÷ aspect (border-box) |
| Card body padding | 20 | 20 | 16 | 16 | `p-4 tablet:p-5` |
| Title → tag | 8 | 8 | 8 | 8 | `mt-2` |
| Tag → excerpt | 16 | 16 | n/a (excerpt `display:none`) | n/a | `mt-4 hidden … tablet:block` |
| Excerpt height (card 1 / 2) | 92.38 / 92.38 (4 lines) | 138.56 / 115.47 (6 / 5 lines) | 0 (hidden) | 0 (hidden) | `hidden tablet:block`; height is content-driven |
| Title lines (card 1) | 1 (24.30) | 2 (48.59) | 1 (24.30) | 2 (48.59) | width-driven; capped at 2 by `line-clamp-2` |
| Cards → "Blog →" row | 24 | 24 | 24 | 24 | `mt-6` |
| Section height | 989.72 | 1004.41 | 1270.98 | 917.28 | derived |

Intermediate probe values (for reference): 800 → container 736, header cols 344/344 gap 48, h2 wraps (92.78), card grid 2 × 358, cover 8/5 = 222.5, body pad 20, section 1006.73. 900 → 836, 394/394, 2 × 408, section 1013.69. 1023 → 959, 455.5/455.5, 2 × 469.5, section 1029.03. 1279 → 3 × 402.33, header grid 61.91 (h2 one line again), section 1003.56. 1920 → container 1440, 3 × 466.66, section 996.38.

#### Sizes that behave like spacing

- **Cover box height is derived, not fixed.** `aspect-[2/1]` (<800) / `tablet:aspect-[8/5]` (≥800) applied with `w-full`; aspect-ratio uses the **border-box**, so the 1px `border-b` is included: 454 ÷ 1.6 = 283.75 = 282.75 image + 1px border. The `<img>` is `position:absolute; inset:0; width/height:100%` (padding-box, so 1px shorter than the cover). Do not hardcode 283.75 / 371 / 182.
- **Card widths derived.** ≥1024: `grid-cols-3` = `(container − 40) / 3`; 800–1023: `grid-cols-2`; <800: full width. With only 2 posts the **third column stays empty** at ≥1024 (cards left-aligned, no centring, no span).
- **Card height derived**, grid rows stretch both cards to the taller one; body is `flex-1 min-w-0`, so the shorter card's body gains trailing empty space (visible at 1024: card 2 body 265.45 vs its content ~218). Below 800 the list is `flex-col` (no stretch): card 1 vs 2 differ at 390 (286.89 vs 262.59) because card 1's title wraps to 2 lines.
- **Excerpt is NOT line-clamped.** `tablet:line-clamp-2` is defeated by `tablet:block` (computed `display:block`, `-webkit-line-clamp:2` present but inert, `overflow:hidden`). The full text renders with no ellipsis (4 lines @1440, 5–6 @800–1279 depending on width). Height is content-driven — do not fix it to 2 lines (46.2px). `content.txt` confirms the text is complete. Below 800 it is `display:none` (its `mt-4` disappears with it).
- **Title clamp is effective**: `line-clamp-2` → max height 48.59px (2 × 24.3), extra lines clipped.
- **Header sub-paragraph width**: `max-w-[48ch]` = 572.83px at 1440/768 (Geist 18px; font-dependent — keep the `ch` unit, don't hardcode px). It is narrower than its column only when the column > 572.83 (1440: col 672; 768: col 744); at 1024 the col (464) is the limit; at 390 it's 366 (col).
- **Line-height-driven heights** (depend on the typography tokens, must be reproduced exactly): `text-headline-3` 18px → 24.3px (1.35); `text-label-mono` 11px → 14.3px (1.3); `text-body` 14px → 23.1px (1.65); `text-body-lg` 18px with explicit `leading-[1.72]` → 30.96px; h2 explicit `leading-[1.16]` → 46.4px (40px) / 34.8px (30px).
- **Hit targets:** whole card is the `<a>` (`display:flex`, 456×480.72 @1440), so the click area = card box. "Blog →" link hit area = its text box, 47.41×23.09, **no** expanded hit area, no padding. Focus ring/outline not observed to add spacing (`outline: none 3px`).
- **Hover does not change layout.** `group-hover:scale-[1.03]` sets the individual CSS `scale` property (Tailwind v4 emits `scale:` not `transform`); measured hovered img box 467.62×291.23 (=454×1.03 / 282.75×1.03) but the cover has `overflow-hidden`, so card stays 456×480.72 and the cover 454×283.75. Transition `transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)` (`duration-500`). Card border colour change only (0.15s). `hover.json`: card border `rgba(201,212,228,0.12)` → `0.18`; h3 colour → `rgb(142, 220, 135)`; "Blog →" link no computed change in the captured pass.
- **No reveal-on-scroll spacing shift.** Probe compared before/after scrolling at 1440: section height 989.72 and card-1 offset 281.91 identical; no element has a non-`none` transform, opacity ≠ 1, or hidden visibility. `anims.json` empty. No stagger offsets to reproduce.

#### Tailwind mapping

Exact px → class (v4, 4px/step):

| Value | Class | Where |
|---|---|---|
| 1px | `border` / `border-b` | card border (all sides); cover bottom border |
| 6px | `rounded-[6px]` | card radius (not spacing) |
| 8px | `mt-2` | card tag top margin |
| 12px | `px-3` · `gap-y-3` · `gap-3` | section side padding <800; header row-gap <800; card gap <800 |
| 16px | `lg:px-4` · `p-4` · `mt-4` | section side padding ≥1024; card body padding <800; excerpt top margin |
| 20px | `tablet:p-5` · `tablet:gap-y-5` · `tablet:gap-5` | card body padding ≥800; header row-gap ≥800; card grid gap ≥800 |
| 24px | `mt-6` · `gap-6` (inert) | cards → "Blog →" row; sub wrapper |
| 32px | `tablet:px-8` | section side padding 800–1023 only |
| 40px | `mt-10` | header → cards |
| 48px | `gap-x-12` | header column-gap <1024 (used only 800–1023) |
| 64px | `lg:gap-x-16` · `py-16` | header column-gap ≥1024; section `py` <390 |
| 80px | `phone:py-20` | section top/bottom 390–799 |
| 180px | `tablet:py-45` | section top/bottom ≥800 (v4 arbitrary numeric step: 45 × 4) |
| 572.83px | `max-w-[48ch]` | sub paragraph max width |
| 1440px | `max-w-[1440px]` | container cap |
| 2:1 / 8:5 | `aspect-[2/1]` / `tablet:aspect-[8/5]` | cover ratio |

Copy-ready class strings (identical to the source):
- Section: `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`
- Container: `mx-auto w-full max-w-[1440px]`
- Header grid: `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16`
- Sub wrapper: `flex flex-col gap-6`
- Cards wrapper: `mt-10`
- Card grid: `flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3`
- Card body: `flex min-w-0 flex-1 flex-col p-4 tablet:p-5`
- Tag: `mt-2 font-mono text-label-mono uppercase text-fg-muted`
- Excerpt: `mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block` (or drop `tablet:line-clamp-2` — it is a no-op; see flag)
- Blog row: `mt-6 flex justify-end`

### Flags for merge

- **Excerpt clamp is a no-op (contradicts the unit brief's "CSS line-clamp / truncated with …").** `content.txt` and the DOM hold the full, untruncated excerpt; `tablet:block` overrides `tablet:line-clamp-2`'s `display:-webkit-box`, so all lines render (4 @1440). Layout/Typography/Components must not add an ellipsis or a 2-line max-height. If the builder copies the class verbatim, verify in the built CSS that computed `display` is `block` (Tailwind ordering); safest is to omit `tablet:line-clamp-2` on the excerpt only.
- **Padding is 32px at 800–1023 (`tablet:px-8`)**, not captured by the 4 standard viewports; 2-col card grid and 48px header column-gap apply in that band too. Below 390 `py` drops to 64px.
- **Not yet defined in `clone/src`** (grep for `headline-1`, `label-mono`, `text-body`, `pl-border`, `--blog` found nothing): utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-label-mono`, `text-body`, `text-body-lg` and the CSS var `--pl-border` (`#c9d4e41f`); the source's `text-fg*` / `text-green` / `border-border-strong` names likewise need mapping to the clone's `text-bios-*` / `border-bios-*` tokens. Section heights depend on their exact line-heights (see "Sizes that behave like spacing"); Typography/Colors specs must supply them or the section will not hit 990 / 1004 / 1271 / 917.
- **`--pl-border` is not scoped by `blog-theme`** (it is the page-level token, `rgba(201,212,228,0.12)`); card + cover borders both use it. `hover:border-border-strong` resolves to `rgba(201,212,228,0.18)` in the measured dark theme (hover.json) — token naming vs `--pl-border-strong: #c9d4e42e` (0.18) is consistent. Colors dimension owns the values; the `[data-theme="light"] .blog-theme` block is unreachable in the default dark render.
- **Third grid column is intentionally empty** at ≥1024 (3-col grid, 2 posts). Layout dimension: don't switch to 2 cols at lg.
- **`h2` wraps to 2 lines at 800 / 900 / 1023 / 1024** (header col 344–464px) and is one line at 1279 / 1440 (col 591.5+); the exact flip width between 1024 and 1279 was not bisected. When it wraps, the header grid is 92.78px tall (drives section height 1004.41 @1024). Typography owns `text-balance`.
- Unverified: none of the values above are `[UNVERIFIED]`; the `sizes`/srcset/quality of the cover images and cover object-position are outside this dimension.

---

# Components, Content & Behavior

### Components — Blog

> Unit `blog` = `section#blog` ("Research notes and logs."), 990 px tall @1440 (989.7), 1004.4 @1024, 1271 @768, 917.3 @390.
> Sources: `docs/qa/sections/blog/{dom.html,elements.*.jsonl,custom-css.css,hover.json,anims.json,content.txt,shot-*.png}` plus isolated headless-Chromium scripts (scratch: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/blog-components/{a,b,c,d,e}.mjs`), all run against https://ai.bio.xyz/ with `window.innerWidth` asserted. Element paths (`r0.0.1.0.0` …) refer to `elements.1440.jsonl`.
> Geometry / type / colour / spacing values live in the sibling fragments; this file is *what the pieces are, what they do, and the verbatim content*.

**Headline findings**
1. The section is **fully static**: no reveal-on-scroll, no autoplay, no canvas/SVG/Lottie, no JS-driven state. Everything dynamic is three CSS `:hover` / UA `:focus-visible` effects. → can be a **Server Component, zero `"use client"`**.
2. The **excerpt is NOT truncated**. `tablet:line-clamp-2 tablet:block` is inert (`display:block` comes after `display:-webkit-box` in the cascade — verified against the clone's own Tailwind 4.3.3 compile). The "…" in the unit brief was the brief's truncation, not the site's; the DOM has the full sentence and it shows in full (4 lines @1440). The card **title** `line-clamp-2` *does* work (measured: tripled text → exactly 2.00 lines).
3. **Whole card is one `<a>`** (image + title + tag + excerpt inside). No separate CTA, no arrow inside cards, no date/author/read-time. The only extra link is the right-aligned "Blog →" (`/blog`) under the grid.

---

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **BlogSection** (`section#blog.blog-theme`) | Section shell | Plain `<section>`; header + card grid + view-all row inline | none (content from `content.ts`) | No |
| **SectionHeader** (`h2` + intro `p`) | Text block, 2-col grid on `tablet:` | Plain `<h2>` / `<p>` inside the grid `div` (no component needed) | `heading: string`, `intro: string` | No |
| **PostCard** ×2 (one component, data array) | Card-link: `<a>` wrapping cover image + text body | Plain `<a class="group …">` (or `next/link` — see Flags: hrefs get remapped); cover uses `next/image` `fill` (or plain `<img>`) | `href: string`, `image: {src: string, alt: ""}`, `title: string`, `tag: string` (stored lowercase), `excerpt: string` | No |
| **ViewAllLink** ("Blog →") | Underlined text link + `aria-hidden` arrow glyph | Plain `<a>`; arrow is the literal text char `→` in a `<span aria-hidden="true">` (no icon component) | `href: "/blog"`, `label: "Blog"` | No |

No shadcn primitive is involved (no `Card`, `Badge`, `Button`). The "tag" is plain mono text, **not** a pill (see `blog-theme` note below — `--blog-pill-*` variables exist but no element consumes them).

#### shadcn / Radix detection
- Searched all 25 elements' `attrs` + the live DOM: **no** `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role=`, `tabindex=` or `aria-*` other than a single `aria-hidden="true"` (arrow span `r0.0.2.0.0`) and `data-nimg="fill"` on both `<img>` (next/image). `<a>` elements have `tabIndex` 0 (native).
- Conclusion: **plain elements only**. Do not reach for shadcn `Card`/`Badge`/`Button`.

#### DOM structure (verbatim)
Section attrs: `id="blog"`, `class="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45"`. **No** `aria-label` / `aria-labelledby` on the section. Parent is `<main class="flex w-full flex-1 flex-col overflow-x-clip">`; previous sibling `section#how-it-works`, next sibling `section#faq`. Heading outline: `h2` → `h3` ×2 (no `h1` in this unit).

```html
<section id="blog" class="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
      <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Research notes and logs.</h2>
      <div class="flex flex-col gap-6">
        <p class="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Papers, lab notebooks, features we shipped, and the things that didn't work.</p>
      </div>
    </div>
    <div class="mt-10">
      <div class="flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3 ">
        <!-- PostCard 1 (r0.0.1.0.0) -->
        <a class="group flex flex-col overflow-hidden rounded-[6px] border border-[color:var(--pl-border)] bg-[var(--blog-card)] transition-colors hover:border-border-strong" href="/blog/designing-medicine-one-binder-at-a-time">
          <div class="relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[color:var(--pl-border)] bg-[var(--blog-cover)] tablet:aspect-[8/5]">
            <img alt="" loading="lazy" decoding="async" data-nimg="fill"
                 class="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                 style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent"
                 sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"
                 srcset="/_next/image?url=<sanity-url>&w=384&q=75 384w, …640w, 750w, 828w, 1080w, 1200w, 1920w, 2048w, 3840w, 5120w, 6016w, 7680w"
                 src="/_next/image?url=<sanity-url>&w=7680&q=75">
          </div>
          <div class="flex min-w-0 flex-1 flex-col p-4 tablet:p-5">
            <h3 class="line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3">Designing Medicine, One Binder at a Time</h3>
            <p class="mt-2 font-mono text-label-mono uppercase text-fg-muted">announcement</p>
            <p class="mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block">Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.</p>
          </div>
        </a>
        <!-- PostCard 2 (r0.0.1.0.1): identical structure, href="/blog/introducing-bios", other image/title/excerpt -->
      </div>
    </div>
    <div class="mt-6 flex justify-end">
      <a class="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary" href="/blog">Blog <span aria-hidden="true">→</span></a>
    </div>
  </div>
</section>
```

- `<a>` vs `<button>`: all three interactive elements are `<a href>`; no `target`, no `rel` (measured `getAttribute` → `null`). No `<button>`, no `tabindex`.
- **Focusable / Tab order** (measured): PostCard 1 → PostCard 2 → "Blog →". The accessible name of each card link is the concatenated text of title + tag + excerpt (no `aria-label`).
- Both `<img>` are decorative (`alt=""`), `loading="lazy"`, `decoding="async"`, no `fetchpriority`, no `priority`. `sizes` string (verbatim) `"(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"`; srcset widths `384,640,750,828,1080,1200,1920,2048,3840,5120,6016,7680`; `q=75` (Next default). Measured `currentSrc` `w=`: 1440@1x → 384; 1440@2x → 750; 1024@2x → 1080; 768@2x → 1920; 390@1x → 640; 390@2x → 828; 390@3x → 1200.
- Tag text is stored **lowercase** in the DOM (`textContent` = `announcement`) and shown uppercase purely via the `uppercase` class (`innerText` = `ANNOUNCEMENT`).
- Which image belongs to which card (from the `src` URLs and confirmed against `shot-1440-r0.png`):
  - Card 1 `/blog/designing-medicine-one-binder-at-a-time` → Sanity `7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` → local `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` (misty green vertical-streak "rain over forest" picture).
  - Card 2 `/blog/introducing-bios` → Sanity `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` → local `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` (two hands / lightning, Creation-of-Adam style).
- No overlay, gradient, scrim, badge, play icon or caption on the image. Rounded corners come only from the card's `rounded-[6px]` + `overflow-hidden` (the image itself has no radius). Cover container has a 1 px bottom border (`border-b border-[color:var(--pl-border)]`).

#### Interaction states — measured, not assumed

Hover styles are all inside Tailwind's `@media (hover: hover)` wrapper (present in the clone's compiled CSS too — verified with `@tailwindcss/node`). Measured in an `isMobile`/`hasTouch` context (`matchMedia('(hover: hover)').matches === false`): `:hover` matches but **none of the hover styles apply** (h3 stays `rgb(201, 212, 228)`, image `scale: none`, border `rgba(201, 212, 228, 0.12)`). So: hover effects are desktop/pointer-only; there is nothing to do for 390/768 touch.

**PostCard (`<a.group>`, `r0.0.1.0.0` / `.1`)** — the whole card (image, title, tag, excerpt, padding) is one hover target; `cursor: pointer`.

| State | Trigger | Change (from → to) | Duration / easing / delay |
|---|---|---|---|
| rest | — | card border `1px solid rgba(201, 212, 228, 0.12)`; h3 `rgb(201, 212, 228)`; image `scale: none`; tag & excerpt `rgb(147, 154, 166)`; card bg `rgb(5, 6, 8)` | — |
| hover: border | pointer over card | all four `border-*-color` `rgba(201, 212, 228, 0.12)` → `rgba(201, 212, 228, 0.18)` (= `hover:border-border-strong` = `#c9d4e42e`). The cover's `border-b` (`--pl-border`) does **not** change | 150 ms, `cubic-bezier(0.4, 0, 0.2, 1)`, 0 ms (`transition-colors`) — read from `getAnimations()` |
| hover: title | pointer over card | h3 `color` `rgb(201, 212, 228)` → `rgb(142, 220, 135)` (`#8edc87`, `group-hover:text-green`) | 150 ms, same easing, 0 ms |
| hover: image zoom | pointer over card | `<img>` `scale: none` → `1.03` (Tailwind v4 uses the individual `scale` property; `transform` stays `none`); `transform-origin` = centre (`50% 50%`). Clipped by the cover's `overflow-hidden`, so the zoom never covers the border or body | **500 ms**, `cubic-bezier(0.4, 0, 0.2, 1)`, 0 ms (`transition-transform duration-500`; transition-property list `transform, translate, scale, rotate`) |
| hover: tag / excerpt | pointer over card | **no change** (both stay `rgb(147, 154, 166)`) | — |
| unhover | pointer leaves | all of the above reverse with the same durations (image at +80 ms after leaving: `scale` 1.02745 → back to `none`; all rest values restored by +700 ms) | same |
| focus-visible | keyboard Tab / `:focus-visible` | UA default ring only: `outline: rgb(153, 200, 255) auto 1px`, `outline-offset: 1px` (Chrome's auto ring under `color-scheme: dark`; html has `data-theme="dark"`, computed `color-scheme: dark`). **No** author focus class; border, h3 colour, image are unchanged while focused (h3 stays `rgb(201, 212, 228)`, border `rgba(201, 212, 228, 0.12)`) | none |
| active / pressed | mousedown | no `active:` utility in `cls`; UA default only | — |
| click | click / Enter | client-side navigation via `next/link` (a `window` marker survived the click; URL → `/blog/designing-medicine-one-binder-at-a-time`, document title `Designing Medicine, One Binder at a Time · BIOS`). The source also prefetches (`?_rsc=` GETs) every card href and `/blog` when the section is in view | — |

Hover timeline of card 1 (measured, mouse moved onto the card at t=0, `getComputedStyle` sampled every 80 ms):

| t (ms) | border alpha | h3 colour | img `scale` |
|---|---|---|---|
| 0 | 0.12 | rgb(199, 212, 225) | 1.00007 |
| 80 | 0.18 | rgb(144, 220, 138) | 1.00596 |
| 160 | 0.18 | rgb(142, 220, 135) | 1.01841 |
| 240 | 0.18 | rgb(142, 220, 135) | 1.02542 |
| 320 | 0.18 | rgb(142, 220, 135) | 1.02896 |
| 400 | 0.18 | rgb(142, 220, 135) | 1.02993 |
| 480 | 0.18 | rgb(142, 220, 135) | 1.03 |

Hovering card 2's body (not image) triggers card 2 only (card 1 unaffected) — states are per-card via `group`.

**"Blog →" link (`r0.0.2.0`)**

| State | Trigger | Change | Duration / easing |
|---|---|---|---|
| rest | — | text `rgb(147, 154, 166)`; `text-decoration: underline`; decoration colour `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` (= `rgb(147, 154, 166)` at 50 % alpha, from `decoration-fg-muted/50`); `underline-offset: 4px` | — |
| hover | pointer over link | text colour **unchanged** (`hover:text-fg-secondary` resolves to the same `#939aa6` as `text-fg-muted` in this theme); **decoration colour → `rgb(147, 154, 166)` (alpha 1)**. Arrow `→` does not move/animate | 150 ms, `cubic-bezier(0.4, 0, 0.2, 1)`; only `text-decoration-color` transitions |
| focus-visible | Tab | UA default: `outline: rgb(153, 200, 255) auto 1px`, offset 1px | none |

Note: `hover.json` reports "NO visible computed-style change" for this link — that is because it does not diff `text-decoration-color`; the 0.5 → 1 alpha change above is real (measured via `getAnimations()` + computed style).

**Reduced motion**: no `motion-reduce:` variants. With `prefers-reduced-motion: reduce` emulated, hovering still yields `scale: 1.03` with `transition-duration: 0.5s` (measured) — i.e. the source does *not* honour reduced motion here; replicate as-is.

**Reveal-on-scroll**: none. Measured at: unscrolled (`scrollY 0`), scrolled to 1500 px above the section, and scrolled to 500 px above then sampled at t = 0/100/300/600/1000/1500 ms — for `h2`, intro `p`, card 1 `<a>`, `<img>`, `<h3>`: `opacity: 1`, `transform: none`, `visibility: visible`, `filter: none` at every sample; `document.getAnimations()` scoped to `#blog` = 0; ancestors `main` and `body` also `opacity: 1`, `transform: none`; `anims.json` empty (`animationNamesUsed: []`). The images are `loading="lazy"` (browser-native), which is the only "appears late" effect and has no fade.

**Responsive component behaviour** (measured sweep at 320/389/390/480/767/768/799/800/801/1023/1024/1279/1440/1920/2560; layout numbers belong to `layout.md`, listed here because they toggle components):
- `tablet:` = ≥800 px, `lg:` = ≥1024 px. **768 is below `tablet:`**, so 768 shows the stacked mobile layout.
- **<800**: cards stacked (`flex flex-col gap-3`), cover `aspect-[2/1]`, body `p-4`, **excerpt is `display: none`** (still in DOM). 
- **800–1023**: `tablet:grid tablet:grid-cols-2 tablet:gap-5`, cover `aspect-[8/5]`, body `p-5`, excerpt visible (5 lines @800 = 115.5 px for card 1; 6 lines @1024 = 138.6 px).
- **≥1024**: `lg:grid-cols-3` — with only 2 cards, the **third grid track stays empty** (right third of the row is blank, as in `shot-1440-r0.png`). Grid content max width 1440 (`max-w-[1440px]`, `lg:px-4`); ≥1440 card width is 456 px at 1440 and caps at 466.67 px from 1920 up.
- Card 1 title line count (measured h3 height 48.6 px = 2 lines, 24.3 px = 1 line): 2 lines at 320/389/390 ("…One Binder at a / Time"), 800, 801, 1024, 1279; 1 line at 480, 767, 768, 799, 1023, 1440, 1920, 2560. Card 2 ("Introducing BIOS") is always 1 line.
- Measured card sizes: 1440 → 456×480.7 (cover 454×283.8); 1024 → 317.3×464.5 (cover 315.3×197.1); 800 → 358×466.9 (cover 356×222.5); 768 → 744×451.6 (cover 742×371); 390 → 366×286.9 and 366×262.6 (cover 364×182).

#### Animation / canvas / Lottie / SVG-motion analysis
None. No `<canvas>`, `<svg>`, `<video>`, Lottie or keyframes (`meta.json` `svgCount: 0`; `anims.json` empty; `custom-css.css` has no `@keyframes`). The only motion is the three CSS transitions in the table above (image `scale` 500 ms, colour/border 150 ms, link decoration 150 ms). Reproduce with the exact Tailwind classes; no JS, no rAF, no IntersectionObserver, nothing pauses off-screen.

#### Content (verbatim)
DOM order:

1. `h2` — `Research notes and logs.`
2. intro `p` — `Papers, lab notebooks, features we shipped, and the things that didn't work.`
3. **Card 1** — `<a href="/blog/designing-medicine-one-binder-at-a-time">` (no `target`/`rel`)
   - image: `alt=""`
   - `h3` — `Designing Medicine, One Binder at a Time`
   - tag `p` — `announcement` (rendered `ANNOUNCEMENT`)
   - excerpt `p` (full, no ellipsis in DOM; `display:none` below 800 px) — `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.`
4. **Card 2** — `<a href="/blog/introducing-bios">`
   - image: `alt=""`
   - `h3` — `Introducing BIOS`
   - tag `p` — `announcement` (rendered `ANNOUNCEMENT`)
   - excerpt `p` — `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.`
5. view-all — `<a href="/blog">` text `Blog ` + `<span aria-hidden="true">→</span>` (U+2192; note the space between "Blog" and the span)

Not present (checked): dates, authors, read time, categories other than `announcement`, "Read more" links, tooltips, `title=` attributes, hidden alternate content, `<time>` elements. `content.txt` is identical to the above except the tag shows as `ANNOUNCEMENT` (innerText) and hidden excerpts appear only in `dom.html`/`elements`.

#### Assets

| File | Where used | Status | Rendered size (cover box; img = box minus 1 px border-b) | object-fit |
|---|---|---|---|---|
| `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` | Card 1 cover | **in `clone/public/images/`** — actual file is a real WebP, **1200×630**, 50 296 B | 1440: 454×283.75 · 1024: 315.3×197.1 · 800: 356×222.5 · 768: 742×371 · 390: 364×182 | `cover`, `object-position: 50% 50%` |
| `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` | Card 2 cover | **in `clone/public/images/`** — actual bytes are **JPEG** (progressive, 1200×630, 95 213 B) with a `.webp` extension | same as above | `cover`, `object-position: 50% 50%` |
| inline SVGs | — | none (`svgs/` empty) | — | — |
| icons | arrow `→` | text glyph in an `aria-hidden` span; **no** icon needed (`clone/src/components/icons.tsx` not used) | 14.7×18 px | — |

Crop facts: the local files are already the Sanity `w=1200&h=630&fit=crop` output (the source asked Sanity for `rect=0,33,1600,840` / `rect=0,28,1600,840` of the 1600×905 / 1600×896 originals), i.e. aspect 1.905. Rendering them with `object-cover` in the `aspect-[8/5]` (≥800) / `aspect-[2/1]` (<800) box reproduces the source composition; **no further cropping is needed** (the `-1600x905` / `-1600x896` filename suffixes are the *original* dimensions, not the file's). Cover-fit on 8:5 trims the left/right ~8.1 % each; on 2:1 it trims ~2.4 % top and bottom (each side).

Assets needed: none.

#### Suggested file/component breakdown
```
clone/src/components/sections/blog/
  content.ts     // export const BLOG = { heading, intro, viewAll:{label,href}, posts: [{href,image,title,tag,excerpt}, …] } — verbatim strings above
  post-card.tsx  // <a class="group …"> + next/image fill + h3/tag/excerpt   (Server Component)
  index.tsx      // <section id="blog" class="blog-theme …"> header grid, cards grid, "Blog →" row  (Server Component)
```
- **No `"use client"` anywhere.** Hover/focus are CSS-only; `next/image` works in Server Components. There is no client boundary to place.
- Cover: `<Image src="/images/…webp" alt="" fill sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />` — `fill` reproduces the inline style `position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent`, lazy by default, `q=75` default. A plain `<img>` with the same classes is equally valid.
- Keep the class strings above verbatim (including the inert `tablet:line-clamp-2` on the excerpt — it behaves identically in the clone's Tailwind 4.3.3 — and the duplicated `tablet:text-headline-3` on the h3); alternatively drop `tablet:line-clamp-2` for clarity, the render is the same.
- Put the two card `bg`/cover `bg` on the same token as the page (`rgb(5, 6, 8)`) — see Flags.

### Flags for merge

1. **`blog-theme` is a no-op in dark mode** (the site is permanently `<html data-theme="dark">`; only one `[data-theme]` element exists, no toggle in the DOM). Only the base `.blog-theme` block applies: `--blog-card: var(--bg)`, `--blog-cover: var(--bg)`, `--blog-cover-muted: var(--bg)` (unused), `--blog-pill-bg: var(--bios-color-fg)` (unused), `--blog-pill-fg: var(--bios-color-ink)` (unused) → resolved: card bg and cover bg = `#050608` / `rgb(5, 6, 8)` (same as page `--bg`), section bg transparent. The whole `[data-theme="light"] .blog-theme { … }` block (`--bg #f3f1ea`, `--blog-card #fbfaf5`, `--blog-cover #ece9df` …) is dead code for the clone — do not port. Colours agent: confirm `--pl-border` = `#c9d4e41f` (= `bg-bios-border` value, rgba(201,212,228,0.12)) and hover border = `#c9d4e42e` (`border-bios-border-strong`, rgba(201,212,228,0.18)).
2. **Excerpt is unclamped** (see headline finding 2). Layout/spacing agents: card heights depend on the wrapped line count of the full excerpt (4/5/6 lines at 1440/800/1024 for card 1), so do not assume a 2-line clamp when sizing cards.
3. **Grid has an empty third track** at ≥1024 px (`lg:grid-cols-3`, 2 cards), and **768 is < `tablet:` (800)** — that is why 768 is the stacked layout without excerpts.
4. **Token names in the source classes do not exist in the clone's `globals.css`** (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`, `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `--pl-border`, `--blog-card`, `--blog-cover`). Typography/colours specs must give the mapping (e.g. `text-fg` → `text-bios-fg` #c9d4e4; `text-fg-muted` = `text-fg-secondary` = #939aa6 → `text-bios-muted`; `text-green` → `text-bios-green` #8edc87), or add these `@theme`/`@utility` definitions. Note `fg-muted` and `fg-secondary` are the same colour here (`--text-muted` = `--text-secondary` = `#939aa6`), which is why the "Blog →" hover shows no text-colour change.
5. **Focus ring will not match unless globals is adjusted**: source shows Chrome's auto ring `rgb(153, 200, 255) auto 1px` (offset 1px) because `color-scheme: dark` is set and no author `outline-*` is applied. The clone's `@layer base { * { @apply border-border outline-ring/50 } }` overrides `outline-color` with green/50 and the clone's `<html>` has no `color-scheme: dark`. To match: add `color-scheme: dark` to `html` and don't set `outline-color` on `a` (or scope the base rule away).
6. **Asset quirks (informational, no action required)**: `89332df4…-1600x896.webp` is JPEG bytes named `.webp` (browsers and Next's optimizer sniff it fine; a static-file server will send `image/webp`). Both local files are 1200×630 (already cropped), so they're sharper than what the source's optimizer actually returned in my measurements (`naturalWidth` 359–512 px for `w=384…1920` requests, cause not determined — `[UNVERIFIED]`). Expect the clone's covers to look slightly crisper than the live site.
7. **Hrefs**: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog` — none exist in the clone → per the common brief map to `https://ai.bio.xyz/…` at build time (then plain `<a>`; the source uses `next/link` with viewport prefetch, which the clone must not replicate for non-existent routes). The top-nav "Blog" link is also `/blog`; nothing in the page links to `#blog` as an in-page anchor.
8. `hover.json` under-reports the "Blog →" link (missing `text-decoration-color` alpha 0.5 → 1, 150 ms); corrected above.
9. No conflicts with `docs/RECON.md` found (RECON not re-read in full; I only relied on the dispatch briefs). One brief correction: the unit brief's "the visible copy is truncated with `…`" is not true of the live DOM/rendering.

---

## Screenshot Reference
`docs/qa/sections/blog/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
