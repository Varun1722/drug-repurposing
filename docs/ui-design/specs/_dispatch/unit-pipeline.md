# Unit: `pipeline` — "From prompt to vial, one pipeline" (703px @1440)

Root: `#pipeline` (`py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4`). **docs/RECON.md called this a "short connective section" — that is wrong**: it contains a bordered panel with a 9-stage flow, an "ITERATIVE LOOP" sub-box, an animated `<canvas>`, an inline SVG, and a terminal footer line.

Contents (verify against `dom.html`/screenshots):
- Heading "From prompt to vial, one pipeline"; sub "Nine stages, learning from every run."
- Panel (rounded border) with 9 stage cards in one row at 1440: `01 Target definition → 02 Data retrieval → 03 Annotation →` then a **dashed green-bordered "ITERATIVE LOOP" group** (with a circular-arrows sync icon — `clone/src/components/icons.tsx` has `SyncIcon`; compare to `svgs/`) containing `04 Binder generation → 05 Scoring & filtering → 06 Validation → 07 Candidate selection → 08 Wet-lab synthesis → 09 Feedback loop`. Note the numeral colors differ between the pre-loop (yellow-green) and in-loop (green) stages.
- Between cards: `→` arrows (text or svg?).
- A bottom divider + terminal line: `$ bios design "a stable GLP-1R agonist" → ETA ~50 min` (mono, letter-spaced; `~50 min` highlighted).
- **1 `<canvas>`** — the small bright green ticks/dots along the top edge of the loop box (around y≈340 in the screenshot) suggest a traveling-pulse/particle effect on the loop's border or a "feedback" flow. Determine exactly.

To establish (isolated Playwright scripts):
1. **The canvas**: its CSS/backing size & position relative to the loop box, what it draws, whether it animates (frame sampling every 100–200 ms for ≥ 10 s; hook `CanvasRenderingContext2D`), speed/period, colors/alpha, whether it follows the dashed border or the arrows, pointer reactivity, DPR handling; pseudocode + parameters.
2. Is anything else animated: stage cards lighting up in sequence (an "active stage" highlight cycling)? the dashed border marching? the sync icon rotating? the terminal typing? Compare DOM/computed styles over ≥ 20 s and after hovering cards.
3. Hover/focus on stage cards (`hover.json`), and whether cards are interactive at all.
4. Responsive: root heights 703 / 720 / 706 / 757 at 1440/1024/768/390 — how does a 9-stage row reflow (wrap? horizontal scroll? vertical stack with rotated arrows? 2-col grid?). At which breakpoint? Capture the exact wrap structure and the canvas behavior at each width.
