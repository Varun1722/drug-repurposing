import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DossierV2View } from "@/components/dossier-v2-view";
import { DossierView } from "@/components/dossier-view";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { readDossierExport } from "@/lib/dossier-export";
import { isRunId } from "@/lib/runs";

export const metadata: Metadata = {
  title: "Dossier",
  description: "One stored revision of a run's dossier (slices 009 and 010c).",
};

/**
 * `/research-center/runs/[id]/dossier/[revision]` — the readable view of one stored revision, rendered from its
 * stored bytes after the hash, schema and rebuild checks (each schema revision by its own builder); a revision 2 body
 * also passes checkRender first, or renders an error block alone. No service is called.
 */
export default async function Page({ params }: { params: Promise<{ id: string; revision: string }> }) {
  const { id, revision } = await params;
  const user = await requireUser();
  if (user instanceof Response || !isRunId(id) || !/^[1-9]\d{0,8}$/.test(revision)) notFound();
  const stored = await readDossierExport(getDb(), user.userId, id, Number(revision));
  if (stored === null) notFound();
  const { dossier } = stored;
  if (dossier.schema_revision === 2) return <DossierV2View runId={id.toLowerCase()} dossier={dossier} />;
  return <DossierView runId={id.toLowerCase()} dossier={dossier} />;
}
