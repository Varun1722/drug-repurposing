// Display types — used by frontend components
// These map to the real pipeline data from API routes

import type { Stage } from "./types"

export interface Protein {
  id: string
  name: string
  gene: string
  pdbId: string | null
  role: string
  pathwayInvolvement: string
}

export interface Drug {
  id: string
  name: string
  mechanism: string
  fdaStatus: string
  /** Development stage from ChEMBL; "unknown" until the structures step has looked it up. */
  stage: Stage
  targetProteins: string[]
  category: string
  smiles: string | null
  source: string | null
  /** GNINA CNN pose score of the drug's best pose, 0 to 1; null until it is docked. */
  poseScore: number | null
  proteinTarget: string | null
  round: number
  trialStatusForTargets?: string
}

export interface LiteratureReview {
  query: string
  papersAnalyzed: number
  reviewMd: string
}
