import type { Drug, Protein } from "@/lib/display-types";
import type { ReasoningDecision } from "@/lib/types";

/**
 * ILLUSTRATIVE EXAMPLE DATA for the results panel preview. This is not output from a real run:
 * the names are realistic so the layout is judged on realistic content, and every score is made
 * up (see demo-scores in useResultsDemo.ts). Delete this file once the panel is fed by the pipeline.
 */

export const SAMPLE_DISEASE = "Systemic lupus erythematosus";

// `confidence` is required by the backend's Protein type but the panel does not show it
// (the old positional 90/85/80 figure was not a measurement).
export const SAMPLE_PROTEINS: Protein[] = [
  { id: "p1", name: "Tyrosine-protein kinase BTK", gene: "BTK", pdbId: "3GEN", role: "B-cell receptor signalling", confidence: 0, pathwayInvolvement: "BCR signalling" },
  { id: "p2", name: "Tyrosine-protein kinase JAK1", gene: "JAK1", pdbId: "4E4L", role: "Type I interferon signalling", confidence: 0, pathwayInvolvement: "JAK-STAT" },
  { id: "p3", name: "Toll-like receptor 7", gene: "TLR7", pdbId: "5GMF", role: "Innate sensing of RNA", confidence: 0, pathwayInvolvement: "TLR signalling" },
  { id: "p4", name: "Tyrosine-protein kinase SYK", gene: "SYK", pdbId: "4PUZ", role: "Fc receptor signalling", confidence: 0, pathwayInvolvement: "BCR / FcR" },
  { id: "p5", name: "Tumor necrosis factor ligand superfamily member 13B", gene: "TNFSF13B", pdbId: null, role: "B-cell survival (BAFF)", confidence: 0, pathwayInvolvement: "BAFF" },
];

function drug(n: number, name: string, mechanism: string, stage: Drug["stage"], targets: string[], category: string, extra: Partial<Drug> = {}): Drug {
  return {
    id: `d${n}`,
    name,
    mechanism,
    fdaStatus: stage === "approved" ? "FDA-approved" : "Investigational",
    stage,
    targetProteins: targets,
    category,
    smiles: null,
    source: "literature",
    confidenceScore: null,
    proteinTarget: targets[0] ?? null,
    round: 1,
    ...extra,
  };
}

export const SAMPLE_DRUGS: Drug[] = [
  drug(1, "Baricitinib", "Selective JAK1/JAK2 inhibitor", "approved", ["JAK1"], "repurposing_candidate", { trialStatusForTargets: "Phase 3 trials in SLE reported." }),
  drug(2, "Upadacitinib", "Selective JAK1 inhibitor", "approved", ["JAK1"], "repurposing_candidate", { trialStatusForTargets: "Phase 3 trial in SLE ongoing." }),
  drug(3, "Ibrutinib", "Covalent BTK inhibitor", "approved", ["BTK"], "repurposing_candidate"),
  drug(4, "Evobrutinib", "Covalent BTK inhibitor", "phase-3", ["BTK"], "repurposing_candidate"),
  drug(5, "Fostamatinib", "SYK inhibitor (prodrug of R406)", "approved", ["SYK"], "repurposing_candidate"),
  drug(6, "Hydroxychloroquine", "Dampens endosomal TLR7/9 signalling", "approved", ["TLR7"], "mainstream"),
  drug(7, "Enpatoran", "Dual TLR7/TLR8 inhibitor", "phase-2", ["TLR7"], "repurposing_candidate"),
  drug(8, "Tofacitinib", "JAK1/JAK3 inhibitor", "approved", ["JAK1"], "repurposing_candidate"),
];

/** Added in round 2 after the user approves an expansion. */
export const SAMPLE_EXPANSION: Drug[] = [
  drug(9, "Filgotinib", "Selective JAK1 inhibitor", "approved", ["JAK1"], "repurposing_candidate", { round: 2, source: "pubchem_cid_49831257" }),
  drug(10, "Remibrutinib", "Covalent BTK inhibitor", "phase-3", ["BTK"], "repurposing_candidate", { round: 2, source: "pubchem_cid_118021258" }),
];

/** Biologics cannot be docked, so the run leaves them out. */
export const SAMPLE_EXCLUDED = ["Belimumab", "Anifrolumab"];

export const SAMPLE_DECISION: ReasoningDecision = {
  action: "expand_3d_similar",
  rationale: "The JAK1 inhibitors scored highest and share a pyrrolopyrimidine core, so close structural relatives may dock as well or better.",
  hypothesis: "JAK1 blockade is the strongest route to dampening type I interferon signalling in SLE.",
  seedCids: [44205240, 16231, 49831257],
};

export const SAMPLE_WARNINGS = [
  "ChEMBL was unreachable for 2 drugs, so their development stage is shown as Unknown.",
  "PubMed returned 7 of 10 requested abstracts; the review may be less complete than usual.",
];
