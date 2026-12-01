import { StepItem, type StepItemData } from "./step-item";
import { StickyPanel } from "./sticky-panel";

/**
 * How-it-works ("Research Agent") section — verbatim content from
 * docs/specs/how-it-works.spec.md § Content. This is a one-off pixel clone
 * of a specific real page, so the copy lives directly in the component
 * rather than behind a generic content-schema prop.
 */
const STEPS: StepItemData[] = [
  {
    index: "01",
    title: "Plan",
    description:
      "HOUSE breaks your question into steps and hands each one to the right agent.",
    variant: "plan",
  },
  {
    index: "02",
    title: "Search",
    description:
      "It searches papers, patents, clinical trials, and biology databases for what matters.",
    variant: "search",
  },
  {
    index: "03",
    title: "Analyze",
    description:
      "Analysis agents run the numbers: Python, statistics, and data processing over the evidence.",
    variant: "analyze",
  },
  {
    index: "04",
    title: "Synthesize",
    description:
      "Everything comes back as one cited answer you can question and refine.",
    variant: "synthesize",
  },
  {
    index: "05",
    title: "Discover",
    description:
      "HOUSE proposes new directions and experiments, so each loop goes deeper.",
    variant: "discover",
  },
];

/**
 * `#how-it-works` — a sticky-scroll layout: the left column (`StickyPanel`)
 * pins via `position: sticky` while the right column (a plain `<ol>` of 5
 * steps) scrolls past it.
 *
 * The sticky pin distance is intentionally NOT hardcoded anywhere in this
 * tree. It falls out automatically from:
 *   1. A single CSS Grid row (`grid items-start ...`) — `items-start` means
 *      neither column stretches to match the other's height.
 *   2. The row track itself still sizing to the tallest item (the steps
 *      `<ol>`), so the sticky panel's containing block is exactly that tall
 *      column, with no separate spacer/track element.
 * Do not "fix" this by adding a min-height wrapper or a computed pixel
 * offset — that would desync from the real content height at every
 * breakpoint and with any future copy change.
 */
export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-label="How HOUSE works"
      className="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16">
          <StickyPanel />
          <ol className="flex flex-col">
            {STEPS.map((step) => (
              <StepItem key={step.index} {...step} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
