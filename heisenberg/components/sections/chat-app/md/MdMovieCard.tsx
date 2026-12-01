"use client";

import { useEffect, useState } from "react";
import { CentralIcon } from "../icons";
import type { MdBackend } from "./md-types";
import { MdViewerOverlay } from "./MdViewerOverlay";

type Movie = { state: "loading" } | { state: "ready"; url: string } | { state: "unavailable"; message: string };
type Download = "idle" | "downloading" | "error";

/** "Binding movie" card: the run's mp4, autoplaying muted on loop, with a download link (source module 13216). */
export function MdMovieCard({ backend, jobId, designId }: { backend: MdBackend; jobId: string; designId: string }) {
  const [movie, setMovie] = useState<Movie>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [videoLoading, setVideoLoading] = useState(true);
  const [download, setDownload] = useState<Download>("idle");

  useEffect(() => {
    let dead = false;
    backend
      .artifact(jobId, designId, "movie")
      .then((url) => !dead && setMovie(url ? { state: "ready", url } : { state: "unavailable", message: "Binding movie unavailable." }))
      .catch(() => !dead && setMovie({ state: "unavailable", message: "Binding movie could not be loaded." }));
    return () => {
      dead = true;
    };
  }, [backend, jobId, designId, attempt]);

  async function save(url: string) {
    setDownload("downloading");
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(await res.blob()),
        download: `${designId.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 100) || "design"}-binding-movie.mp4`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
      setDownload("idle");
    } catch {
      setDownload("error");
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card" data-testid="binder-md-movie">
      <div className="flex flex-wrap items-start gap-3 border-border border-b px-4 py-3">
        <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-sky-500/20 bg-sky-500/10">
          <CentralIcon name="IconClapboard" aria-hidden="true" className="h-5 w-5 text-sky-500" />
        </div>
        <div className="min-w-32 flex-1">
          <h3 className="font-semibold text-foreground text-sm">Binding movie</h3>
          <p className="mt-1 break-all text-muted-foreground text-xs">Design {designId}</p>
        </div>
        {movie.state === "ready" && (
          <div className="flex shrink-0 flex-col items-start gap-1">
            <button
              type="button"
              aria-label={download === "idle" ? "Download MP4" : undefined}
              disabled={download === "downloading"}
              onClick={() => void save(movie.url)}
              className="inline-flex h-auto cursor-pointer items-center gap-1 p-0 text-muted-foreground text-xs hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <CentralIcon name={download === "downloading" ? "IconLoader" : "IconArrowWallDown"} aria-hidden="true" className={`size-3.5 ${download === "downloading" ? "animate-spin" : ""}`} />
              {download === "downloading" ? "Downloading…" : download === "error" ? "Retry download" : "MP4"}
            </button>
            {download === "error" && (
              <p role="alert" className="text-status-fail-text text-xs">
                Download failed. Try again.
              </p>
            )}
          </div>
        )}
      </div>

      {movie.state === "ready" ? (
        <div className="relative bg-viewer-canvas">
          <video
            aria-label="Binding movie"
            autoPlay
            controls
            loop
            muted
            playsInline
            preload="metadata"
            src={movie.url}
            data-testid="md-movie-player"
            className="aspect-video w-full bg-viewer-canvas"
            onCanPlay={() => setVideoLoading(false)}
            onLoadedData={() => setVideoLoading(false)}
            onPlaying={() => setVideoLoading(false)}
            onWaiting={() => setVideoLoading(true)}
            onError={() => setMovie({ state: "unavailable", message: "Binding movie could not be played. Try loading it again or download the MP4." })}
          />
          {videoLoading && <MdViewerOverlay className="bottom-16" label="Loading binding movie…" />}
        </div>
      ) : movie.state === "loading" ? (
        <div className="relative aspect-video bg-viewer-canvas">
          <MdViewerOverlay label="Loading binding movie…" />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <p role="status" className="min-w-32 flex-1 text-muted-foreground text-sm">
            {movie.message}
          </p>
          <button
            type="button"
            onClick={() => {
              setMovie({ state: "loading" });
              setVideoLoading(true);
              setAttempt((n) => n + 1);
            }}
            className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 font-medium text-xs hover:bg-accent"
          >
            Retry movie
          </button>
        </div>
      )}
    </div>
  );
}
