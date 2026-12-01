export interface FaqEntry {
  readonly question: string;
  readonly answer: string;
}

/**
 * Verbatim copy from https://ai.bio.xyz/#faq (docs/specs/faq.spec.md,
 * "Content (verbatim)"). The dashes in answers 1 and 4 are em dashes
 * (U+2014) with a normal space on each side. The same array feeds the
 * FAQPage JSON-LD, which the source keeps string-identical to the DOM text.
 */
export const faqHeading = "Frequently asked questions";

export const faqItems: readonly FaqEntry[] = [
  {
    question: "What is HOUSE?",
    answer:
      "HOUSE is an AI platform for drug discovery. From a single prompt it reads the literature, designs candidate protein binders with state-of-the-art models, filters them down to the most promising, and helps take them into the lab.",
  },
  {
    question: "How does HOUSE design a binder?",
    answer:
      "Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then six orthogonal filters — structural confidence, cross-model agreement, physics energetics, selectivity, molecular dynamics, and developability — cut roughly a hundred designs down to the ten most likely to work.",
  },
  {
    question: "Which models and tools does HOUSE use?",
    answer:
      "HOUSE runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and Foldseek, all catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics databases, image segmentation, and target-analysis tools inline.",
  },
  {
    question: "How long does a design run take, and what does it cost?",
    answer:
      "A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35 minutes for about $8 of compute.",
  },
  {
    question: "Can I use HOUSE as a literature research agent?",
    answer:
      "Yes. HOUSE plans a research question into steps, searches papers, patents, clinical trials, and biology databases, runs the analysis, and returns one cited answer you can question and refine — then proposes new directions to explore.",
  },
  {
    question: "How do I get started with HOUSE?",
    answer:
      "You can start chatting with HOUSE at chat.bio.xyz. For partnerships, demos, or research collaborations, reach the team through the contact page.",
  },
];
