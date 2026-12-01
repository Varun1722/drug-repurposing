# chat-auth — Spec (`/login`, the logged-out auth page of chat.bio.xyz)

> **Lean spec (single author, no dimension sub-agents)** — chosen by the user in Phase 3: the page is
> three small units and the source markup is captured verbatim. Units: **`LoginPanel`** (left column),
> **`MoleculePanel`** (right panel), **`ThemeToggle`**, plus the page shell + theme boot in `ChatAuth`.
>
> **Sources (all under `docs/chat/`):** `qa/dom.html` (verbatim markup, exact class strings) ·
> `qa/interaction-sweep.json` (tokens light+dark, geometry at 11 viewports, states, keyframes, canvas
> behaviour) · `qa/styles.json` · `RECON.md` (incl. the Phase 2 log) · `screenshots/{desktop,tablet,mobile}.png`,
> `screenshots/state-*.png`, `screenshots/canvas-*.png`. Values are **computed px from the live page at
> 1440×900, light, unless a breakpoint/theme is stated**. Anything I could not observe is marked **[INFERRED]**.
>
> **Already built in Phase 2 (do not redo):** `.chat-auth` / `.chat-auth.dark` tokens (`chat-auth.css`),
> `@custom-variant dark (&:is(.dark *))` + the three entrance keyframes/utilities (`globals.css`),
> `content.ts`, `icons.tsx`, `index.ts`, `/chat/page.tsx`, `public/chat/2FHA.pdb`. `ChatAuth.tsx` is a
> placeholder that Phase 4 replaces.

## 0. Decisions & resolved discrepancies

| # | Decision | Source |
|---|---|---|
| D1 | **Visual clone only.** No Privy/OAuth/network. Google + GitHub are inert `type="button"`; the form `preventDefault`s. | user, Phase 1 |
| D2 | **HOUSE, not BIOS** in every string (`content.ts`). The top-left mark stays (no text in it). | user, Phase 1 |
| D3 | Route is **`/login`** — the source's root route (`/` is the homepage here). *Changed during Phase 4:* this spec first said `/chat`, but the sibling session (logged-in UI) took `/chat` for its shell, matching the source's own `/chat`, and moved this page to `/login`. Nav "Try HOUSE" → **`/login`** (user's choice, applied in Phase 5 in `nav/content.ts` `NAV_CTA`; it renders through `next/link`, so it is a client-side navigation). The page has no nav/footer of its own. | RECON, sibling session |
| D4 | Theme lives on the **`.chat-auth` wrapper**, not `<html>`/`:root` (the rest of the clone is permanently dark). `dark:` utilities work through the class-based variant. | Phase 2 |
| D5 | Logo = existing **`BiosMark`** (same outline as `bios-mark.svg`, IoU 0.998), recoloured with `text-foreground`. No CSS-mask file needed. | Phase 2 |
| D6 | **H1 uses `font-bold` (700), not the source's `font-semibold`.** The source asks for 600 but its only loaded twkEverett faces are 400/700, so it *paints* Bold; Space Grotesk has a real 600, so `font-bold` is what matches. Same reasoning as the blog's D4. | sweep `fonts.loaded` |
| D7 | The right panel shows **PDB 2FHA (human ferritin, octahedral 24-mer) rendered by NGL**, with live **"HOUSE"** text over it, instead of the three.js fluid + baked "B/OS". | user |
| D8 | "HOUSE" text: **Fraunces 600, theme foreground colour, soft halo in the panel colour** (user pick). Not the source's chrome/cyan wordmark. | user, Phase 3 |
| D9 | `theme` is stored in `localStorage` under the source's key **`theme`** (`"light"`/`"dark"`); with nothing stored it follows `prefers-color-scheme`. | sweep `themeBoot` |
| D10 | Reuse `useAnimationActivity` from `sections/hero/` (in-view ∧ tab-visible ∧ ¬reduced-motion) to gate the NGL spin. Do not modify `HeroMolecule`; `MoleculePanel` is its own unit. | `HeroMolecule.tsx` |

## 1. Layout

### 1.1 Shell (`ChatAuth`, server component)

```
<div class="chat-auth" suppressHydrationWarning>          ← token scope; gets `.dark` from the boot script
  <script dangerouslySetInnerHTML={BOOT} />               ← sets .dark before first paint (see §5.6)
  <main class="flex h-[100dvh] w-full flex-col overflow-hidden bg-background md:flex-row md:gap-3 md:p-4">
    <LoginPanel />                                        ← left column
    <MoleculePanel />                                     ← right panel, display:none < 768px
    <ThemeToggle />                                       ← fixed, bottom-left
  </main>
</div>
```

- Root layout already gives `<body class="min-h-full flex flex-col">`; `h-[100dvh]` makes the page exactly
  viewport-high, so **the document never scrolls** (verified `scrollHeight == innerHeight` at all 11 sizes).
- The source also has an empty `sonner` notifications `<section>` and a hidden Privy iframe — **omit both**.

### 1.2 Left column (`LoginPanel`) — verbatim markup

```
div.flex.min-h-0.w-full.flex-col.md:w-[360px].md:flex-none
├─ div.flex.shrink-0.items-center.px-6.pt-6.md:pt-8                          ← logo row
│  └─ a[href=/][aria-label="HOUSE"].inline-flex.transition-opacity.hover:opacity-70
│     └─ BiosMark (aria-hidden, class "size-6 text-foreground animate-logo-spin-in")
└─ div.flex.min-h-0.flex-1.animate-sidebar-slide-in.flex-col.overflow-y-auto.px-6.pt-8.pb-10   ← scroller
   ├─ div.mt-12.w-full.max-w-sm.shrink-0
   │  ├─ h1.font-bold.text-2xl.text-secondary-foreground.tracking-tight          "Log in or sign up"
   │  └─ p.mt-2.text-muted-foreground.text-sm.leading-relaxed                    subcopy
   └─ div.flex.min-h-0.flex-1.flex-col.justify-center.py-8
      └─ div.w-full.max-w-sm
         ├─ div.flex.flex-col.gap-1.5
         │  ├─ div.flex.w-full.flex-col.gap-1.5 > button (Google)
         │  └─ div.flex.w-full.flex-col.gap-1.5 > button (GitHub)
         ├─ div.my-5 > div.relative
         │  ├─ div.absolute.inset-0.flex.items-center > div.w-full.border-border.border-t
         │  └─ div.relative.flex.justify-center.text-xs > span.bg-background.px-3.text-muted-foreground.uppercase.tracking-wider   "OR"
         └─ form.flex.w-full.flex-col.gap-1.5 > input + button[type=submit]
```

**Button class string** (all three buttons; `AuthButton` helper — this is the source's shadcn Button verbatim, **not**
the clone's `ui/button.tsx` variants):

```
inline-flex items-center whitespace-nowrap transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50
[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none
focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]
aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive
px-4 py-2 h-12 w-full justify-center gap-3 rounded-full border border-border bg-transparent
font-medium text-secondary-foreground text-sm hover:bg-muted hover:text-secondary-foreground dark:hover:bg-white/5
```

**Input class string:**

```
w-full min-w-0 border border-input bg-transparent py-1 shadow-xs outline-none transition-[color,box-shadow]
selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent
file:font-medium file:text-foreground file:text-sm placeholder:text-muted-foreground
disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30
focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50
aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40
h-12 rounded-full px-5 text-sm
```
Attributes: `type="email" autoComplete="email" placeholder="Email Address" aria-label="Email address"`.

**Icon sizing trap (measured):** the GitHub svg must be **16×16** (`size-4`; the source's `h-[18px]` loses to the
button's `[&_svg:not([class*='size-'])]:size-4`), while the Google glyph is **18×18** — in the source it is an `<img>`
the svg rule never touches, so the clone's inline `GoogleIcon` uses `size-[18px]` to opt out. Both are already
handled in `icons.tsx`.

### 1.3 Right panel (`MoleculePanel`) — verbatim markup

```
div.relative.hidden.min-w-0.flex-1.flex-col.md:flex
└─ section[aria-hidden].relative.flex.min-h-0.flex-1.animate-panel-slide-in.flex-col.overflow-hidden.rounded-[28px].border.border-border.bg-card.h-full
   ├─ div.pointer-events-none.absolute.inset-0
   │     .bg-[radial-gradient(ellipse_80%_60%_at_50%_40%,var(--info)_0%,transparent_55%)].opacity-[0.07].dark:opacity-[0.12]
   └─ div.relative.flex.min-h-0.flex-1.items-center.justify-center.px-6.py-10.md:px-10.lg:px-12
      └─ div[aria-hidden].relative.aspect-square                                      ← the square "stage box"
            .size-[min(480px,88vw)] .sm:size-[min(540px,78vw)]
            .lg:size-[min(620px,min(58vh,52vw))] .xl:size-[min(680px,min(62vh,48vw))]
         ├─ div.chat-molecule  (NGL host, absolute inset-0, blend mode — see §5.4)   ← box also gets `shrink-0` (below)
         └─ span.chat-molecule-wordmark  "HOUSE"  (absolute, centred, pointer-events-none, select-none)
```

The source's box contains one `<canvas>` sized `[&_canvas]:h-full [&_canvas]:w-full`; the NGL canvas fills the host the same way.

**One deviation from the source classes — `shrink-0` on the box (found in Phase 4).** In the source the box holds a `<canvas>` with an inline pixel width, which gives the flex item a min-content width, so it never shrinks below its `size-[…]`. The clone's box has no such child, so at 768–943px (panel narrower than 540px) it shrank to 314px wide instead of staying 540 and clipping. `shrink-0` restores the source's rect exactly (verified at 800×900 and 768×1024).

### 1.4 Theme toggle

`<button type="button" aria-label="Toggle theme">` with class
`fixed bottom-6 left-6 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border/70 bg-background text-foreground transition-colors hover:bg-muted/40 dark:hover:bg-white/5`.
Render **both** icons and switch them with CSS so there is no state-dependent flash: `<MoonIcon className="dark:hidden" />` `<SunIcon className="hidden dark:block" />` (light shows the moon, dark shows the sun).

### 1.5 Breakpoints (Tailwind defaults: `sm` 640, `md` 768, `lg` 1024, `xl` 1280)

| Viewport | Right panel | Left column | Canvas box | Notes |
|---|---|---|---|---|
| < 768 | `display:none` | full width, content `max-w-sm` (384), left-aligned; logo row `pt-6` (24) | — | NGL **not mounted**. Toggle still bottom-left. Content top-aligned, blank below. |
| 768 – 943 | 364 → 539 wide (viewport − 404) | 360, `md:p-4`, gap 12 | **540** (`sm:` rule) | Box is wider than the panel → **clipped by `overflow-hidden`** on both sides. Source quirk, keep it. |
| 944 – 1023 | ≥ 540 wide | same | 540 | box fits again |
| 1024 – 1279 | | | `min(620, min(58vh, 52vw))` | `lg:` |
| ≥ 1280 | | | `min(680, min(62vh, 48vw))` | `xl:` |

Box size checks (width = height): 1920×1080 → 670 · 1440×900 → 558 · 1440×700 → 434 · 1280×720 → 446 · 1024×768 → 445 · 800×900 → 540 · 768×1024 → 540.
Panel inner padding: `px-6 py-10` → `md:px-10` → `lg:px-12`.

## 2. Typography (computed, light, 1440)

| Element | Family | Size / line-height | Weight | Letter-spacing | Colour token |
|---|---|---|---|---|---|
| h1 | `var(--font-display)` (Space Grotesk stand-in for twkEverett) | 24 / 32 | **700** (D6) | −0.6px (`tracking-tight`) | `--secondary-foreground` |
| subcopy | Geist | 14 / 22.75 (`leading-relaxed`) | 400 | normal | `--muted-foreground` |
| buttons | Geist | 14 / 20 | 500 | normal | `--secondary-foreground` |
| input text | Geist | 14 / 20 | 400 | normal | `--foreground` |
| placeholder | Geist | 14 / 20 | 400 | normal | `--muted-foreground` (`rgb(113,113,122)`) |
| "OR" | Geist | 12 / 16 | 400 | 0.6px, `uppercase` | `--muted-foreground` |
| "HOUSE" (panel) | Fraunces | `12cqw` of the stage box (≈ 67px at 558) **[tune in Phase 4]** | 600 | `0.1em` | `--foreground` |

Measured text extents to match (±10% with the stand-in font): h1 185.5 × 29 at (40, 153); "Continue with Google" 140.98 wide;
"Continue with GitHub" 139.14; "Continue with email" 129.64. Button content is centred: icon + 12px gap + text
(Google icon x=110.5, text x=140.5; GitHub icon x=112.42, text x=140.42).

## 3. Colors

Token values are in `chat-auth.css` (verified equal to the source in both themes). Usage:

| Surface | Light | Dark |
|---|---|---|
| page / `<main>` | `--background` `#fff` | `#000` |
| panel `bg-card` + 1px `border-border` | `#fff` / `#e4e4e7` | `#000` / `#333` |
| panel glow | `--info` `#3b82f6` @ **7%** opacity | `#60a5fa` @ **12%** |
| button / input border | `#e4e4e7` | `#333` |
| button hover fill | `--muted` `#f4f4f5` | `white/5` |
| input fill | transparent | `--input`/30 = `oklab(0.32109 … / 0.3)` |
| focus | border `--ring` `#8edc87` + 3px ring `rgba(142,220,135,.5)` | same |
| toggle | fill `--background`, border `border/70`, hover `muted/40` | hover `white/5` |
| logo mark | `--foreground` `#18181b` | `#fafafa` |
| ferritin ribbons | gradient `#8edc87 → #42a8d4` (HOUSE green → blue) | same |

`color-scheme` is `light` / `dark` on the wrapper (already in `chat-auth.css`). No backdrop-blur, no gradients other than the glow.

## 4. Spacing (reproduces the live y-coordinates at 1440×900 exactly)

```
main padding 16 ─ left column x=16, w=360 ─ gap 12 ─ panel x=388 … 1424
logo row:  16 (main p-4) + 32 (pt-8)                                   → mark y = 48   (24×24, x = 40)
scroller:  y = 72;  pt-8 (32) + mt-12 (48)                             → h1 y = 152  (h 32)
           + mt-2 (8)                                                  → subcopy y = 192 (3 lines × 22.75 = 68.25) → ends 260.25
actions:   `flex-1 justify-center py-8` inside scroller (pb-10)        → block is vertically CENTRED in the remaining space
           block height = 48 + 6 + 48 + (20 + 16 + 20) + 48 + 6 + 48 = 260
           1440×900: Google y = 422.13 · GitHub 476.13 · divider 544.13 (line 551.63) · input 580.13 · submit 634.13
           (each 48 tall; 6px gaps; divider my-5)
toggle:    fixed, left 24, bottom 24 → x = 24, y = viewport − 64 (40×40)
```
Because the actions block is centred, its y values move with viewport height (see `interaction-sweep.json → geometry`),
while logo / h1 / subcopy are pinned from the top. The scroller has `overflow-y-auto` for short viewports
(390×600: `scrollHeight 552 ≤ clientHeight 552`, no scroll needed).

## 5. Components, states, behaviour

### 5.1 Inventory

| Component | Kind | Client? | Notes |
|---|---|---|---|
| `ChatAuth` | shell | server | wrapper + boot script + `<main>` |
| `LoginPanel` | left column | **client** (email state) | contains `AuthButton` (local, non-exported), logo, heading, form |
| `MoleculePanel` | right panel | **client** | NGL + wordmark + glow |
| `ThemeToggle` | button | **client** | DOM-class toggle + `localStorage` |
| `icons.tsx`, `content.ts` | | | done in Phase 2 |

### 5.2 State matrix

| Element | rest | hover | focus-visible | active/typed | disabled |
|---|---|---|---|---|---|
| Google / GitHub | transparent, border `--border` | fill `--muted` (dark `white/5`) | border `--ring` + 3px ring/50 | — | — |
| email input | transparent (dark `--input`/30), `shadow-xs` | no visual change | border `--ring` + 3px ring/50 | text `--foreground` | — |
| submit | opacity **.5**, `pointer-events:none` | — (**cannot be hovered**: the `<form>` receives the pointer) | — | enabled when the field is non-empty: opacity 1, hover fill `--muted` | while empty |
| logo link | opacity 1 | opacity **.7** (0.15s) | default UA ring | — | — |
| toggle | `--background` | `muted/40` (dark `white/5`) | default UA ring | — | — |

Transitions: buttons `transition-all 0.15s cubic-bezier(.4,0,.2,1)`; input `color, box-shadow` 0.15s; logo `opacity` 0.15s.
Tab order = DOM order: logo → Google → GitHub → email → (submit, skipped while disabled) → toggle.

### 5.3 Email field behaviour

- `disabled` on the submit button while the input value is empty. **Any non-empty value enables it — no format validation**
  (`"abc"` enables it; observed). Whitespace-only was not tested **[INFERRED: treat as non-empty, like the source's
  plain `value.length`]**.
- `onSubmit={(e) => e.preventDefault()}` — D1. No network, no toast, no navigation.

### 5.4 MoleculePanel — NGL spec

Adapted from `HeroMolecule` (idle-deferred dynamic import, `ResizeObserver`, spin gated by activity), with light/dark handling added.

| Aspect | Spec |
|---|---|
| Structure | `CHAT_MOLECULE.pdbUrl` = `/chat/2FHA.pdb`, `stage.loadFile(url, { ext: "pdb", defaultRepresentation: false })` (the server labels `.pdb` as `application/vnd.palm`, so the extension must be forced). |
| Assembly | `assembly: "BU1"` on the representation. **Verified in a headless probe:** NGL parses `biomolDict.BU1` = **1 part × 24 matrices** from `REMARK 350` → the full 24-mer cage. |
| Representation | one `cartoon`: `sele: "protein"`, `assembly: "BU1"`, `colorScheme: "residueindex"`, `colorScale: ["#8edc87", "#42a8d4"]`, `aspectRatio: 4`, `subdiv: 8`, `opacity: 1`. Waters and the 2 Ca²⁺ are not drawn. Probe render (opacity .9) built in ≈1.5 s on software GL and reads as a round, hollow helix cage — see `scratchpad` probe / Phase 4 screenshots. |
| Stage | `new NGL.Stage(host, { backgroundColor, tooltip: false, quality: "medium" })`; `stage.autoView(0)` (the probe fills ≈86% of the box, comparable to the live orb's ≈86%); `stage.handleResize()` via `ResizeObserver`. |
| Theme | `backgroundColor` = **white in light, black in dark**, updated with `stage.setParameters({ backgroundColor })` when the wrapper's class changes (`MutationObserver` on `.chat-auth`). The host gets `mix-blend-mode: multiply` (light) / `screen` (dark) via `chat-auth.css` (`.chat-molecule`, `.chat-auth.dark .chat-molecule`) so the canvas' own background vanishes and the panel glow shows through. |
| Motion | spin **only while active** (`useAnimationActivity`): `stage.setSpin(active && !reducedMotion)` — NGL 2.5's `setSpin` takes only a boolean (Y axis, NGL's default speed), exactly as `HeroMolecule` does. **[tune]** if the default is too fast: swap the stage's spin animation via `stage.animationControls.spin([0, 1, 0], anglePerFrame)` (verify the exact call against the 2.5 typings in Phase 4). A stopped stage requests no frames. No pointer interaction (the live canvas has none) → host `pointer-events: none`. |
| Gate | mount NGL only at `(min-width: 768px)` (live-updating `matchMedia`, like `HeroMolecule`); `< 768` renders nothing because the panel is `display:none`. |
| Reveal | host fades `opacity 0 → 1` over 1.4s once `data-ready="true"` (same as `.hero-molecule`); `transition: none` under reduced motion. |
| Cleanup | disconnect observers, cancel the idle callback, and dispose the stage **only once `stage.tasks` is idle** (`stage.tasks.onZeroOnce(() => stage.dispose())`): disposing with tasks pending makes NGL's loader fire on destroyed signals ("Cannot read properties of undefined (reading 'length')"). |

**Wordmark (`.chat-molecule-wordmark`, D8):** absolutely centred in the box (`inset: 0; display: grid; place-items: center`), `font-family: var(--font-fraunces), Georgia, serif; font-weight: 600; font-size: 12cqw; letter-spacing: .1em; color: var(--foreground)`,
halo `text-shadow: 0 0 .35em var(--background), 0 0 .12em var(--background)` so it stays legible over the ribbons. Needs
`container-type: size` on the stage box for `cqw`. `pointer-events: none; user-select: none`. The ferritin cage has a
hollow 4-fold axis view, so the centre of the box is the calmest area of the image — place the text there.

### 5.5 ThemeToggle behaviour

`const w = e.currentTarget.closest(".chat-auth")`; `const dark = !w.classList.contains("dark")`; `w.classList.toggle("dark", dark)`;
`localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light")` inside `try/catch` (storage can throw). The icon is CSS-switched (§1.4).
The class is owned by the DOM (boot script + toggle), **not** by React props — so the wrapper has `suppressHydrationWarning` and
no component renders `className` from theme state.

### 5.6 Theme boot (prevents a light flash on dark systems)

First child of the wrapper, an inline blocking script (server-rendered):

```js
(function () {
  try {
    var t = localStorage.getItem("theme");
    var dark = t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (dark) document.currentScript.parentElement.classList.add("dark");
  } catch (e) {}
})();
```
Live system-preference changes after load are **not** followed **[INFERRED: source uses the same next-themes default; low value]**.

**Soft-navigation caveat (found while writing this spec):** React does not execute an inline `<script>` that it inserts on the
client, so when `/login` is reached by a client-side `<Link>` navigation (not a full page load) the boot script above never runs.
`ThemeToggle` therefore also runs the **same logic once in a `useLayoutEffect` on mount** (idempotent: `classList.add("dark")`
only if the stored/system preference says dark). Hard loads get no flash from the script; soft navigations may show one light
frame before the layout effect — acceptable, and the Nav "Try HOUSE" link is a plain anchor today.

### 5.7 Entrance + reduced motion

Utilities already exist (`globals.css`): logo `animate-logo-spin-in` (1.1s), scroller `animate-sidebar-slide-in` (0.5s), panel
`animate-panel-slide-in` (0.5s); no delay/stagger; `prefers-reduced-motion: reduce` turns all three off.

### 5.8 Content (verbatim — already in `content.ts`, BIOS → HOUSE)

`<title>` `HOUSE` · h1 `Log in or sign up` · subcopy `Design new medicines from a prompt — HOUSE reads the literature, designs the binder, and builds it in the lab.`
· `Continue with Google` · `Continue with GitHub` · `OR` · placeholder `Email Address` · `Continue with email` · logo `aria-label="HOUSE"` → `/` · toggle `aria-label="Toggle theme"`.

### 5.9 Assets (local only)

`/chat/2FHA.pdb` (185,166 B). Everything else is inline SVG or a font already loaded by `next/font` (Geist, Space Grotesk, Fraunces). No external URLs.

## 6. Known deviations (expected in the Phase 6 diff)

1. **Right-panel canvas** differs by design (NGL ferritin + live text vs three.js fluid + baked "B/OS"). Score the panel *chrome* (border, radius, glow, box size, position) separately from the canvas pixels.
2. **Brand text** BIOS → HOUSE (subcopy, title, aria-labels); logo link targets `/` not `ai.bio.xyz`.
3. **H1 face**: twkEverett Bold → Space Grotesk Bold; expect a few px of width difference.
4. No Privy iframe, analytics, sonner region, or OTP/OAuth steps.
5. `html`-level theme class → wrapper-level; visually identical, structurally different.

## 7. Phase 6 acceptance targets (live reference, light, 1440×900 unless stated)

| Check | Target |
|---|---|
| Left column geometry | logo (40,48,24,24) · h1 y=152 · subcopy y=192 h=68.25 · Google y=422.13 · GitHub y=476.13 · divider y=544.13 · input y=580.13 · submit y=634.13 · all 312×48 at x=40 (±0.5px) |
| Panel | (388, 16, 1036, 868); border 1px `#e4e4e7`; radius 28; box (627, 171, 558²) |
| Box size at 1920×1080 / 1440×700 / 1024×768 / 800×900 | 670 / 434 / 445 / 540 |
| Mobile 390×844 | panel `display:none`; Google y=268.25; submit y=480.25; toggle y=780 |
| Dark | bg `rgb(0,0,0)`, h1 `rgb(250,250,250)`, border `rgb(51,51,51)`, panel glow opacity .12 |
| Theme persistence | toggle → `localStorage.theme="dark"`; reload keeps dark; with nothing stored, OS dark → dark, no light flash |
| Entrance | `animation-name` / duration / easing as §5.7; none under reduced motion |
| Email field | submit disabled when empty, enabled with `"abc"`; focus ring `#8edc87` + 3px |
| Visual diff | left-column crop (x 0–388) ≤ **3%** (font stand-in only); whole-page diff is expected to be higher because of the panel canvas |
| Hygiene | no console errors, no horizontal overflow at 1440/1024/768/390, `npm run build` + eslint pass |

**Phase 6 prerequisite:** `compare.mjs` (and `extract-section.mjs` / `compare-section.mjs`) still wait for `networkidle`, which this site
never reaches — apply the same `load` + 8s-`networkidle` + continue change already made to `extract-styles.mjs` / `screenshot.mjs`.

## 8. Spec quality checklist (skill §3.3)

- [x] All five dimensions present (layout §1, typography §2, colors §3, spacing §4, components §5)
- [x] Typography in exact computed px; colors as exact hex/rgb with token names
- [x] Spacing reproduced to the live y-coordinates
- [x] All interactive states listed (§5.2) for both themes
- [x] All text verbatim (§5.8)
- [x] Responsive behaviour at 1920 / 1440 / 1024 / 800–768 / 390 (§1.5)
- [x] Assets local (§5.9)
- [x] Interaction model decided: CSS entrance, class-driven theme, NGL spin gated by activity, no pointer interaction
- [x] NGL parameter values marked **[tune]** were checked against 558px screenshots in light and dark in Phase 4: ribbon `opacity: 1`, `12cqw` wordmark (279px wide vs the live B/OS ≈ 285px) and the halo were kept as specified; NGL's default spin (`spin([0,1,0], 0.005)` ≈ 17°/s at 60 fps, one turn ≈ 21 s) was kept.

## 9. Screenshot reference

`docs/chat/screenshots/desktop.png` (1440 light) · `state-dark-desktop.png` · `state-tablet-viewport.png` (canvas clipped by the panel) ·
`state-mobile-viewport.png` · `state-light-focus-email.png` · `state-light-typed-email.png` · `state-light-hover-google.png` ·
`canvas-t0.png` / `canvas-t1400.png` (the live fluid, for size/placement only).

## 10. Build plan (Phase 4) and what is left for Phase 5

1. `LoginPanel` (+ local `AuthButton`) and `ThemeToggle` → check against §4 / §7 in light and dark.
2. `MoleculePanel` (NGL + wordmark + `.chat-molecule` css) → tune the **[tune]** values from screenshots at 558px, light and dark.
3. Replace the `ChatAuth` placeholder (wrapper, boot script, `<main>`).
4. Phase 5 (done): `NAV_CTA.href` → `/login`; the footer closing CTA and the "HOUSE Chat" ecosystem link also → `/login`, same tab (user's choice). Routes: **`/login`** = this page, **`/chat`** = the sibling's logged-in shell.
