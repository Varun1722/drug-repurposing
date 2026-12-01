"use client";

import { useRef, useState } from "react";
import { CentralIcon } from "../icons";
import type { MdDepth, MdInputMode, MdSubmit } from "./md-types";

const DEPTHS: readonly { id: MdDepth; label: string; hint: string }[] = [
  { id: "quick", label: "Quick", hint: "1 × 10 ns · fastest" },
  { id: "triage", label: "Triage", hint: "1 × 30 ns" },
  { id: "standard", label: "Standard", hint: "3 × 50 ns" },
  { id: "rigorous", label: "Rigorous", hint: "3 × 100 ns · deepest" },
];

const EXAMPLE = { url: "/md/1ycr.pdb", name: "1ycr.pdb (MDM2–p53)" };

const tab = (on: boolean, size: "text-[11px]" | "text-[10px]") =>
  `rounded border px-2 py-1 ${size} ${on ? "border-sky-500/50 bg-sky-500/10 text-sky-300" : "border-border text-muted-foreground"}`;

const FIELD = "w-full rounded border border-border bg-black/20 px-2 py-1";

/** Input step of the card: docked complex *or* receptor + binder sequences, a depth preset, Run (MD-RECON.md § Input). */
export function MdInputForm({ onSubmit }: { onSubmit: (req: MdSubmit) => void }) {
  const [mode, setMode] = useState<MdInputMode>("complex");
  const [depth, setDepth] = useState<MdDepth>("quick");
  const [targetSeq, setTargetSeq] = useState("");
  const [binderSeq, setBinderSeq] = useState("");
  const [pdbId, setPdbId] = useState("");
  const [complexPdb, setComplexPdb] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loadingExample, setLoadingExample] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setComplexPdb(await f.text());
    setFileName(f.name);
  }

  async function loadExample() {
    setLoadingExample(true);
    try {
      setMode("complex");
      setDepth("quick");
      setComplexPdb(await (await fetch(EXAMPLE.url)).text());
      setFileName(EXAMPLE.name);
    } finally {
      setLoadingExample(false);
    }
  }

  const ready =
    mode === "complex" ? complexPdb != null : (targetSeq.trim() !== "" || pdbId.trim() !== "") && binderSeq.trim() !== "";

  return (
    <div className="space-y-3" data-testid="md-input-form">
      <div className="flex gap-2">
        <button type="button" data-testid="md-mode-complex" onClick={() => setMode("complex")} className={tab(mode === "complex", "text-[11px]")}>
          Upload docked complex
        </button>
        <button type="button" data-testid="md-mode-sequences" onClick={() => setMode("sequences")} className={tab(mode === "sequences", "text-[11px]")}>
          Receptor + binder sequences
        </button>
      </div>

      {mode === "complex" ? (
        <div className="space-y-2">
          <input
            ref={file}
            type="file"
            accept=".pdb"
            className="hidden"
            data-testid="md-file-input"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded border border-border border-dashed py-3 text-[11px] text-muted-foreground hover:border-sky-500/50"
          >
            <CentralIcon name="IconArrowWallUp" className="h-3.5 w-3.5" />
            {fileName ?? "Upload a docked complex PDB (chain A = receptor, B = binder)"}
          </button>
          <button
            type="button"
            data-testid="md-example-1ycr"
            disabled={loadingExample}
            onClick={() => void loadExample()}
            className="text-[11px] text-sky-400 hover:underline disabled:opacity-50"
          >
            {loadingExample ? "Loading…" : "Try an example: MDM2–p53 (1YCR)"}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <input
            data-testid="md-target-pdb-id"
            value={pdbId}
            onChange={(e) => setPdbId(e.target.value)}
            placeholder="Receptor PDB id (e.g. 1YCR) — or paste a sequence below"
            className={`${FIELD} text-[11px]`}
          />
          <textarea
            data-testid="md-target-seq"
            value={targetSeq}
            onChange={(e) => setTargetSeq(e.target.value)}
            placeholder="Receptor sequence (optional if PDB id given)"
            className={`h-16 ${FIELD} font-mono text-[10px]`}
          />
          <textarea
            data-testid="md-binder-seq"
            value={binderSeq}
            onChange={(e) => setBinderSeq(e.target.value)}
            placeholder="Binder sequence"
            className={`h-16 ${FIELD} font-mono text-[10px]`}
          />
          <p className="text-[10px] text-muted-foreground/70">
            Co-fold uses Boltz-2 (needs a target MSA; ~5–10 min). For a fast run, upload a docked complex instead.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5" data-testid="md-depth-select">
        {DEPTHS.map((d) => (
          <button key={d.id} type="button" data-md-depth={d.id} title={d.hint} onClick={() => setDepth(d.id)} className={tab(depth === d.id, "text-[10px]")}>
            {d.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        data-testid="md-run"
        disabled={!ready}
        onClick={() =>
          onSubmit({
            mode,
            depth,
            complexPdb: complexPdb ?? undefined,
            targetSequence: targetSeq.trim() || undefined,
            binderSequence: binderSeq.trim() || undefined,
            targetPdbId: pdbId.trim() || undefined,
          })
        }
        className="w-full rounded bg-sky-500/90 py-1.5 font-medium text-[11px] text-white hover:bg-sky-500 disabled:opacity-40"
      >
        Run MD ({depth})
      </button>
    </div>
  );
}
