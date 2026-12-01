# Unit: `more-tools` — "More useful tools for scientists" (814px @1440)

Root: `main > *:nth-child(5)` (`px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`). Heading "More useful tools for scientists", sub "Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis."

Contents:
- A **terminal-style card** showing `$ bios design --target GLP1R --n 100▍` (the `▍` looks like a blinking block cursor) and a stat row: `100 DESIGNS`, `3 ENGINES`, `6 FILTERS`, `~35 MIN`, `$8 COMPUTE`.
- A **4-item tool row**, each with a small SVG icon: `RETRIEVE` / "Bioinformatic Databases", `SEGMENT` / "Segment Anything", `TRACK` / "Track Video", `ANALYZE` / "Target Analysis" (4 inline svgs; the section has 4 svgs in total — map each to its tool).
- One outbound link "Open Science Index →" (to `index.bio.xyz` — record the exact href, `target`, `rel`).

To establish (isolated Playwright scripts):
1. **Is the command typed out?** Load the page, scroll the section into view, and sample the terminal's text every 100–250 ms for ≥ 20 s. Record: typed-on-enter vs static; per-character delay; whether it loops/retypes/erases; whether the stat row animates in (count-up? fade?); cursor blink timing (`anims.json`, keyframes); what triggers start (IntersectionObserver threshold?). Do the same starting off-screen vs already on-screen.
2. Terminal card anatomy: title bar / traffic-light dots (if any), prompt colors (`$` vs command vs flags), padding, radius, border, backgrounds; whether any part scrolls.
3. Tool items: are they links/buttons/static? hover (see `hover.json`), icon size/color, label styles, separators/dividers at each breakpoint.
4. The outbound link: hover (arrow shift?), focus ring.
5. Responsive: root height 814 / 845 / 1130 / 867 at 1440/1024/768/390 — explain the reflow (terminal above vs beside the tools; 4-col → 2×2 → stack; stat row wrap).
