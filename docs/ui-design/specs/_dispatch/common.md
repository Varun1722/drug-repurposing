# Phase 3 dimension agent — common brief

You are one of 5 specialist agents (Layout · Typography · Colors · Spacing · Components) analysing ONE section
("unit") of https://ai.bio.xyz/ so that a builder agent can later clone it pixel-accurately **from your spec alone**
(the builder will not see the live site). Your dimension is described in your `dim-<dimension>.md`; the unit-specific
brief is `unit-<unit>.md`. You write exactly one file: `docs/specs/<unit>/<dimension>.md`.

All paths below are relative to `/Users/varungoyal/Desktop/Experiments/ui-design` (the project root). Use absolute paths in tool calls.

## Inputs (read these first, in this order)
1. `docs/qa/sections/README.md` — data format, project conventions (Tailwind v4 tokens, `tablet:`/`phone:` breakpoints, `font-heading` stand-in), and the rules for live-browser work.
2. `docs/qa/sections/<unit>/` — the per-section data (`elements.<vw>.jsonl`, `dom.html`, `custom-css.css`, `hover.json`, `anims.json`, `svgs/`, `content.txt`, `shot-<vw>-r<i>.png`).
   **Look at the screenshots** with the Read tool (all four viewports: 1440, 1024, 768, 390) — they are your ground truth for what "right" looks like.
3. `docs/qa/styles.json` for page-wide tokens if you need them (29 KB). Do **not** read `docs/site-manifest.json` (860 KB) whole — grep it if you must.
4. Optionally skim `docs/specs/how-it-works/<your-dimension>.md` once, only as a format/depth reference for what a finished fragment looks like.

## Accuracy rules (the whole point of this phase)
- **Exact computed values.** px for sizes/spacing/line-height/letter-spacing, `rgb()/rgba()/#hex` for colors — copied from the data, with the element `path` (e.g. `r0.2.1`) it came from. Never "roughly", never rem-only, never a CSS variable name alone.
- **The source is Tailwind v4.** Each element's `cls` string is authoritative and ports over verbatim (the project defines the same `tablet:`/`phone:` variants). Quote the exact class string for every distinct element you specify, and add the computed px underneath as a cross-check. Where a value isn't derivable from a class (custom CSS, inline style, JS-driven), say so and cite `custom-css.css` / `inlineStyle` / the animation code path.
- **Verbatim text.** Never paraphrase copy. If you can't read something clearly, write `[UNCLEAR]`.
- **Don't guess.** If the extracted data doesn't answer a question, verify it with an isolated Playwright script (see README) or mark it `[UNVERIFIED]` with what you tried. A wrong confident value is worse than an honest gap.
- **Cover all four viewports** (1440 / 1024 / 768 / 390) wherever your dimension changes with width — diff `elements.<vw>.jsonl` by `path`.
- **Behaviors count.** If something animates, reacts to the pointer, autoplays, or changes on click/scroll, say exactly how (trigger, duration, easing, delay, loop) — measured, not assumed.
- **No approximations of assets.** Reference files as they will exist in `clone/public/…` (`/hero-matrix-field.png`, `/images/…webp`). If the section needs an asset that is not in `clone/public/` yet, list it under "Assets needed" with its source URL; don't download into `clone/public` yourself. Extracted data files (Lottie JSON, per-cell maps, JSON-LD) go in `docs/qa/assets/<unit>/`.
- **Hrefs:** record the original href verbatim. (Routes that don't exist in the clone will be mapped to `https://ai.bio.xyz/…` at build time; in-page `#anchors` stay.)
- **Third-party code:** describe animation/canvas behavior in prose + pseudocode + measured parameters. Do not paste large blocks of the site's minified JS into the spec.

## Where things go
- Your one deliverable: `docs/specs/<unit>/<dimension>.md`, in the format shown in your `dim-<dimension>.md`.
- Scratch scripts/outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/<unit>-<dimension>/`
- Do **not** touch `clone/`, other agents' fragments, or shared docs. Do not use the `mcp__Claude_Browser__*` tools.
- Large files: `elements.*.jsonl` lines are big; use `python3`/`jq`/`grep` to slice by path, tag, or class rather than reading whole files when they're large (the unit brief warns you where that matters).

## Finish
End your fragment with a `## Flags for merge` section: anything another dimension must know, conflicts with `docs/RECON.md` or your own earlier assumptions, values you couldn't verify. Then reply with **≤120 words**: file path, the 3 most important findings, and any blocking flag. Do not paste the spec into your reply.
