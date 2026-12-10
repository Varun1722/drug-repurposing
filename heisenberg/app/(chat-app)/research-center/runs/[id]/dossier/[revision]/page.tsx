import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DossierView } from "@/components/dossier-view";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { readDossierExport } from "@/lib/dossier-export";
import { isRunId } from "@/lib/runs";

export const metadata: Metadata = {
  title: "Dossier",
  description: "One stored revision of a run's dossier (slice 009).",
};

/**
 * `/research-center/runs/[id]/dossier/[revision]` — the readable view of one stored revision, rendered from its
 * stored bytes after the hash, schema and rebuild checks. No service is called.
 */
export default async function Page({ params }: { params: Promise<{ id: string; revision: string }> }) {
  const { id, revision } = await params;
  const user = await requireUser();
  if (user instanceof Response || !isRunId(id) || !/^[1-9]\d{0,8}$/.test(revision)) notFound();
  const stored = await readDossierExport(getDb(), user.userId, id, Number(revision));
  if (stored === null) notFound();
  return <DossierView runId={id.toLowerCase()} dossier={stored.dossier} />;
}
