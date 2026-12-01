import type { Protein } from "@/lib/display-types";
import { CODE, TH } from "./ui";

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-muted ${className}`} />;
}

/**
 * Target proteins from the literature review: name, gene, and the PDB structure found for it.
 * The old screen also drew a "confidence" bar here; it was positional (90, 85, 80 …), not a
 * measurement, so it is gone.
 */
export function ProteinTable({ proteins, loading }: { proteins: Protein[] | null; loading: boolean }) {
  if (loading && !proteins?.length) {
    return (
      <div className="space-y-2.5" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-5 w-14" />
          </div>
        ))}
      </div>
    );
  }
  if (!proteins?.length) return <p className="py-6 text-center text-muted-foreground text-xs">No target proteins yet.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-border border-b">
            <th className={TH}>Protein</th>
            <th className={TH}>Gene</th>
            <th className={TH}>Structure</th>
          </tr>
        </thead>
        <tbody>
          {proteins.map((p) => (
            <tr key={p.id} className="border-border border-b last:border-0">
              <td className="px-2 py-2">
                <p className="font-medium text-foreground">{p.name}</p>
                {p.role && <p className="text-[10px] text-muted-foreground">{p.role}</p>}
              </td>
              <td className="px-2 py-2">
                <code className={`${CODE} text-primary`}>{p.gene}</code>
              </td>
              <td className="px-2 py-2">
                {p.pdbId ? (
                  <code className={`${CODE} text-muted-foreground`}>{p.pdbId}</code>
                ) : (
                  <span className="text-[10px] text-muted-foreground">none found</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
