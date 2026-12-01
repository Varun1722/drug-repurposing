import { faqHeading, faqItems } from "./content";
import { FaqItem } from "./FaqItem";
import { FaqJsonLd } from "./FaqJsonLd";

/**
 * `#faq` — heading + six-row independent-toggle accordion. Server component:
 * only `FaqItem` is a client component (per-row `open` state). Full spec in
 * docs/specs/faq.spec.md. The heading grid has exactly one child (the h2) so
 * its second column stays empty on purpose — that is what makes the h2 wrap
 * at 800-1158px. The `aria-labelledby` target (`#faq-title`) is the inner
 * span, not the h2.
 */
export function Faq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24"
    >
      <FaqJsonLd />
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
          {/* Source has `font-light`; TWK Everett only ships 400/700 so it
              paints Regular there — Space Grotesk has a real 300, so use
              `font-normal` to match the painted weight. */}
          <h2 className="text-balance text-headline-1 font-normal leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">
            <span id="faq-title">{faqHeading}</span>
          </h2>
        </div>
        <div className="mt-10 border-t border-border-default tablet:mt-14">
          {faqItems.map(({ question, answer }, index) => (
            <FaqItem
              key={question}
              index={index}
              question={question}
              answer={answer}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export default Faq;
