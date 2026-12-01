import { faqItems } from "./content";

/**
 * FAQPage structured data. Must render as the `<section id="faq">`'s first
 * child (as in the source) so the visible tree starts at the second child.
 * Compact JSON, key order `@context`, `@type`, `mainEntity` — identical to
 * docs/qa/assets/faq/jsonld.json (em dashes emitted literally).
 */
export function FaqJsonLd() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
