import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RenderCheckFailed } from "@/components/dossier-v2-view";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { readDossierExport } from "@/lib/dossier-export";
import { checkRender, resolvePointer } from "@/lib/dossier-export-v2";
import { DossierError } from "@/lib/dossier-registry";
import { isRunId } from "@/lib/runs";

export const metadata: Metadata = {
  title: "Pointer",
  description: "Where one dossier edge ends: a stored passage or a structured field (slice 010c).",
};

const RECORD_WORDS = { trial_search: "trial search", candidate: "candidate row", overlap: "treatment-overlap record", transfer: "analogue transfer" } as const;

/**
 * `/research-center/runs/[id]/pointer/[edgeId]?revision=N` — where one edge of a stored schema revision 2 body ends:
 * a passage (trace, PMID, passage index, its text or the licence reason, licence, attribution) or a structured field
 * (record kind and id, the NCT id of a trial, JSON path and value), read from that revision's body after checkRender.
 * 404 unless the revision is schema revision 2 and carries the edge. Postgres only; no service is called.
 */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; edgeId: string }>;
  searchParams?: Promise<{ revision?: string | string[] }>;
}) {
  const { id, edgeId } = await params;
  const revision = (await searchParams)?.revision;
  const user = await requireUser();
  if (user instanceof Response || !isRunId(id) || !isRunId(edgeId) || typeof revision !== "string" || !/^[1-9]\d{0,8}$/.test(revision)) notFound();
  const stored = await readDossierExport(getDb(), user.userId, id, Number(revision));
  if (stored === null || stored.dossier.schema_revision !== 2) notFound();
  const dossier = stored.dossier;
  try {
    checkRender(dossier);
  } catch (error) {
    if (!(error instanceof DossierError)) throw error;
    return <RenderCheckFailed message={error.message} />;
  }
  const pointer = resolvePointer(dossier, edgeId);
  const edge = dossier.edges.find((e) => e.edge_id === edgeId.toLowerCase());
  if (pointer === null || edge === undefined) notFound();
  const search = pointer.kind === "field" && pointer.record === "trial_search" ? dossier.trial_searches.find((t) => t.search_id === pointer.recordId)?.search : undefined;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6 text-sm">
      <h1 className="text-lg font-semibold">Edge {edgeId.toLowerCase()}</h1>
      <p>
        {edge.edge.from} —{edge.edge.relation}→ {edge.edge.to} ({edge.edge.kind}
        {edge.edge.stance !== "none" && <>, {edge.edge.stance}</>}), revision {dossier.revision}
      </p>
      {pointer.kind === "passage" ? (
        <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
          <dt>Trace</dt>
          <dd>{pointer.traceId}</dd>
          <dt>PMID</dt>
          <dd>{pointer.pmid}</dd>
          <dt>Passage index</dt>
          <dd>{pointer.passageIndex}</dd>
          <dt>Passage</dt>
          <dd className="whitespace-pre-wrap">
            {pointer.text ?? <>Passage not shown: licence_not_in_rights_policy: {pointer.licence}</>}
          </dd>
          <dt>Licence</dt>
          <dd>{pointer.licence}</dd>
          <dt>Attribution</dt>
          <dd>{pointer.attribution}</dd>
        </dl>
      ) : (
        <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
          <dt>Record</dt>
          <dd>
            {RECORD_WORDS[pointer.record]} {pointer.recordId}
          </dd>
          {search !== undefined && (
            <>
              <dt>NCT id</dt>
              <dd>{nctOf(search.studies, pointer.path)}</dd>
            </>
          )}
          <dt>JSON path</dt>
          <dd className="font-mono">{JSON.stringify(pointer.path)}</dd>
          <dt>Value</dt>
          <dd className="font-mono whitespace-pre-wrap break-all">{JSON.stringify(pointer.value)}</dd>
          {search !== undefined && (
            <>
              <dt>Licence</dt>
              <dd>{search.terms.licence}</dd>
              <dt>Attribution</dt>
              <dd>{search.terms.attribution}</dd>
            </>
          )}
        </dl>
      )}
    </main>
  );
}

/** The NCT id of the study a trial-search path runs through (["studies", i, …]), or "none" for a path outside a study. */
function nctOf(studies: { nct_id: { value: unknown } }[], path: (string | number)[]): string {
  const i = path[0] === "studies" && typeof path[1] === "number" ? path[1] : -1;
  return String(studies[i]?.nct_id.value ?? "none");
}
