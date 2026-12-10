import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { assert } from "@/lib/assert";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getEvidencePointer, readDossierExport } from "@/lib/dossier-export";
import { REDISTRIBUTABLE_LICENCES } from "@/lib/evidence-records";
import { isRunId } from "@/lib/runs";

export const metadata: Metadata = {
  title: "Evidence",
  description: "One stored passage at its place in its public record (slice 009).",
};

/**
 * `/research-center/runs/[id]/evidence/[evidenceId]` — one evidence record: its stored artifact re-hashed and the
 * whole field at its locator with the passage marked, or the licence reason when the rights policy leaves it out.
 * With `?revision=N`, that stored revision's rights policy applies, and an evidence id it does not carry is a 404;
 * without it, every redistributable licence.
 */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; evidenceId: string }>;
  searchParams?: Promise<{ revision?: string | string[] }>;
}) {
  const { id, evidenceId } = await params;
  const revision = (await searchParams)?.revision;
  const user = await requireUser();
  if (user instanceof Response || !isRunId(id) || !isRunId(evidenceId)) notFound();
  let licences = [...REDISTRIBUTABLE_LICENCES];
  if (revision !== undefined) {
    if (typeof revision !== "string" || !/^[1-9]\d{0,8}$/.test(revision)) notFound();
    const stored = await readDossierExport(getDb(), user.userId, id, Number(revision));
    const carried = stored?.dossier.candidates.some((c) => c.claims.some((cl) => cl.evidence.some((e) => e.evidence_id === evidenceId.toLowerCase())));
    if (stored === null || carried !== true) notFound();
    licences = stored.dossier.options.rights.licences;
  }
  const pointer = await getEvidencePointer(getDb(), user.userId, id, evidenceId, { licences });
  if (pointer === null) notFound();
  const { source, terms, artifact, locator, field, passage, omitted } = pointer;
  assert(omitted !== null || (field !== null && passage !== null), `evidence ${pointer.evidenceId}: no text and no reason`);
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6 text-sm">
      <h1 className="text-lg font-semibold">Evidence {pointer.evidenceId}</h1>
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
        <dt>Claim</dt>
        <dd>{pointer.claimId}</dd>
        <dt>Source</dt>
        <dd>
          <a className="underline" href={source.url}>{source.url}</a>
        </dd>
        <dt>Label set id, version</dt>
        <dd>
          {source.set_id}, version {source.spl_version} (effective {source.effective_date})
        </dd>
        <dt>Retrieved</dt>
        <dd>{source.retrieved_at}</dd>
        <dt>Licence</dt>
        <dd>
          {terms.licence} (<a className="underline" href={terms.url}>{terms.url}</a>)
        </dd>
        <dt>Artifact sha256</dt>
        <dd className="font-mono break-all">{artifact.sha256}</dd>
        <dt>Artifact bytes</dt>
        <dd>{artifact.bytes}</dd>
        <dt>Locator</dt>
        <dd className="font-mono">
          {JSON.stringify(locator.path)} [{locator.start}, {locator.end})
        </dd>
      </dl>
      {omitted !== null ? (
        <p>Passage not shown: {omitted.reason}</p>
      ) : field === null || passage === null ? null : (
        <section>
          <h2 className="font-medium">Field at the locator, passage marked</h2>
          <p className="whitespace-pre-wrap">
            {field.slice(0, locator.start)}
            <mark>{passage}</mark>
            {field.slice(locator.end)}
          </p>
        </section>
      )}
    </main>
  );
}
