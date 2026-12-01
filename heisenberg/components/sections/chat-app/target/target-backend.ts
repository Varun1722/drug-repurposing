import mdm2 from "./mdm2-result.json";
import type { TargetResult } from "./target-types";

/**
 * Backend seam of the Target Analysis tool. The live app POSTs the query to
 * `/api/chat` with `toolId: "target"` and gets a `target-result` artifact back;
 * swap `targetBackend` for a real client and the panel is unchanged.
 */
export type TargetBackend = {
  analyze(query: string): Promise<TargetResult>;
};

/** Mock latency; the live run took ~35 s. */
const MOCK_LATENCY_MS = 4000;

/**
 * shortcut: only MDM2 was captured live, so every query resolves to that result
 * (re-labelled with the query). Add fixtures, or call the real service, to cover
 * other targets.
 */
export const targetBackend: TargetBackend = {
  async analyze(query) {
    await new Promise((r) => setTimeout(r, MOCK_LATENCY_MS));
    const result = mdm2 as unknown as TargetResult;
    return { ...result, metadata: { ...result.metadata, _query: query } };
  },
};

/** The one-line answer the assistant posts next to the panel (copied from the live reply). */
export const targetAnswer = (r: TargetResult) =>
  `Target analysis complete for ${r.metadata.target.uniprotId}. Use the result panel to explore binding site residues.`;
