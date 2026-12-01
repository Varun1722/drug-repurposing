## Components — Nav

> Unit: `nav` — root `#hero > nav` (`aria-label="Primary"`), a `position:fixed` 50px bar plus a conditionally-mounted mobile drawer. Geometry / type / colour / spacing live in the sibling fragments (`layout|typography|colors|spacing.md`); this file is *what the pieces are, what they do, and the exact DOM/ARIA/behaviour*.
>
> Sources: `dom.html`, `elements.{1440,1024,768,390}.jsonl`, `hover.json`, `anims.json` (empty), `svgs/0-2.svg`, screenshots, the live compiled stylesheet (fetched with Playwright, saved in scratchpad `nav-components/site.css`), and my own isolated Playwright runs (scripts in `scratchpad/nav-components/`). **Important:** the mobile drawer (`#mobile-nav`) is **not in `dom.html`** — it is only mounted while open. Its DOM below was captured live at 390 and 768 (byte-identical at both widths). Open-state captures: `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png`.
> Load on the test machine was very high, so millisecond *traces* were unreliable; every timing quoted below comes from `document.getAnimations()` / computed `transition` / compiled CSS (authoritative), not from frame sampling.

---

### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **Nav** (the bar) | Fixed landmark `<nav aria-label="Primary">`, `z-30`, 50px tall, solid `#0a0a0a`, inset bottom hairline | Plain element; server component | none (imports `NAV_LINKS`) | No |
| **NavLogo** | `<a href="/" aria-label="BIOS home">` containing two inline SVGs | Plain `<a>`/`next/link` + existing `BiosMark` + `BiosWordmark` from `clone/src/components/icons.tsx` (path data verified identical, see Assets) | none | No |
| **NavLink** ×7 (desktop) | Text link, hover = 7% white bg | Plain `next/link`, data array | `links: {label, href}[]` (7 items incl. Contact) | No |
| **NavCta** ("Try BIOS") | Solid `#edecec` rectangle link, hover = `brightness(1.08)` | Plain `<a>` (external, same tab, no `target`/`rel`). **Not** shadcn `Button` (no radius, no ring) | `label`, `href` | No |
| **MobileMenu** | `div.tablet:hidden` wrapper = hamburger `<button>` + conditionally-mounted drawer | Custom, hand-rolled (see shadcn/Radix section) | `links` (6 rows), `contact` (`{label, href}`) | **Yes** — the only client island |
| **MobileMenuButton** | 50×50 icon toggle, `aria-expanded`/`aria-controls`, icon swaps menu ⇄ X | Plain `<button>` inside `MobileMenu` | `open`, `onClick` | (inside MobileMenu) |
| **MobileDrawer** | `role="dialog" aria-modal="true"` full-height opaque panel, `animate-fade-in` | Plain `<div>` inside `MobileMenu`, rendered only when `open` | `links`, `contact`, `onNavigate` | (inside MobileMenu) |
| **DrawerLink** ×6 | Big display-font row with `/` glyph | Plain `next/link` row, data array | `label`, `href` | (inside MobileMenu) |
| **DrawerContactPill** | Full-width outline pill "Contact" under a "Direct" eyebrow | Plain `next/link` (not shadcn `Button`) | `href`, `label` | (inside MobileMenu) |
| `useMobileMenu` hook | open state, Escape, Tab-trap, body scroll lock, focus handling | Custom hook | `open`, refs | yes |

Repeated items are ONE component each: desktop links (7 rows from one array) and drawer links (6 rows from the **same array minus "Contact"** — Contact is rendered separately as the pill).

---

### shadcn / Radix detection

- **None.** `dom.html` and the live open-state DOM contain no `data-radix-*`, `data-state`, `data-slot`, `cmdk-*`, `vaul-*`, no portal (`#mobile-nav` is inserted *inside* `nav > div > div.tablet:hidden`, right after the button), no overlay/backdrop element, no `aria-hidden`/`inert` applied to siblings (MutationObserver during open logged only: button `aria-label`/`aria-expanded` + icon `<line>` swap, `#mobile-nav` insertion, `body[style]`).
- The drawer is a hand-rolled `role="dialog"` with `aria-modal="true"` and `aria-label="Mobile navigation"`. **Do not use shadcn `Sheet`/Radix `Dialog`/vaul** — they would change measurable behaviour: they portal to `<body>`, add an overlay, set `aria-hidden` on siblings, run `react-remove-scroll` (adds padding / uses a wrapper rather than `body{overflow:hidden}`), animate on close via `data-state`, and return focus by their own rules. The source: mounts inside the nav, no overlay, page stays interactive above it (bar), instant unmount, `body.style.overflow='hidden'`, focus trap limited to the drawer's 7 links.
- `clone/src/components/ui/button.tsx` (shadcn `Button`) must **not** be used for "Try BIOS" or the Contact pill — their classes/hover/focus are bespoke and shadcn's base classes (`rounded-lg`, `border`, `focus-visible:ring-3`, `active:translate-y-px`) would leak in.

---

### DOM structure (verbatim)

**Closed state — `dom.html` (extractor `data-wc-path` attrs stripped; svg bodies in `svgs/0-2.svg`):**

```html
<nav aria-label="Primary" class="fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]">
  <div class="relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]">
    <div class="flex h-full items-center divide-x divide-white/10">
      <a aria-label="BIOS home" class="flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4" href="/">
        <svg viewBox="0 0 29 32" class="h-5 w-auto" fill="currentColor" role="img" aria-label="BIOS symbol" xmlns="http://www.w3.org/2000/svg">…svgs/0.svg…</svg>
        <svg viewBox="0 0 74.9841 16" class="h-4 w-auto" fill="currentColor" role="img" aria-label="BIOS" xmlns="http://www.w3.org/2000/svg">…svgs/1.svg…</svg>
      </a>
      <div class="hidden h-full items-center divide-x divide-white/10 tablet:flex">
        <a class="flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6" href="/#software">Software</a>
        <a class="(same class string)" href="/#hardware">Hardware</a>
        <a class="(same class string)" href="/#how-it-works">Research Agent</a>
        <a class="(same class string)" href="/blog">Blog</a>
        <a class="(same class string)" href="/agent-harness-atlas">Atlas</a>
        <a href="/developers" class="(same class string)">Developers</a>
        <a class="(same class string)" href="/contact">Contact</a>
      </div>
    </div>
    <div class="ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4">
      <a href="https://chat.bio.xyz/" class="flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body">Try BIOS</a>
    </div>
    <div class="tablet:hidden">
      <button type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-nav" class="relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">…svgs/2.svg…</svg>
      </button>
    </div>
  </div>
</nav>
```
The 7 desktop link class strings are identical (`(same class string)` = the Software one above). Links carry **no** `target`, `rel`, `title`, `aria-current` (checked on `/`, `/blog`, `/agent-harness-atlas`, `/contact`; also absent on the CTA, whose href is external and opens in the **same tab**).

**Open state — live capture at 390 and 768 (identical). The wrapper `div.tablet:hidden` gains a second child after the `<button>`:**

```html
<button type="button" aria-label="Close menu" aria-expanded="true" aria-controls="mobile-nav" class="(same button class string)">
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
    <line x1="5" y1="5" x2="15" y2="15"></line><line x1="15" y1="5" x2="5" y2="15"></line>
  </svg>
</button>
<div id="mobile-nav" role="dialog" aria-modal="true" aria-label="Mobile navigation" class="fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]">
  <nav aria-label="Mobile" class="flex min-h-full flex-col px-6 pb-7 pt-9">
    <div class="flex flex-col">
      <a class="group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]" href="/#software"><span class="flex min-w-0 items-center justify-between gap-4"><span class="min-w-0 break-words">Software</span><span aria-hidden="true" class="font-mono text-body text-white/28 transition-transform group-hover:translate-x-1">/</span></span></a>
      … same anchor/spans for: /#hardware "Hardware", /#how-it-works "Research Agent", /blog "Blog", /agent-harness-atlas "Atlas", /developers "Developers" …
    </div>
    <div class="mt-auto pt-10">
      <p class="mb-3 font-mono text-label-mono uppercase text-white/35">Direct</p>
      <a class="inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none" href="/contact">Contact</a>
    </div>
  </nav>
</div>
```
(The 6 drawer anchors share one class string; only `href` + label differ. In the source markup the "Developers" anchor lists `href` before `class` — irrelevant.)

**Hrefs (verbatim) and their mechanism:**

| Link | `href` | What a click does (verified live unless noted) | Clone href at build |
|---|---|---|---|
| Logo | `/` | Next `<Link>` to `/`; when the URL currently has a hash (e.g. `/#software`) it route-transitions and smooth-scrolls to `scrollY 0`; when already at `/` it does **nothing** (Next: same URL → no scroll) | `/` |
| Software | `/#software` | Next `<Link>` hash nav on the same page → smooth scroll (see below) → `#software` top lands at viewport y=0 (scrollY 2151 @1440) | `/#software` |
| Hardware | `/#hardware` | same; `#hardware` top at scrollY 4424 @1440 | `/#hardware` — **dead in clone** (Hardware section intentionally not built; flag) |
| Research Agent | `/#how-it-works` | same; `#how-it-works` top at scrollY 6011 @1440 | `/#how-it-works` |
| Blog | `/blog` | Next client route transition (marker survived → no document reload; title becomes "Blog · BIOS") | `https://ai.bio.xyz/blog` |
| Atlas | `/agent-harness-atlas` | in-app route (same `<Link>` pattern; **not click-tested**, `[UNVERIFIED]`) | `https://ai.bio.xyz/agent-harness-atlas` |
| Developers | `/developers` | in-app route (not click-tested, `[UNVERIFIED]`; note `/developers` renders **no `<nav>` at all** — different chrome) | `https://ai.bio.xyz/developers` |
| Contact | `/contact` | Next client route transition (verified, desktop + drawer) | `https://ai.bio.xyz/contact` |
| Try BIOS | `https://chat.bio.xyz/` | ordinary full navigation, **same tab** (no `target`, no `rel`) | unchanged |
| Drawer rows / Contact pill | identical hrefs to the desktop links | same, plus the drawer closes (below) | as above |

Landing position of hash links: the section top sits flush at viewport y=0 — i.e. the section's first 50px is under the fixed bar. **No `scroll-margin-top`/`scroll-padding-top`** is set (computed `0px` / `auto` on `#software`, `#hardware`, `#how-it-works` and `html`). Arriving from another route (`/blog` → Software) I measured the top at ~86px after 6s, most likely due to late layout shift on the home page `[UNVERIFIED]`.

Smooth scrolling is the browser's native `html{scroll-behavior:smooth}` (compiled source: inside `@media (prefers-reduced-motion:no-preference)`). Observed 8000→2151 took ≈1.25s with a decelerating curve. Clicking a hash link when the URL already equals that hash (even when scrolled away) does **not** scroll (Next same-URL rule) — free with `next/link`, don't add a custom handler.

**Focusable / tab order**
- Desktop (≥800): logo → Software → Hardware → Research Agent → Blog → Atlas → Developers → Contact → Try BIOS → page content (hamburger is `display:none`, skipped). Measured: 9 stops.
- Mobile (<800), closed: logo → Try BIOS → hamburger → page content (drawer link elements don't exist).
- Mobile, open: focus is trapped in the drawer: Software → Hardware → Research Agent → Blog → Atlas → Developers → Contact → *wraps* to Software; Shift+Tab from Software → Contact. The logo, Try BIOS and hamburger are **not** in the cycle (they stay mouse-clickable).
- No `tabindex` anywhere; no skip-link (first Tab stop on load = logo link).
- Landmarks: outer `nav[aria-label=Primary]`, inner (drawer) `nav[aria-label=Mobile]` (nav-in-nav) inside `dialog[aria-label="Mobile navigation"]`. The `/` glyph spans are `aria-hidden="true"`; both logo SVGs are `role="img"` with `aria-label` ("BIOS symbol" / "BIOS") inside a link that itself has `aria-label="BIOS home"` (the link label wins for AT); hamburger SVG is `aria-hidden`.
- `aria-controls="mobile-nav"` points at an id that **does not exist while closed** (drawer unmounted). `<button>` computed `cursor: default` (Tailwind preflight) — do not add `cursor-pointer`; links are `cursor: pointer`.

**Layout facts that matter to component boundaries** (from elements dumps; see `layout.md` for full numbers): nav 50px at all widths; inner container `max-w-[1440px]` + `mx-auto` only ≥800 (verified at 1600/1920/2560: container x = 80/240/560, width 1440, nav bg + hairline span full viewport width); logo link 144.1px wide at ≥1024 (`lg:pl-4`), 160.1px at 800–1023 (`tablet:pl-8`), 140.1px <800 (`pl-3`); mark 18.125×20 and wordmark 74.97×16 at every width.

---

### Interaction states — measured, not assumed

Timing facts common to all states (`document.getAnimations()` while hovering): every hover/focus colour change is a **`CSSTransition`, duration 150ms, delay 0, easing `cubic-bezier(0.4, 0, 0.2, 1)`** (Tailwind default; `transition-colors` = colour, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*; `transition-[filter]` = filter only; `transition-transform` = transform, translate, scale, rotate). Hover variants compile to `@media (hover:hover)` (Tailwind v4 default), so they don't fire on touch.

**Scroll-driven state: none.** Bar style (`position:fixed; z-index:30; height 50px; background rgb(10,10,10); box-shadow` = only `rgba(255,255,255,0.1) 0 -1px 0 0 inset`; opacity 1; `backdrop-filter:none`) was identical at `scrollY` 0 / 200 / 2000 / 6000 / 9000. **No scroll-spy / active-link state:** after scrolling to each of `#software`, `#hardware`, `#pipeline`, `#how-it-works`, `#blog`, `#faq`, every link's computed bg/colour/className length was identical to `scrollY 0`; no `aria-current` or `data-active` ever appears. Do not build one.

#### Desktop (≥800px)

| Element | State | Trigger | Change | Timing |
|---|---|---|---|---|
| Logo link (`r0.0.0.0`) | rest / hover | — / pointer | **no visual change** (`hover.json`: "NO visible computed-style change"; no `hover:` classes) | — |
| Logo link | focus-visible | Tab | browser-default focus ring (`outline: auto 1px`, Chromium) — the class string has no focus style | instant |
| Text link ×7 (`r0.0.0.1.*`) | rest | — | `background-color: rgba(0,0,0,0)`, `color: rgb(255,255,255)`, `filter:none` | — |
| Text link | hover | pointer | `background-color` → `rgba(255,255,255,0.07)` (computed `oklab(0.999994 0.0000455678 0.0000200868 / 0.07)`); **text colour unchanged** (white) | 150ms, `cubic-bezier(0.4,0,0.2,1)`; hover-out reverses with the same timing |
| Text link | focus-visible | Tab | same 7% white bg; `outline-style: none` (**no ring** — bg tint is the only focus indicator) | 150ms |
| Text link | active / visited | — | none | — |
| CTA `Try BIOS` (`r0.0.1.0`) | rest | — | `background rgb(237,236,236)` (#edecec), `color rgb(19,18,10)` (#13120a), `filter:none` | — |
| CTA | hover | pointer | `filter: none → brightness(1.08)` (≈ white; text colour unchanged) | 150ms, same easing, `transition-[filter]` |
| CTA | focus-visible | Tab | browser-default focus ring (`outline: auto 1px`); **no** brightness change | instant |
| CTA | click | — | external navigation to `https://chat.bio.xyz/`, same tab | — |

Hover language note: the nav's link hover is a **background** swap (7% white), not the "filter only" language RECON claims site-wide — only the CTA uses `filter`.

#### Mobile / tablet (<800px) — hamburger + drawer

**Hamburger button** (`r0.0.2.0`, 50×50, at x=340 @390 / x=718 @768, rightmost element):

| State | Trigger | DOM / style |
|---|---|---|
| closed | default | `aria-label="Open menu"`, `aria-expanded="false"`, icon = 3 horizontal lines (`(3,6)-(17,6)`, `(3,10)-(17,10)`, `(3,14)-(17,14)`), colour white, no bg, `cursor: default` |
| open | click / Enter / Space | `aria-label="Close menu"`, `aria-expanded="true"`, icon = X (`(5,5)-(15,15)`, `(15,5)-(5,15)`). Icon swap is a React re-render (same tick as the aria change) — **no rotate/morph transition** |
| hover | pointer | no change (no hover classes) |
| focus-visible | keyboard | `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[#0a0a0a]` → computed `box-shadow: rgba(0,0,0,0) 0 0 0 0, rgba(0,0,0,0) 0 0 0 0, rgb(10,10,10) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px` (2px `#0a0a0a` gap + 2px white ring), instant |

**Opening** (mouse click, Enter or Space on the button — all identical), all in one commit at t=0:
1. `div#mobile-nav` is **inserted** as the button's next sibling inside `div.tablet:hidden`.
2. `document.body.style.overflow = "hidden"` (`<body style="overflow: hidden;">`; `html` untouched; no scrollbar-gap compensation).
3. Button label/expanded/icon flip.
4. Focus moves to the **first drawer link ("Software")**. `:focus-visible` matches (ring shows) only when opened by keyboard; after a mouse open it is focused but ring-less.
5. Drawer plays `animate-fade-in`: **CSSAnimation `fade-in`, 400ms, `ease-out`, delay 0, fill `both`, `opacity 0 → 1`** — the *only* thing that animates (no transform/slide, bar untouched). It is the un-gated `animate-fade-in` (not `motion-safe:`), so it **still plays with `prefers-reduced-motion: reduce`** (verified: animation present, 400ms). Drawer `y=50`, `height = viewport − 50` (794 @844, 974 @1024), `x=0`, `width=100vw`, opaque `rgb(5,6,8)` (#050608) — the page behind is not visible.

**Closing:**

| Path | Result |
|---|---|
| Click hamburger (now "Close menu") | drawer unmounts immediately; `body[style]` becomes empty (`style=""`); focus stays on the button (no ring after mouse) |
| **Escape** key | closes from *any* focus location (verified with focus on a drawer link, on the hamburger, and with nothing focused → document-level `keydown`); **focus returns to the hamburger** (`:focus-visible` ring visible since keyboard) |
| Click any drawer row or the Contact pill (or Enter on a focused row) | drawer closes and the navigation proceeds (route transition for `/blog`, `/contact`; smooth hash scroll for `#software`, etc.); focus is on the hamburger button afterwards (on route changes the page re-renders and focus goes to `<body>`) |
| Click the logo while open | navigates to `/` but **the drawer stays open** and the body lock stays (verified) — the logo has no close handler |
| Click blank drawer area / "backdrop" | **nothing** (no backdrop element; verified click at (200,600) @390 leaves it open) |
| Click `Try BIOS` (visible above the drawer) | external navigation; drawer not involved |
| Resize ≥800 while open | drawer + button are hidden by the `tablet:hidden` ancestor, but **state stays open**: `body{overflow:hidden}` persists → **page cannot scroll at desktop width** (verified at 900 & 1000: wheel leaves `scrollY 0`), and shrinking back to 390 shows the drawer still open. Source bug; no resize/matchMedia listener exists |

**Exit animation: none** — after Escape the element is gone within one frame (sampled: present at t=11ms, gone at 235ms; no opacity fade-out).

**Focus trap** (measured with 12 Tabs + 3 Shift+Tabs): Software → Hardware → Research Agent → Blog → Atlas → Developers → Contact → Software …; Shift+Tab from Software → Contact. No `inert`/`aria-hidden` on the rest of the page; the page behind is simply covered and scroll-locked.

**Drawer scroll:** panel is `overflow-y-auto`; inner `nav` is `min-h-full flex flex-col`, and the Contact block is `mt-auto pt-10`, so on tall viewports "Direct"+Contact sit pinned to the bottom (`y=745.7` label, pill `y=772 h=44` @390×844; `y=925.7`/`952` @768×1024), and on short ones they flow after the list and the panel scrolls (390×500: `scrollHeight 569 > clientHeight 450`, pill at y≈547 → scrolls into view). Wheel over the drawer never scrolls the page behind (page locked).

**Drawer link rows:**

| Element | State | Change | Timing |
|---|---|---|---|
| Row `a` (6×) | rest | `color rgb(255,255,255)`; `/` glyph `rgba(255,255,255,0.28)`, `translate: none`; `border-bottom: 1px solid rgba(255,255,255,0.10)`; row box `padding 16px 0`; label `font-display` `clamp(1.875rem,8vw,2.75rem)`, `leading-[1.05]` → 31.2px/32.76px @390, 44px/46.2px @768 (row heights 65.75 @390, 79.2 @768) | — |
| Row | hover | text `color → rgba(255,255,255,0.7)` (`hover:text-white/70`); the `/` glyph `translate: 0 → 4px` (`group-hover:translate-x-1`); border unchanged | 150ms `cubic-bezier(0.4,0,0.2,1)` each |
| Row | focus-visible | `outline-none` + `ring-2 ring-white ring-offset-2 ring-offset-[#050608]` → `box-shadow …, rgb(5,6,8) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px` | instant (ring) |
| Contact pill | rest | `h-11` (44px), `w-full` (342 @390, 720 @768), `rounded-full`, `border 1px rgba(255,255,255,0.2)`, transparent bg, `color #fff`, `font-mono text-label-mono uppercase` (11px, `letter-spacing 1.54px`) | — |
| Contact pill | hover **and** focus-visible | bg → `rgb(255,255,255)`, border → `rgb(255,255,255)`, text → `rgb(0,0,0)`; focus has `outline-none`, **no ring** | 150ms same easing (bg, 4 border sides, colour) |

#### Breakpoint answer (verified by a 1440→320 sweep, 42 widths incl. 799/800/1023/1024/389/390)

The bar/hamburger switch is **`tablet:` = min-width 800px** (flips exactly between 799 and 800) — *not* `lg:`. `lg:` (1024px) only changes paddings: link `px-3→px-6`, logo `tablet:pl-8→lg:pl-4`, CTA wrapper `tablet:pr-8→lg:pr-4`. The drawer therefore exists only **<800px**.

| Viewport | Bar |
|---|---|
| ≤799 | links hidden, hamburger visible (50×50), CTA visible and right-aligned next to it; logo `pl-3`. CTA font 14px ≥390px, **11px <390px** (`phone:` = `min-width:390px`, see flags) |
| 800–1023 | 7 links inline (`px-3`), hamburger hidden, logo `pl-8`; "Research Agent" wraps to 2 lines below ≈960px; CTA is pushed past the right edge (clipped) at ≈800–876px (e.g. right edge 877 @800–896) |
| ≥1024 | links `px-6`, logo `pl-4`; "Research Agent" wraps ≈1024–1095px; at 1024 the CTA right edge is 1029 (5px clipped); from ≈1120 everything fits (1440: CTA 1301.1→1424) |
| >1440 | content stays 1440 wide, centred; bar bg/hairline stay full width |

These wrap/clip artefacts are **source behaviour** that falls out of the verbatim classes (`flex` row, no `whitespace-nowrap`, CTA `shrink-0`, wrapper `min-w-0`). Reproduce, don't fix. Screenshots for reference: `shot-1024-r0.png` shows the wrap.

---

### Animation / canvas / Lottie / SVG-motion analysis

There is **no canvas, Lottie, SVG-SMIL/CSS motion or rAF/JS animation in this unit** (`anims.json`: no running animations, no `@keyframes` used at load; the logo mark is the *static* `BiosMark`, not `BiosMarkAnimated`). The only motion:

1. **Drawer fade-in** — `animation: .4s ease-out both fade-in` with `@keyframes fade-in{0%{opacity:0}to{opacity:1}}` (compiled: `.animate-fade-in{animation:.4s ease-out both fade-in}`). CSS-only, plays on mount, no exit animation, not reduced-motion-gated. Reproduce in Tailwind v4 with `@theme { --animate-fade-in: fade-in .4s ease-out both; @keyframes fade-in { 0% {opacity:0} 100% {opacity:1} } }` (the clone has no such token yet — see flags).
2. **Hover/focus colour transitions** — 150ms `cubic-bezier(0.4,0,0.2,1)` (above).
3. **Hash-link smooth scroll** — native `scroll-behavior:smooth` on `html` (`prefers-reduced-motion: no-preference` only).

Pseudocode for the client island (no source JS is reproduced; behaviour measured above):

```
MobileMenu({ links, contact }):
  open = useState(false)
  btnRef, panelRef
  close = () => setOpen(false)                       // link onClick, Escape, button toggle
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = "hidden"
    panelRef.querySelector("a")?.focus()             // first link, always
    onKey(e):
      if e.key == "Escape": close(); btnRef.current?.focus()
      if e.key == "Tab":                               // trap among the 7 drawer <a>
         items = panelRef.querySelectorAll("a"); first=items[0]; last=items.at(-1)
         if e.shiftKey && document.activeElement == first: e.preventDefault(); last.focus()
         else if !e.shiftKey && document.activeElement == last: e.preventDefault(); first.focus()
    document.addEventListener("keydown", onKey)      // document-level, works with any focus
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", onKey);
                   /* focus returns to btnRef on every close */ }
  }, [open])
  render: <div className="tablet:hidden"> <button aria-expanded aria-controls="mobile-nav" …/>  {open && <div id="mobile-nav" role="dialog" …>…</div>} </div>
```
Not present in source (intentionally omitted from the pseudocode): body scroll-position preservation, inert siblings, matchMedia auto-close, exit transition. Optional deviation: add `matchMedia("(min-width: 800px)")` listener that calls `close()` — fixes the stuck scroll-lock without any visible change in normal use (record it as a deliberate deviation if adopted).

---

### Content (verbatim)

DOM order, desktop closed state (`content.txt` is the closed bar only): `Software` · `Hardware` · `Research Agent` · `Blog` · `Atlas` · `Developers` · `Contact` · `Try BIOS`. (The logo has no text — only SVGs with the labels below.)

Accessible names / hidden strings:
- `<nav aria-label="Primary">`
- Logo link: `aria-label="BIOS home"`; SVG 0: `role="img" aria-label="BIOS symbol"`; SVG 1: `role="img" aria-label="BIOS"`
- Hamburger: `aria-label="Open menu"` (closed) / `aria-label="Close menu"` (open); `aria-controls="mobile-nav"`; `aria-expanded="false|true"`
- Drawer (open only): `role="dialog" aria-modal="true" aria-label="Mobile navigation"`; inner `<nav aria-label="Mobile">`
- Drawer text in DOM order: `Software` `/` · `Hardware` `/` · `Research Agent` `/` · `Blog` `/` · `Atlas` `/` · `Developers` `/` (each `/` is an `aria-hidden` glyph span) · `Direct` (`<p>`, rendered uppercase via `uppercase` → "DIRECT") · `Contact` (rendered uppercase → "CONTACT"). **No "Contact" row in the list — only the pill.**
- No `alt`, `title`, tooltip or `aria-current` text anywhere in the unit.
- Hrefs / `target` / `rel`: see the table above (none of the links has `target` or `rel`).

---

### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `svgs/0.svg` (BIOS mark, `viewBox 0 0 29 32`, 1 path) | logo, left | Covered by `BiosMark` in `clone/src/components/icons.tsx` — **path `d` string verified byte-identical**; default classes `h-5 w-auto`, `role="img" aria-label="BIOS symbol"`, `fill="currentColor"` also match. Use as-is; do **not** use `BiosMarkAnimated` (that's a different, animated variant) | 18.125×20 at (16,15) @≥1024; (12,15) @<800 | n/a (inline svg) |
| `svgs/1.svg` (BIOS wordmark, `viewBox 0 0 74.9841 16`, 4 paths) | logo, right | Covered by `BiosWordmark` — all 4 path strings verified identical, `fillRule/clipRule` are the camel-cased equivalents; defaults `h-4 w-auto`, `aria-label="BIOS"` match | 74.97×16 at (44.1,17) @≥1024; (40.1,17) @<800 | n/a |
| `svgs/2.svg` (hamburger, 20×20 stroke icon) | hamburger closed | **NEEDED — author inline** (not covered by `icons.tsx`; **not** Lucide `Menu` — Lucide is 24×24 with lines at y=6/12/18, this is 20×20 with lines at y=6/10/14, stroke 1.5, round caps). Source: `<line x1="3" y1="6" x2="17" y2="6"/><line x1="3" y1="10" x2="17" y2="10"/><line x1="3" y1="14" x2="17" y2="14"/>` on `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">` | 20×20 at (733,15) @768; (355,15) @390 | n/a |
| Close "X" icon (not in `svgs/` — only exists when open) | hamburger open | **NEEDED — author inline**, same `<svg>` attributes as above with `<line x1="5" y1="5" x2="15" y2="15"/><line x1="15" y1="5" x2="5" y2="15"/>` | 20×20 | n/a |
| Screenshots | reference | `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png` (open state, saved) | 390×844, 768×1024 | — |

No raster images, fonts, or `clone/public/` assets are needed. Fonts used: Red Hat Mono (`font-mono`, links/CTA/glyph/eyebrow/pill) and `font-display` (drawer row labels → clone `font-heading` stand-in).

---

### Suggested file/component breakdown

```
clone/src/components/nav/
  nav-links.ts     // export const NAV_LINKS = [{label:"Software",href:"/#software"}, … "Contact" (7, verbatim hrefs)]
                   // export const DRAWER_LINKS = NAV_LINKS.slice(0, 6)   // Contact is the pill
                   // export const CTA = { label:"Try BIOS", href:"https://chat.bio.xyz/" }
  Nav.tsx          // SERVER component: <nav> bar, logo (BiosMark+BiosWordmark), 7 desktop links, CTA, <MobileMenu/>
  MobileMenu.tsx   // "use client": div.tablet:hidden + button + {open && drawer}; owns state, effects, focus trap
  (optional) MobileDrawer.tsx  // presentational; rendered by MobileMenu
```
- **Client boundary:** exactly `MobileMenu` (the `<div className="tablet:hidden">` island). Everything else — bar, logo, 7 links, CTA — is static and stays a server component. Pass `DRAWER_LINKS`/contact as props or import the const inside the client file.
- Place `<Nav/>` as the first child of the page/layout shell (source: inside `div#hero.relative`, which is not a stacking context, so `z-30` competes in the root context — keep `z-30` on the nav itself and the drawer's `z-20` inside it).
- Use `next/link` for in-page/route hrefs (source uses Next Link: hash scroll + client transitions); plain `<a>` for `https://…` hrefs.
- Add the drawer's `onClick={close}` to every drawer link **and** the Contact pill (the source closes on click; if the clone's `Nav` sits in a layout that persists across routes, this is what resets the state — in the source each page renders its own `<nav>`, so route changes remount it).

---

## Flags for merge

1. **BLOCKING (confirmed independently; same as `typography.md`/`spacing.md`):** the source's `phone:` variant is `@media (min-width:390px)` (every `.phone\:*` rule in the compiled sheet sits in it; measured CTA 11px at 384 → 14px at 390 and 14px at 1440), but `clone/src/app/globals.css` and `docs/qa/sections/README.md` define it as `max-width: 799px`. With the clone's version "Try BIOS" (`text-label-mono … phone:text-body`) renders 11px at ≥800. Fix once, project-wide: `--breakpoint-phone: 24.375rem` in `@theme`, delete the `@custom-variant phone` block, then re-audit `phone:` usages in `how-it-works/` and `software/`.
2. **Clone is missing utilities this unit needs:** `text-body` (14px/1.65), `text-label-mono` (11px/1.3/0.14em), `font-display` (map to `font-heading`), and `animate-fade-in` + `@keyframes fade-in` (`0%{opacity:0}to{opacity:1}`, `.4s ease-out both`). `grep` of `globals.css` finds none of them (`tw-animate-css` does not define `animate-fade-in` `[UNVERIFIED]` — check before assuming). Also `text-white/28` (an off-scale opacity) works natively in Tailwind v4.
3. **`#hardware` anchor is dead in the clone** (Hardware section intentionally skipped): the "Hardware" links (desktop + drawer) will do nothing on the built page. Keep the verbatim `/#hardware` href, or the merger may choose `https://ai.bio.xyz/#hardware`.
4. **Source bugs/quirks to reproduce (or knowingly deviate):** (a) resizing ≥800 with the drawer open leaves `body{overflow:hidden}` stuck — recommended deviation: close on `matchMedia("(min-width:800px)")`; (b) logo click while open doesn't close the drawer; (c) at 800–876px and 1024–1028px the CTA is clipped by the viewport and "Research Agent" wraps at 800–~960 / 1024–~1095 — pure class-string consequences, do not "fix"; (d) drawer fade-in ignores `prefers-reduced-motion`; (e) no exit animation, no backdrop.
5. **Scroll behaviour:** clone `globals.css` sets `html{scroll-behavior:smooth}` unconditionally; the source wraps it in `@media (prefers-reduced-motion:no-preference)`. Minor deviation to align.
6. **README/`RECON.md` corrections:** "drawer below ~1024px" is wrong — it is **<800px** (`tablet:`). "Hover is uniformly a `filter` transition" is wrong for the nav text links (7% white **background** tint; only the CTA uses `filter: brightness(1.08)`). "Contact pill CTA at the bottom of the drawer" is right, but Contact is **not** also a list row in the drawer. "Try BIOS stays visible in the top bar" is right at every width.
7. **Not verified:** click behaviour of `Atlas` and `Developers` (assumed identical `<Link>` route transitions); `/developers` renders no `<nav>` at all (different chrome) — irrelevant for the home-page clone; landing offset of `/blog → /#software` (~86px measured after 6s, likely late layout shift); millisecond-level hover/fade traces (machine too loaded for frame sampling — durations/easings are from `getAnimations()` and compiled CSS); iOS/touch-specific behaviour (no `touch-action`, no `dvh` — drawer uses `top-[50px] bottom-0` insets).
8. **Cross-dimension notes:** drawer bg is `#050608` (bar is `#0a0a0a`); drawer link labels are `font-display` (twkEverett → `font-heading` stand-in, so their measured widths will differ); `<html>` needs `antialiased`; nav is `fixed` so it reserves no space — the hero handles its own top offset (Layout agent).
