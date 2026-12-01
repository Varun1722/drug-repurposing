"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Stage, StructureComponent } from "ngl";
import type { MdBackend } from "./md-types";
import { MdViewerOverlay } from "./MdViewerOverlay";

type Load = "resolving" | "downloading" | "parsing" | "ready";
type Traj = ReturnType<StructureComponent["addTrajectory"]>;

const VIEWER_BG = "#111316";
const FRAME_MS = 120;
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

/**
 * Plays the run's multi-model PDB. The source embeds Mol* with its own
 * trajectory controls; NGL (already a dependency) draws the cartoon coloured by
 * chain and a play / scrub bar stands in for them. Any backend that returns a
 * multi-model PDB URL for `artifact(…, "trajectory")` works.
 */
export function MdTrajectoryViewer({ backend, jobId, designId }: { backend: MdBackend; jobId: string; designId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const traj = useRef<Traj | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [load, setLoad] = useState<Load>("resolving");
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);
  const [frames, setFrames] = useState(0);
  const [playing, setPlaying] = useState(false);

  // 1. Resolve the URL and download the PDB (streamed, for the progress bar).
  useEffect(() => {
    let dead = false;
    (async () => {
      const url = await backend.artifact(jobId, designId, "trajectory");
      if (dead) return;
      if (!url) return setFailure("server returned no URL");
      setLoad("downloading");
      const res = await fetch(url);
      if (dead) return;
      if (!res.ok) return setFailure(`download failed (HTTP ${res.status})`);
      setTotal(Number(res.headers.get("Content-Length")) || 0);
      const reader = res.body?.getReader();
      if (!reader) return setText(await res.text()), setLoad("parsing");
      const chunks: Uint8Array[] = [];
      let n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (dead) return void reader.cancel();
        if (done) break;
        chunks.push(value);
        setReceived((n += value.length));
      }
      setText(await new Blob(chunks as BlobPart[]).text());
      setLoad("parsing");
    })().catch((e) => !dead && setFailure(e instanceof Error ? e.message : String(e)));
    return () => {
      dead = true;
    };
  }, [backend, jobId, designId]);

  // 2. Draw it.
  useEffect(() => {
    const el = host.current;
    if (!text || !el) return;
    let dead = false;
    let stage: Stage | null = null;
    (async () => {
      const NGL = await import("ngl");
      if (dead) return;
      stage = new NGL.Stage(el, { backgroundColor: VIEWER_BG, tooltip: false, quality: "medium" });
      const comp = (await stage.loadFile(new Blob([text]), { ext: "pdb", asTrajectory: true, defaultRepresentation: false })) as StructureComponent | void;
      if (dead || !comp) return;
      comp.addRepresentation("cartoon", { colorScheme: "chainid" });
      traj.current = comp.addTrajectory();
      setFrames(traj.current.trajectory.frameCount);
      stage.autoView(0);
      stage.handleResize();
      setLoad("ready");
    })().catch((e) => {
      console.error("[MdTrajectoryViewer] render failed", e);
      if (!dead) setFailure("could not render the trajectory");
    });
    const ro = new ResizeObserver(() => stage?.handleResize());
    ro.observe(el);
    return () => {
      dead = true;
      ro.disconnect();
      traj.current = null;
      stage?.dispose();
    };
  }, [text]);

  // 3. Playback.
  useEffect(() => {
    if (!playing || frames < 2) return;
    const id = setInterval(() => setFrame((f) => (f + 1) % frames), FRAME_MS);
    return () => clearInterval(id);
  }, [playing, frames]);
  useEffect(() => {
    traj.current?.trajectory.setFrame(frame);
  }, [frame]);

  if (failure) {
    return (
      <div
        className="rounded-md border border-border border-dashed bg-muted/20 p-4 text-center text-muted-foreground text-xs"
        data-testid="md-trajectory-unavailable"
      >
        MD trajectory isn&apos;t available for this design yet.
        <span className="mt-1 block text-[10px] opacity-70">{failure}</span>
      </div>
    );
  }

  const pct = total > 0 ? Math.min(100, (received / total) * 100) : null;
  const detail =
    load === "downloading"
      ? total > 0
        ? `Downloading trajectory… ${mb(received)} / ${mb(total)}`
        : `Downloading trajectory… ${mb(received)}`
      : load === "parsing"
        ? "Rendering frames…"
        : "Loading trajectory…";

  return (
    <div>
      <div className="relative h-72 w-full overflow-hidden rounded-lg bg-viewer-canvas [&_canvas]:rounded-lg">
        <div ref={host} className="absolute inset-0" data-testid="md-trajectory-viewer" />
        {load !== "ready" && (
          <MdViewerOverlay label="Loading MD trajectory" detail={detail}>
            {load === "downloading" && pct != null && (
              <div role="progressbar" aria-label="Trajectory download" aria-valuenow={pct} className="h-1 w-48 overflow-hidden rounded-full bg-border/50">
                <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
              </div>
            )}
          </MdViewerOverlay>
        )}
      </div>
      {load === "ready" && frames > 1 && (
        <div className="mt-1.5 flex items-center gap-2 text-[10px] text-muted-foreground">
          <button
            type="button"
            aria-label={playing ? "Pause trajectory" : "Play trajectory"}
            onClick={() => setPlaying((p) => !p)}
            className="flex h-5 w-5 items-center justify-center rounded-sm hover:text-foreground"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <input
            type="range"
            aria-label="Trajectory frame"
            min={0}
            max={frames - 1}
            value={frame}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
            className="h-1 min-w-0 flex-1 accent-sky-500"
          />
          <span className="tabular-nums">
            {frame + 1} / {frames}
          </span>
        </div>
      )}
    </div>
  );
}
