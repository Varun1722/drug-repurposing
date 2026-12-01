/**
 * Shape of a Target Analysis result (docs/chat/authed/TARGET-ANALYSIS-RECON.md
 * § Backend contract). The panel renders nothing but this object, so any other
 * gene or protein only changes the data a `TargetBackend` returns.
 */

export type TargetFeature = { type: string; start: number; end: number; description: string };

export type ResidueSource = "mutagenesis" | "co-crystal" | "uniprot-binding";

export type RankedResidue = { position: number; score: number; sources: readonly ResidueSource[] };

export type CocrystalContact = {
  chain: string;
  position: number;
  residueName: string;
  oneLetterCode: string;
  /** Closest ligand contact, Å. */
  minDistance: number;
  contactCount: number;
};

export type MutagenesisHotspot = { residue: string; position: number; description: string; source: string };

export type TargetMetadata = {
  _query: string;
  target: {
    uniprotId: string;
    geneName: string;
    proteinName: string;
    organism: string;
    taxonomyId: number;
    sequenceLength: number;
  };
  sequence: string;
  pdbIds: readonly string[];
  /** The co-crystal used for contacts, and the structure shown in the viewer. */
  contactPdbId: string;
  contactChain: string;
  alphafold: { entryId: string; pdbUrl: string; structureUrl: string; paeImageUrl: string };
  features: readonly TargetFeature[];
  domains: readonly TargetFeature[];
  bindingSites: readonly TargetFeature[];
  mutagenesisHotspots: readonly MutagenesisHotspot[];
  cocrystalContacts: readonly CocrystalContact[];
  rankedResidues: readonly RankedResidue[];
  gpcrSegments: readonly TargetFeature[];
  gpcrPocketResidues: readonly number[];
  homologContacts: readonly unknown[];
  literatureHotspots: readonly unknown[];
  annotationSources: readonly string[];
};

export type TargetResult = {
  id: string;
  type: "target-result";
  name: string;
  description: string;
  metadata: TargetMetadata;
};

/** `Test` depth in the live app — ten exploration units — is the default. */
export type ExplorationDepth = { id: string; label: string; units: number };

export type BinderEngineId = "pxdesign" | "boltzgen" | "rfd3" | "bindcraft2";

export type OffTargetMode = "standard" | "strict" | "off";

/** Binder campaign draft; the live `configuration` object, flattened. */
export type BinderDraft = {
  /** Exploration units per selected engine. */
  budget: number;
  engines: readonly BinderEngineId[];
  binderLength: readonly [number, number];
  offTarget: OffTargetMode;
  /** Residue positions chosen as hotspots. */
  hotspots: readonly number[];
};
