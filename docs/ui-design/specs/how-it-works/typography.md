## Typography — How-it-works

> Section: `#how-it-works` (`<section id="how-it-works">`), roughly y=5869–7369 @ 1440px viewport.
> Layout: two-column grid (`grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]` at tablet+). Left column (headline + intro + CTA) is `tablet:sticky tablet:top-[74px]` and stays pinned while the right column — an `<ol>` of 5 `<li>` steps — scrolls past it. No eyebrow/label precedes the headline; the left column is exactly `h2 → p → div>a`.
>
> All values below are **live computed styles** read via `getComputedStyle()` on https://ai.bio.xyz/ (not estimates, not stylesheet source). Verified at 1440px, then re-measured at 1024/768/390px.

### Correction to brief assumption

The brief guessed this section "likely only uses Geist + maybe Red Hat Mono, not the display font." **That's incorrect** — the pinned headline (h2) and all 5 step titles (h3) use the **twkEverett display font**, same as the hero. Geist is used only for body copy (intro paragraph + step body copy), and Red Hat Mono is used only for the two micro-label elements (step numbers, "Learn more" button).

### Type Scale (exact computed values, @1440px)

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Pinned headline (`h2`, "A literature agent...") | 40px | 300 | 44px | -0.8px (≈ -0.02em) | twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif |
| Intro paragraph (`p`, "Ask a research question...") | 14px | 400 | 23.1px | normal (0) | Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif |
| "Learn more" button label (`a`) | 11px | 400 | 14.3px | 1.54px (≈ +0.14em) | "Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace |
| Step number prefix (`span`, "01"–"05") | 11px | 400 | 14.3px | 1.54px (≈ +0.14em) | "Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace |
| Step title (`h3`: Plan/Search/Analyze/Synthesize/Discover) | 30px | 300 | 33px | -0.6px (≈ -0.02em) | twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif |
| Step body copy (`p`, one per step) | 14px | 400 | 23.1px | normal (0) | Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif |

Notes:
- Step titles are rendered as **headings** (`<h3>`), not small-caps labels — same display font/weight family as the section's `h2`, just one step down the scale (30px vs 40px). The "label" styling (mono, small, wide-tracked) is reserved exclusively for the step-number prefix and the CTA, never for the title text itself.
- Colors (for reference, not this agent's scope): headline/step titles use `rgb(201, 212, 228)` (`--rl-fg`); intro + step body copy use `rgb(147, 154, 166)` (`--rl-fg-secondary`); step number uses the same muted `rgb(147, 154, 166)` (`--rl-fg-muted` — same computed value, different token name); "Learn more" label uses the bright `rgb(201, 212, 228)` (`--rl-fg` / `text-fg`).
- The utility classes resolve to a shared scale also used elsewhere on the page: unprefixed `text-headline-1` = 30/33/-0.6, `text-headline-1-lg` = 40/44/-0.8, `text-headline-3` = 18/24.3/normal, `text-body` = 14/23.1/normal, `text-label-mono` = 11/14.3/1.54. This matches `docs/qa/styles.json` → `typography_scale.font_sizes` (11/14/18px all present) and its sampled `h3` element entry (18px/300/24.3px) exactly.

### Font Families

- **Geist** (`--bios-font-sans`) — intro paragraph body copy, all 5 step body-copy paragraphs. This is the only place plain body text appears in this section.
- **Red Hat Mono** (`--bios-font-mono`) — the two-digit step-number prefixes ("01".."05") and the "Learn more" button label. Both share one utility (`font-mono text-label-mono`), differing only in text color token.
- **twkEverett** (`--bios-font-display`, falls back to Geist) — the pinned `h2` headline AND all 5 step `h3` titles. Confirmed via `getComputedStyle().fontFamily` returning `twkEverett, "twkEverett Fallback", Geist, ...` on both elements — this section relies on the display font more than the brief assumed.

No element in this section uses a font-weight other than 300 (light, display headings) or 400 (normal, body/mono). No 600/700 weights appear anywhere in `#how-it-works`.

### Responsive Type Changes

Single breakpoint transition for this section, at the `tablet` breakpoint (`--breakpoint-tablet: 800px`, min-width). Values are identical at 1440 and 1024 (both ≥800px), and identical at 768 and 390 (both <800px) — there is no separate mobile-only (`phone:`) or `lg:` step for these elements (unlike the hero `h1`, which has a 3-tier phone/tablet/lg scale).

| Element | 1440px & 1024px | 768px & 390px |
|---|---|---|
| Headline (`h2`) | 40px / 300 / 44px / -0.8px | 30px / 300 / 33px / -0.6px |
| Intro paragraph | 14px / 400 / 23.1px / normal | 14px / 400 / 23.1px / normal (unchanged) |
| "Learn more" button | 11px / 400 / 14.3px / 1.54px | 11px / 400 / 14.3px / 1.54px (unchanged) |
| Step number prefix | 11px / 400 / 14.3px / 1.54px | 11px / 400 / 14.3px / 1.54px (unchanged) |
| Step title (`h3`) | 30px / 300 / 33px / -0.6px | 18px / 300 / 24.3px / normal |
| Step body copy | 14px / 400 / 23.1px / normal | 14px / 400 / 23.1px / normal (unchanged) |

Only the two display-font headings (headline and step titles) scale down at the tablet breakpoint; both drop exactly one step on the shared type scale (`text-headline-1-lg`→`text-headline-1` for the h2, `text-headline-1`→`text-headline-3` for the h3s) and their letter-spacing relaxes to `normal` once they hit the smaller size. All Geist body copy and all Red Hat Mono micro-labels stay pixel-identical across every tested width (1440/1024/768/390) — no fluid/clamp scaling on this section's body or label text.

### Text Treatments

- `text-transform: none` on every element in this section (headline, step titles, intro, step body, step numbers, "Learn more") — confirmed via computed style, not assumed. "Learn more" renders in its natural mixed case, not uppercase; there is no CSS-driven small-caps or uppercase transform anywhere here.
- **Step-number "counter": confirmed present, but NOT a "01/05"-style fraction.** Each `<li>` carries its own independent two-digit, zero-padded ordinal — `01`, `02`, `03`, `04`, `05` — as a standalone `<span class="font-mono text-label-mono text-[var(--rl-fg-muted)]">`. There is no "current/total" formatting (no "01/05", no "01 of 05") — just a flat per-step counter, set in Red Hat Mono at 11px with wide +1.54px tracking, sitting to the left of (baseline-aligned with, at tablet+) each step's `h3` title.
- The wide positive tracking (+1.54px ≈ +0.14em) is reserved for the two Red Hat Mono micro-copy elements (step numbers, CTA label) — this is the section's "label" treatment. The two display-font headings instead carry tight negative tracking (-0.6px/-0.8px, ≈ -0.02em) typical of large light-weight display type. Body copy (Geist, both intro and step paragraphs) carries no letter-spacing adjustment at all (`normal`).
- No gradient text, no text-shadow, no underline/decoration on any text in this section (the "Learn more" pill's hover state changes background/text color to white-on-black per its class list, not typography).

### Content (verbatim)

Confirmed by reading `textContent` directly off the live DOM for every element (not paraphrased), then re-verified against a scrolled screenshot pass:

- **Headline (h2):** "A literature agent that does the reading"
- **Intro paragraph (p):** "Ask a research question. BIOS plans the work, reads the papers, runs the analysis, and gives you a cited answer, then suggests what to do next. You steer."
- **"Learn more" button:** "Learn more" — is an `<a href="https://ai.bio.xyz/blog/introducing-bios">`, styled as a pill button (`rounded-full border border-neutral-700`), not a `<button>`.
- **Step 01 — Plan:** "BIOS breaks your question into steps and hands each one to the right agent."
- **Step 02 — Search:** "It searches papers, patents, clinical trials, and biology databases for what matters."
- **Step 03 — Analyze:** "Analysis agents run the numbers: Python, statistics, and data processing over the evidence."
- **Step 04 — Synthesize:** "Everything comes back as one cited answer you can question and refine."
- **Step 05 — Discover:** "BIOS proposes new directions and experiments, so each loop goes deeper."

Each step also has a small decorative SVG diagram beneath its body copy (dotted scatter path for Search, bar chart for Analyze, converging lines for Synthesize, etc.) — no text content inside these SVGs; out of scope for typography (component/visual detail).
