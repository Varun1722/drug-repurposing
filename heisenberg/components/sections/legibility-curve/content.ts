/**
 * Verbatim copy + geometry inputs for the "Biology's legibility curve"
 * section (docs/specs/legibility-curve.spec.md, "Content (verbatim)").
 * Source data: docs/qa/assets/legibility-curve/panel-content.json.
 *
 * `chartDetail` is the tooltip blurb, `listDetail` is the one-line caption
 * / selected-panel tagline. They differ only for 2026.
 */

export type Story = {
  summary: string;
  sourceLabel: string;
  sourceHref: string;
};

export type Milestone = {
  year: string;
  label: string;
  /** Tooltip second line. */
  chartDetail: string;
  /** Caption `li` blurb and selected-panel tagline. */
  listDetail: string;
  /** Column on the 90-column scale (drives x, reveal clip, star exclusions). */
  col: number;
  /** Curve height; y = 12 + (1 - level) * 70 (%). */
  level: number;
  story: Story;
};

export const MILESTONES: readonly Milestone[] = [
  {
    year: "1665",
    label: "Cells observed",
    chartDetail: "Hooke names the living unit",
    listDetail: "Hooke names the living unit",
    col: 4,
    level: -0.2,
    story: {
      summary: "Looking at cork through an early microscope, Robert Hooke saw a lattice of tiny chambers and called them “cells.” His Micrographia made the microscope an instrument of biology and gave life its basic unit.",
      sourceLabel: "Hooke, Micrographia (1665)",
      sourceHref: "https://www.gutenberg.org/ebooks/15491",
    },
  },
  {
    year: "1859",
    label: "Natural selection",
    chartDetail: "Darwin frames descent with modification",
    listDetail: "Darwin frames descent with modification",
    col: 11,
    level: -0.15,
    story: {
      summary: "Darwin's On the Origin of Species argued that species change across generations through natural selection: descent with modification, connecting every living thing to a common past.",
      sourceLabel: "Darwin, On the Origin of Species (1859)",
      sourceHref: "https://www.gutenberg.org/ebooks/1228",
    },
  },
  {
    year: "1869",
    label: "DNA isolated",
    chartDetail: "Miescher extracts nuclein",
    listDetail: "Miescher extracts nuclein",
    col: 17,
    level: -0.1,
    story: {
      summary: "Friedrich Miescher isolated a phosphorus-rich substance from cell nuclei and called it “nuclein,” the molecule we now call DNA. Its role in heredity took another 75 years to uncover.",
      sourceLabel: "Dahm, Developmental Biology (2005)",
      sourceHref: "https://pubmed.ncbi.nlm.nih.gov/15689351/",
    },
  },
  {
    year: "1953",
    label: "Double helix",
    chartDetail: "Watson & Crick resolve the structure",
    listDetail: "Watson & Crick resolve the structure",
    col: 33,
    level: 0.03,
    story: {
      summary: "Building on Rosalind Franklin's X-ray diffraction, Watson and Crick resolved DNA's double-helix structure, its two complementary strands showing how genetic information is stored and copied.",
      sourceLabel: "Watson & Crick, Nature (1953)",
      sourceHref: "https://www.nature.com/articles/171737a0",
    },
  },
  {
    year: "1977",
    label: "DNA sequencing",
    chartDetail: "Sanger learns to read the code",
    listDetail: "Sanger learns to read the code",
    col: 44,
    level: 0.08,
    story: {
      summary: "Frederick Sanger's chain-termination method made it possible to read the exact order of bases in DNA, the foundation of every genome project since.",
      sourceLabel: "Sanger et al., PNAS (1977)",
      sourceHref: "https://www.pnas.org/doi/10.1073/pnas.74.12.5463",
    },
  },
  {
    year: "2001",
    label: "Human genome",
    chartDetail: "3B base pairs, first draft",
    listDetail: "3B base pairs, first draft",
    col: 57,
    level: 0.15,
    story: {
      summary: "The Human Genome Project and Celera published the first drafts of the ~3 billion base pairs of human DNA, making our species' code a shared, public resource.",
      sourceLabel: "Human Genome Sequencing Consortium, Nature (2001)",
      sourceHref: "https://www.nature.com/articles/35057062",
    },
  },
  {
    year: "2012",
    label: "CRISPR editing",
    chartDetail: "Programmable molecular scissors",
    listDetail: "Programmable molecular scissors",
    col: 68,
    level: 0.3,
    story: {
      summary: "Doudna and Charpentier showed CRISPR-Cas9 could be programmed to cut DNA at a chosen sequence. Editing the genome became as simple as specifying a target, a Nobel-winning tool that reshaped biology.",
      sourceLabel: "Jinek et al., Science (2012)",
      sourceHref: "https://www.science.org/doi/10.1126/science.1225829",
    },
  },
  {
    year: "2020",
    label: "Structure prediction",
    chartDetail: "AlphaFold folds the proteome",
    listDetail: "AlphaFold folds the proteome",
    col: 78,
    level: 0.5,
    story: {
      summary: "At CASP14, DeepMind's AlphaFold predicted protein structures from sequence with near-experimental accuracy, cracking a 50-year challenge. Structure, and so function, could now be inferred computationally at scale.",
      sourceLabel: "Jumper et al., Nature (2021)",
      sourceHref: "https://www.nature.com/articles/s41586-021-03819-2",
    },
  },
  {
    year: "2024",
    label: "Generative design",
    chartDetail: "Models write novel proteins",
    listDetail: "Models write novel proteins",
    col: 84,
    level: 0.7,
    story: {
      summary: "Generative models began designing proteins that don't exist in nature: new binders, enzymes, and scaffolds written from a functional spec. The 2024 Nobel Prize in Chemistry recognized computational protein design.",
      sourceLabel: "Nobel Prize in Chemistry (2024)",
      sourceHref: "https://www.nobelprize.org/prizes/chemistry/2024/summary/",
    },
  },
  {
    year: "2026",
    label: "Programmable biology",
    chartDetail: "1,000 candidates → ~2 hrs · $35",
    listDetail: "Prompt → drug candidate",
    col: 89,
    level: 1.1,
    story: {
      summary: "HOUSE turns one prompt into a literature search, a binder design, and a plan to build it, compressing the path from question to drug candidate. A full run screens 1,000 candidates in about 2 hours for $35; a focused 100-candidate run takes 35 minutes and $8.",
      sourceLabel: "Designing Medicine, One Binder at a Time",
      sourceHref: "https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time",
    },
  },
];

export const YEARS: readonly string[] = MILESTONES.map((m) => m.year);

export const MILESTONE_COLS: readonly number[] = MILESTONES.map((m) => m.col);

export const HEADING = "Biology's legibility curve";
export const RANGE_LABEL = "1665–2026";
