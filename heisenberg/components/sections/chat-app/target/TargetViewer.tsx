"use client";

import { Maximize2, ScanSearch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Stage, StructureComponent } from "ngl";
import { MdViewerOverlay } from "../md/MdViewerOverlay";

type Rep = ReturnType<StructureComponent["addRepresentation"]>;

const VIEWER_BG = "#111316";
const HOTSPOT_COLOR = "#fbbf24";
const BTN = "absolute z-[1010] rounded-sm bg-background/70 p-1.5 text-foreground opacity-70 hover:opacity-100 cursor-pointer";

/**
 * The receptor in its co-crystal (live: Mol*; here NGL, already a dependency):
 * one chain as a thin cartoon, the selected hotspot residues as amber sticks.
 * Residues outside the crystal's range simply have nothing to highlight.
 */
export function TargetViewer({ pdbUrl, chain, hotspots }: { pdbUrl: string; chain: string; hotspots: readonly number[] }) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const comp = useRef<StructureComponent | null>(null);
  const sticks = useRef<Rep | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let dead = false;
    (async () => {
      const NGL = await import("ngl");
      if (dead) return;
      const s = (stage.current = new NGL.Stage(el, { backgroundColor: VIEWER_BG, tooltip: false, quality: "medium" }));
      const c = (await s.loadFile(pdbUrl, { ext: "pdb", defaultRepresentation: false })) as StructureComponent | void;
      if (dead || !c) return;
      comp.current = c;
      c.addRepresentation("cartoon", { sele: `:${chain}`, color: "#8b93a1", aspectRatio: 1, radiusScale: 0.5, opacity: 0.9 });
      s.autoView(0);
      s.handleResize();
      setState("ready");
    })().catch(() => !dead && setState("error"));
    const ro = new ResizeObserver(() => stage.current?.handleResize());
    ro.observe(el);
    return () => {
      dead = true;
      ro.disconnect();
      comp.current = sticks.current = null;
      stage.current?.dispose();
      stage.current = null;
    };
  }, [pdbUrl, chain]);

  useEffect(() => {
    const c = comp.current;
    if (state !== "ready" || !c) return;
    if (sticks.current) c.removeRepresentation(sticks.current);
    sticks.current = hotspots.length
      ? c.addRepresentation("ball+stick", { sele: `:${chain} and (${hotspots.join(" or ")})`, color: HOTSPOT_COLOR, radiusScale: 0.9 })
      : null;
  }, [hotspots, chain, state]);

  return (
    <div className="relative isolate h-56 overflow-hidden rounded-lg bg-viewer-canvas [&_canvas]:rounded-lg">
      <div ref={host} className="h-full w-full" data-testid="target-viewer" />
      {state === "loading" && <MdViewerOverlay label="Loading structure…" />}
      {state === "error" && (
        <p className="absolute inset-0 flex items-center justify-center text-muted-foreground text-xs">Structure unavailable.</p>
      )}
      <button
        type="button"
        title="Reset zoom"
        onClick={() => stage.current?.autoView(300)}
        className={`${BTN} top-2 right-2`}
      >
        <ScanSearch className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Fullscreen"
        onClick={() => void host.current?.parentElement?.requestFullscreen?.()}
        className={`${BTN} bottom-2 left-2`}
      >
        <Maximize2 className="h-4 w-4" />
      </button>
    </div>
  );
}
