# Dimension: SPACING → `docs/specs/<unit>/spacing.md`

You are a spacing specialist. Every padding, margin, gap, and dimension that acts as spacing.

Primary data: `padding`, `margin`, `rowGap/columnGap`, `width/height`, `rect` on `elements.<vw>.jsonl` for all four viewports; `cls` (Tailwind spacing utilities — note v4 accepts arbitrary numeric steps such as `py-45` = 180px, `gap-3` = 12px, `px-3` = 12px); `docs/qa/styles.json` (`spacing_scale`).

Produce exactly this structure:

## Spacing — <Unit>

### Section container
Section padding top/bottom and left/right at each of 1440/1024/768/390, with the class producing it (`py-14 phone:py-16 tablet:py-45 px-3 tablet:px-8 lg:px-4` style — resolve it per viewport to px). Inner wrapper max-width and horizontal padding.

### Component spacing
| Component (path) | padding | margin | gap | class string |
For every distinct component/element: cards, buttons, rows, list items, tooltips, terminal windows, badges, dividers.

### Vertical rhythm
Ordered list of the vertical gaps between stacked blocks inside the section (heading → sub → content → footer), measured from `rect` (bottom of one to top of next) at 1440, and what CSS produces them (margin vs gap vs padding).

### Spacing scale detected
Unique spacing values, ascending, with the Tailwind step: e.g. `4px (1)`, `8px (2)`, `12px (3)`, …

### Responsive spacing changes
| Element | 1440 | 1024 | 768 | 390 | causing variant |

### Sizes that behave like spacing
Fixed icon boxes, hit targets (e.g. `inset-[-18px]` hit areas), aspect ratios, min-heights, and any place where spacing is *derived* (e.g. `aspect-square`, `w-full`) rather than fixed — say which, so the builder doesn't hardcode a derived value.

### Tailwind mapping
Exact px → class for every value used (so the builder can copy classes, not recompute).

## Flags for merge
