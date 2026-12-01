# Unit: `footer` — API CTA + final CTA + site footer (three DOM roots, 1,752px @1440)

Roots (index → selector → height @1440):
- **r0** `main > *:nth-child(11)` — 353px. Eyebrow "DEVELOPERS", heading "Build with the BIOS API", body "Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.", link "READ THE SKILL" (→ `/developers`).
- **r1** `main > *:nth-child(12)` — 896px. Final CTA: heading "Bring medicines to patients faster" + a "Try BIOS" button, over a large (~720×720) pentagon/curve SVG (`cta-penta-*` ids; same motif as the hero) **and a decorative `<canvas class="cc-pixel-grid">` (~992×688)**.
- **r2** `main > *:nth-child(13)` — the site `<footer>` (503px): `mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4`, inner `mx-auto max-w-[1440px] py-14 lg:py-20`. Columns "BY PLATFORM": Vision, Blog, Atlas, Developers, Contact; "ECOSYSTEM": OpenLabs, BIOS Chat, OS Index; a "© 2026 BIO" line; "BERLIN · BENGALURU"; 2 svgs (logo/wordmark — compare with `BioWordmark`/`BiosWordmark` in `clone/src/components/icons.tsx`). Record every `href`/`target`/`rel` verbatim (10 links).

`elements.<vw>.jsonl` paths are prefixed `r0.`, `r1.`, `r2.` accordingly. Screenshots: `shot-<vw>-r0/r1/r2.png`.

To establish (isolated Playwright scripts):
1. **`canvas.cc-pixel-grid`**: what it draws (grid of pixels/cells; which colors; sizes), whether ambient (animates on its own) and/or **pointer-reactive** (move the mouse over it at several positions and compare frames; test hover-enter/leave and trail/decay behavior), backing size vs CSS size, DPR handling, frame-sampling every 100–200 ms for ≥ 10 s, draw-call hooks (`CanvasRenderingContext2D`) for cell size/gap/color/alpha rules; behavior when off-screen and on resize. Pseudocode + parameters. RECON's open question: "mouse-reactive vs pure ambient" — answer it.
2. The pentagon SVG(s) (`cta-penta-*`): static or animated (dash-offset, rotation)? Exact layering relative to the canvas and heading (z-order), sizes and offsets at each viewport, clipping/overflow.
3. The "Try BIOS" button: exact style, hover (`hover.json`), href. The r0 link's hover (arrow?).
4. Footer link hover/focus; which links are external (`target="_blank"`, `rel`), the "OS Index" destination.
5. Responsive: r0 353/384/368/430px, r1 896/896/624/624px, r2 503/503/525/525px at 1440/1024/768/390 — footer column layout, CTA heading size, canvas/SVG scale/crop at each width; note the r1 height drop below 1024.
