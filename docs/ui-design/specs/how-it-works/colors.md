## Colors — How-it-works

Source: live DOM inspection of `#how-it-works` on https://ai.bio.xyz/ at 1440×900 viewport
(`getComputedStyle` + canvas-normalized color sampling), cross-checked against
`docs/qa/styles.json` → `css_custom_properties`. Section covers the sticky left panel
("A literature agent that does the reading" + intro + "Learn more") and the 5-step list
(Plan / Search / Analyze / Synthesize / Discover) on the right.

### Palette

| Role | Value | Used on |
|---|---|---|
| Pinned headline text | `#c9d4e4` (`rgb(201, 212, 228)`) | `<h2>` "A literature agent that does the reading" |
| Intro paragraph text | `#939aa6` (`rgb(147, 154, 166)`) | `<p>` "Ask a research question. BIOS plans the work…" |
| "Learn more" button — text (default) | `#c9d4e4` (`rgb(201, 212, 228)`) | `<a>` label, resting state |
| "Learn more" button — border (default) | `#404040` (`rgb(64, 64, 64)`) | `<a>` 1px border, resting state (Tailwind `border-neutral-700`, **not** an `--rl-*` token) |
| "Learn more" button — background (default) | transparent (`rgba(0,0,0,0)`) | `<a>` fill, resting state |
| "Learn more" button — text (hover) | `#000000` | `<a>` label on `:hover` (`hover:text-black`) |
| "Learn more" button — border (hover) | `#ffffff` | `<a>` border on `:hover` (`hover:border-white`) |
| "Learn more" button — background (hover) | `#ffffff` | `<a>` fill on `:hover` (`hover:bg-white`) |
| Step title color (all 5 steps) | `#c9d4e4` (`rgb(201, 212, 228)`) | `<h3>` "Plan" / "Search" / "Analyze" / "Synthesize" / "Discover" — identical for every step, no per-step variation |
| Step body text color (all 5 steps) | `#939aa6` (`rgb(147, 154, 166)`) | `<p>` description under each step title — identical for every step |
| Step number label ("01"–"05") | `#939aa6` (`rgb(147, 154, 166)`) | `<span>` monospace index before each title — same rendered gray as body text, but sourced from a differently-named token (`--rl-fg-muted`, see below) |
| Step divider (border-top between `<li>`s) | `#c9d4e4` @ ~12% alpha → `rgba(201, 212, 228, 0.12)` | `border-top` on each `<li>` except the first |
| "Active step" highlight | **Not present** — see note below | — |

**Active-step highlight — checked and ruled out for text/color.** I scrolled each of the 5
`<li>` steps into view individually and re-read `getComputedStyle` on every step's title,
number, and body text at each scroll position (step centered, steps before it, steps after
it). In every configuration all 5 titles resolve to the same `#c9d4e4`, all 5 numbers/body
copy resolve to the same `#939aa6`, and no step ever gains a distinct class, inline style,
`box-shadow`, `text-shadow`, or accent color while "current." The only per-step scroll
animation is a one-time reveal (`opacity: 0 → 1`, `translateY(18px) → none`) that plays once
when a step first enters the viewport and does not reverse or re-color afterward — it is not
a persistent active/inactive comparison between steps.

One caveat: each step has a small decorative line-diagram (`<svg viewBox="0 0 360 84">`)
under its body text that draws in (a green node + connecting line, plus a lighter
dotted/secondary path) the first time that step scrolls into view. Visually this green
matches `--rl-accent` (`#8edc87`, same value as this project's existing `--color-bios-green`).
However: (a) this diagram's content is injected at runtime (the `<svg>` is empty in the
static DOM — 0 children — and only populates when the browser tab is actively compositing
frames, which made it unreliable to capture via automation), so I could not read an exact
stroke/fill hex off a live DOM node; and (b) I saw this same green treatment on multiple
steps simultaneously (Plan and Search both showed it at once), which is consistent with "one
green node per diagram, always," not "green marks whichever step is currently active." Flag
this for the Animation specialist to confirm the exact draw-in mechanics and stroke color —
from a pure color standpoint it reads as a fixed per-diagram accent, not a scroll-linked
active-state indicator.

### CSS Custom Properties

All values below are scoped custom properties resolved via `getComputedStyle(...).getPropertyValue()`
on both `:root` and elements inside `#how-it-works`; the same values held at both levels
(these are plain `:root`-defined tokens, not shadow-scoped/recomputed).

**Verified in use within `#how-it-works`** (confirmed by counting literal `var(--rl-*)`
occurrences in `document.body.innerHTML` — every occurrence on the whole page falls inside
this section; the counts below are identical whether you scope the search to
`#how-it-works` or the entire document):

| Property | Resolved value | Occurrences (site-wide = section-wide) | Applied to |
|---|---|---|---|
| `--rl-fg` | `#c9d4e4` | 6 | headline `<h2>` (1) + step titles `<h3>` (5) |
| `--rl-fg-secondary` | `#939aa6` | 6 | intro `<p>` (1) + step body `<p>` (5) |
| `--rl-fg-muted` | `#939aa6` | 5 | step number `<span>` (01–05) |
| `--rl-border` | `#c9d4e41f` | 5 | `<li>` `border-top` (used via `border-[color:var(--rl-border)]`) |

This is good evidence for the task's naming guess: `--rl-fg`, `--rl-fg-secondary`,
`--rl-fg-muted`, and `--rl-border` are used **exclusively** inside `#how-it-works` — they
don't appear anywhere else on the homepage — so `rl-*` does read as a namespace scoped to
this "literature agent" section (consistent with "Research Literature" or similar), rather
than a site-wide alias family.

**Defined at `:root` but NOT referenced anywhere in this section's rendered markup**
(verified via `getPropertyValue` returning a value, but 0 substring matches for
`var(--rl-accent)`, `var(--rl-hover)`, `var(--rl-border-strong)` in `document.body.innerHTML`):

| Property | Resolved value | Status |
|---|---|---|
| `--rl-accent` | `#8edc87` | Defined, unused as a class/attribute reference in this section. Visually resembles the green seen in the per-step diagram reveal (see caveat above), but not proven to be the same token — that graphic's color is set at runtime, not via this CSS variable in the markup I could inspect. |
| `--rl-hover` | `#22252b` | Defined, unused — no hover-tinted background in this section (the "Learn more" button's hover state uses literal `white`/`black`, not this token). |
| `--rl-border-strong` | `#c9d4e42e` | Defined, unused — only the plain `--rl-border` (not the "strong" variant) is used for step dividers. |

All seven `--rl-*` tokens are numerically identical to this project's existing
`--color-bios-*` tokens already in `clone/src/app/globals.css`:
`--rl-fg` = `--color-bios-fg`, `--rl-fg-secondary`/`--rl-fg-muted` = `--color-bios-muted`,
`--rl-border` = `--color-bios-border`, `--rl-border-strong` = `--color-bios-border-strong`,
`--rl-accent` = `--color-bios-green`, `--rl-hover` = `--color-bios-hover`. No new color
values are needed for this section — it's a pure re-use of the existing palette.

### Backgrounds

- `#how-it-works` itself: `background-color: transparent`, `background-image: none`.
- Its two wrapper divs (`.mx-auto.max-w-[1440px]` and the two-column grid): also transparent.
- The sticky left panel (`.tablet:sticky.tablet:top-[74px]`, holding the headline/intro/button):
  transparent, and its `::before`/`::after` pseudo-elements both compute `content: none` /
  `background-image: none` — **no gradient or glow behind the pinned panel**.
- Effective visible background for the whole section is the flat page background:
  `body { background-color: #050608 }` (= this project's existing `--color-bios-ink`). No
  radial glow, blob, or texture bleeds into this section — that treatment exists in the hero
  section above (visually confirmed: a soft green radial blur is visible behind the hero
  headline) but does not extend into or repeat within `#how-it-works`.

### Transparency / Blur

- **No `backdrop-filter` anywhere in this section.** I queried every descendant element of
  `#how-it-works` (`querySelectorAll('*')`) and checked `getComputedStyle(el).backdropFilter`
  on each — all resolve to `none`.
- **Low-alpha `rgba()` is real and is how the step dividers are drawn.** `--rl-border`
  (`#c9d4e41f`) resolves at runtime to `rgba(201, 212, 228, 0.122)` — i.e. the section's
  foreground color (`#c9d4e4`) at ~12.2% alpha, not a distinct gray. This is what the faint
  horizontal rule between each step in the list actually is (`border-top: 1px solid
  rgba(201,212,228,0.12)`), and it renders essentially invisible against the `#050608`
  background except as a hairline — confirmed visually in-browser (barely-there separator
  lines between "Analyze"/"Synthesize"/"Discover").
- `--rl-border-strong` (`#c9d4e42e` → `rgba(201,212,228,0.18)`) follows the same
  foreground-at-alpha pattern but, as noted above, is unused in this section — it exists in
  case a stronger divider is ever needed but the shipped design uses the softer 12% variant
  throughout.
- No other low-alpha colors (e.g. tinted overlays, scrims) were found on section, wrapper,
  sticky-panel, or list-item elements.

### Implementation note for the clone

Nothing here requires new tokens in `clone/src/app/globals.css` — map directly to what
already exists:
- headline / step titles → `text-bios-fg`
- intro / step body → `text-bios-muted`
- step number → `text-bios-muted` (same color as body; use a lighter font-weight/tracking
  if you want to visually distinguish it from body copy, since color alone won't)
- step divider → `border-bios-border` (`border-t`)
- "Learn more" default → `border border-neutral-700 text-bios-fg bg-transparent`; hover →
  `hover:bg-white hover:text-black hover:border-white` (literal white/black, do not swap in
  a `--bios-*` token here — the source uses raw white/black, not the paper/ink tokens)
- per-step diagram accent (if reproduced) → `stroke-bios-green` (`#8edc87`) for the
  highlighted node/path
