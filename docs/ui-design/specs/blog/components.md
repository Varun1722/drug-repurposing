## Components — Blog

> Unit `blog` = `section#blog` ("Research notes and logs."), 990 px tall @1440 (989.7), 1004.4 @1024, 1271 @768, 917.3 @390.
> Sources: `docs/qa/sections/blog/{dom.html,elements.*.jsonl,custom-css.css,hover.json,anims.json,content.txt,shot-*.png}` plus isolated headless-Chromium scripts (scratch: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/blog-components/{a,b,c,d,e}.mjs`), all run against https://ai.bio.xyz/ with `window.innerWidth` asserted. Element paths (`r0.0.1.0.0` …) refer to `elements.1440.jsonl`.
> Geometry / type / colour / spacing values live in the sibling fragments; this file is *what the pieces are, what they do, and the verbatim content*.

**Headline findings**
1. The section is **fully static**: no reveal-on-scroll, no autoplay, no canvas/SVG/Lottie, no JS-driven state. Everything dynamic is three CSS `:hover` / UA `:focus-visible` effects. → can be a **Server Component, zero `"use client"`**.
2. The **excerpt is NOT truncated**. `tablet:line-clamp-2 tablet:block` is inert (`display:block` comes after `display:-webkit-box` in the cascade — verified against the clone's own Tailwind 4.3.3 compile). The "…" in the unit brief was the brief's truncation, not the site's; the DOM has the full sentence and it shows in full (4 lines @1440). The card **title** `line-clamp-2` *does* work (measured: tripled text → exactly 2.00 lines).
3. **Whole card is one `<a>`** (image + title + tag + excerpt inside). No separate CTA, no arrow inside cards, no date/author/read-time. The only extra link is the right-aligned "Blog →" (`/blog`) under the grid.

---

### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **BlogSection** (`section#blog.blog-theme`) | Section shell | Plain `<section>`; header + card grid + view-all row inline | none (content from `content.ts`) | No |
| **SectionHeader** (`h2` + intro `p`) | Text block, 2-col grid on `tablet:` | Plain `<h2>` / `<p>` inside the grid `div` (no component needed) | `heading: string`, `intro: string` | No |
| **PostCard** ×2 (one component, data array) | Card-link: `<a>` wrapping cover image + text body | Plain `<a class="group …">` (or `next/link` — see Flags: hrefs get remapped); cover uses `next/image` `fill` (or plain `<img>`) | `href: string`, `image: {src: string, alt: ""}`, `title: string`, `tag: string` (stored lowercase), `excerpt: string` | No |
| **ViewAllLink** ("Blog →") | Underlined text link + `aria-hidden` arrow glyph | Plain `<a>`; arrow is the literal text char `→` in a `<span aria-hidden="true">` (no icon component) | `href: "/blog"`, `label: "Blog"` | No |

No shadcn primitive is involved (no `Card`, `Badge`, `Button`). The "tag" is plain mono text, **not** a pill (see `blog-theme` note below — `--blog-pill-*` variables exist but no element consumes them).

### shadcn / Radix detection
- Searched all 25 elements' `attrs` + the live DOM: **no** `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role=`, `tabindex=` or `aria-*` other than a single `aria-hidden="true"` (arrow span `r0.0.2.0.0`) and `data-nimg="fill"` on both `<img>` (next/image). `<a>` elements have `tabIndex` 0 (native).
- Conclusion: **plain elements only**. Do not reach for shadcn `Card`/`Badge`/`Button`.

### DOM structure (verbatim)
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

### Interaction states — measured, not assumed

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

### Animation / canvas / Lottie / SVG-motion analysis
None. No `<canvas>`, `<svg>`, `<video>`, Lottie or keyframes (`meta.json` `svgCount: 0`; `anims.json` empty; `custom-css.css` has no `@keyframes`). The only motion is the three CSS transitions in the table above (image `scale` 500 ms, colour/border 150 ms, link decoration 150 ms). Reproduce with the exact Tailwind classes; no JS, no rAF, no IntersectionObserver, nothing pauses off-screen.

### Content (verbatim)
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

### Assets

| File | Where used | Status | Rendered size (cover box; img = box minus 1 px border-b) | object-fit |
|---|---|---|---|---|
| `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` | Card 1 cover | **in `clone/public/images/`** — actual file is a real WebP, **1200×630**, 50 296 B | 1440: 454×283.75 · 1024: 315.3×197.1 · 800: 356×222.5 · 768: 742×371 · 390: 364×182 | `cover`, `object-position: 50% 50%` |
| `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` | Card 2 cover | **in `clone/public/images/`** — actual bytes are **JPEG** (progressive, 1200×630, 95 213 B) with a `.webp` extension | same as above | `cover`, `object-position: 50% 50%` |
| inline SVGs | — | none (`svgs/` empty) | — | — |
| icons | arrow `→` | text glyph in an `aria-hidden` span; **no** icon needed (`clone/src/components/icons.tsx` not used) | 14.7×18 px | — |

Crop facts: the local files are already the Sanity `w=1200&h=630&fit=crop` output (the source asked Sanity for `rect=0,33,1600,840` / `rect=0,28,1600,840` of the 1600×905 / 1600×896 originals), i.e. aspect 1.905. Rendering them with `object-cover` in the `aspect-[8/5]` (≥800) / `aspect-[2/1]` (<800) box reproduces the source composition; **no further cropping is needed** (the `-1600x905` / `-1600x896` filename suffixes are the *original* dimensions, not the file's). Cover-fit on 8:5 trims the left/right ~8.1 % each; on 2:1 it trims ~2.4 % top and bottom (each side).

Assets needed: none.

### Suggested file/component breakdown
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

## Flags for merge

1. **`blog-theme` is a no-op in dark mode** (the site is permanently `<html data-theme="dark">`; only one `[data-theme]` element exists, no toggle in the DOM). Only the base `.blog-theme` block applies: `--blog-card: var(--bg)`, `--blog-cover: var(--bg)`, `--blog-cover-muted: var(--bg)` (unused), `--blog-pill-bg: var(--bios-color-fg)` (unused), `--blog-pill-fg: var(--bios-color-ink)` (unused) → resolved: card bg and cover bg = `#050608` / `rgb(5, 6, 8)` (same as page `--bg`), section bg transparent. The whole `[data-theme="light"] .blog-theme { … }` block (`--bg #f3f1ea`, `--blog-card #fbfaf5`, `--blog-cover #ece9df` …) is dead code for the clone — do not port. Colours agent: confirm `--pl-border` = `#c9d4e41f` (= `bg-bios-border` value, rgba(201,212,228,0.12)) and hover border = `#c9d4e42e` (`border-bios-border-strong`, rgba(201,212,228,0.18)).
2. **Excerpt is unclamped** (see headline finding 2). Layout/spacing agents: card heights depend on the wrapped line count of the full excerpt (4/5/6 lines at 1440/800/1024 for card 1), so do not assume a 2-line clamp when sizing cards.
3. **Grid has an empty third track** at ≥1024 px (`lg:grid-cols-3`, 2 cards), and **768 is < `tablet:` (800)** — that is why 768 is the stacked layout without excerpts.
4. **Token names in the source classes do not exist in the clone's `globals.css`** (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`, `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `--pl-border`, `--blog-card`, `--blog-cover`). Typography/colours specs must give the mapping (e.g. `text-fg` → `text-bios-fg` #c9d4e4; `text-fg-muted` = `text-fg-secondary` = #939aa6 → `text-bios-muted`; `text-green` → `text-bios-green` #8edc87), or add these `@theme`/`@utility` definitions. Note `fg-muted` and `fg-secondary` are the same colour here (`--text-muted` = `--text-secondary` = `#939aa6`), which is why the "Blog →" hover shows no text-colour change.
5. **Focus ring will not match unless globals is adjusted**: source shows Chrome's auto ring `rgb(153, 200, 255) auto 1px` (offset 1px) because `color-scheme: dark` is set and no author `outline-*` is applied. The clone's `@layer base { * { @apply border-border outline-ring/50 } }` overrides `outline-color` with green/50 and the clone's `<html>` has no `color-scheme: dark`. To match: add `color-scheme: dark` to `html` and don't set `outline-color` on `a` (or scope the base rule away).
6. **Asset quirks (informational, no action required)**: `89332df4…-1600x896.webp` is JPEG bytes named `.webp` (browsers and Next's optimizer sniff it fine; a static-file server will send `image/webp`). Both local files are 1200×630 (already cropped), so they're sharper than what the source's optimizer actually returned in my measurements (`naturalWidth` 359–512 px for `w=384…1920` requests, cause not determined — `[UNVERIFIED]`). Expect the clone's covers to look slightly crisper than the live site.
7. **Hrefs**: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog` — none exist in the clone → per the common brief map to `https://ai.bio.xyz/…` at build time (then plain `<a>`; the source uses `next/link` with viewport prefetch, which the clone must not replicate for non-existent routes). The top-nav "Blog" link is also `/blog`; nothing in the page links to `#blog` as an in-page anchor.
8. `hover.json` under-reports the "Blog →" link (missing `text-decoration-color` alpha 0.5 → 1, 150 ms); corrected above.
9. No conflicts with `docs/RECON.md` found (RECON not re-read in full; I only relied on the dispatch briefs). One brief correction: the unit brief's "the visible copy is truncated with `…`" is not true of the live DOM/rendering.
