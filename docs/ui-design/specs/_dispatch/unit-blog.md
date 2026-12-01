# Unit: `blog` — "Research notes and logs." (990px @1440)

Root: `#blog` — note the extra class **`blog-theme`** on the section: it scopes custom CSS properties/overrides (find them in `custom-css.css`; they may re-map tokens like text/background/border colors for this section — resolve to final computed values AND record the variable names). Section classes: `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`.

Contents: heading "Research notes and logs.", sub "Papers, lab notebooks, features we shipped, and the things that didn't work.", then 2 post cards, each with a cover image (`clone/public/images/7149320d…-1600x905.webp` and `89332df4…-1600x896.webp`, served through `/_next/image` in the source), a category tag (first is "ANNOUNCEMENT"), a title (first: "Designing Medicine, One Binder at a Time"), an excerpt ("Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those d…"), and links. 3 `<a>` in the section: record all hrefs (posts live at `/blog/designing-medicine-one-binder-at-a-time` and `/blog/introducing-bios`; there may also be a "view all"/"Read" link).

To establish:
1. Which image belongs to which card, their exact rendered box, aspect ratio, `object-fit`, corner radius, overlay/gradient, and the `next/image` `sizes`/`srcset`/`quality` the source requested (from `_network.json` and `attrs`). Use the local copies in `clone/public/images/`.
2. Card anatomy: tag styling, meta row (date/author/read time — capture whatever exists; the visible copy is truncated with `…` — is it CSS line-clamp or JS-truncated text? Find the full text in the DOM and the clamp line count), link affordance (arrow?), separators.
3. Hover/focus states on card, image (zoom? overlay?), title, tag, from `hover.json` + your own hover script; transition durations. Is the whole card one `<a>` or is there a separate CTA?
4. Reveal-on-scroll (compare before/after scrolling into view).
5. Responsive: root height 990 / 1004 / 1271 / 917 at 1440/1024/768/390 — 2-col grid → 1-col; when does it flip and with which variant; image aspect changes; padding changes.
6. Anything that makes this section look different from the neighbours (the `blog-theme` scope): background, text colors, borders, radii, shadows.
