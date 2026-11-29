"use client"

// "My runs": the signed-in user's saved runs (GET /api/runs), newest first. A run can be opened
// on the page (read-only, see handleOpenRun in app/page.tsx) or downloaded as JSON.

import { useState } from "react"
import { Download, FolderOpen, History } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { apiFetch } from "@/lib/api-fetch"
import type { RunStatus, RunSummary } from "@/lib/db-schema"
import { errorMessageFrom } from "@/lib/warnings"

interface RunRow {
  id: string
  disease: string
  status: RunStatus
  summary: RunSummary
  createdAt: string
}

const STATUS_LABEL: Record<RunStatus, string> = { running: "Unfinished", done: "Finished", failed: "Failed" }

function describe(summary: RunSummary): string {
  const parts = [
    summary.proteins !== undefined && `${summary.proteins} proteins`,
    summary.drugs !== undefined && `${summary.drugs} drugs`,
    summary.docked !== undefined && `${summary.docked} docked`,
  ].filter(Boolean)
  const best = summary.top?.[0]
  return [parts.join(" · "), best && `best: ${best.drug} on ${best.protein}`].filter(Boolean).join(" — ")
}

async function downloadRun(run: RunRow): Promise<void> {
  const res = await apiFetch(`/api/runs/${run.id}`)
  if (!res.ok) throw new Error(await errorMessageFrom(res, `Export failed (HTTP ${res.status}).`))
  const url = URL.createObjectURL(new Blob([JSON.stringify(await res.json(), null, 2)], { type: "application/json" }))
  const a = document.createElement("a")
  a.href = url
  a.download = `heisenberg-run-${run.disease.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${run.createdAt.slice(0, 10)}.json`
  a.click()
  // Released later: revoking at once can cancel the download in Safari and older Firefox.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function RunsPanel({ onOpenRun, busy }: { onOpenRun: (runId: string) => Promise<void>; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const [runs, setRuns] = useState<RunRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState<string | null>(null)

  async function load() {
    setRuns(null)
    setError(null)
    try {
      const res = await apiFetch("/api/runs")
      if (!res.ok) throw new Error(await errorMessageFrom(res, `Could not load your runs (HTTP ${res.status}).`))
      setRuns(((await res.json()) as { runs: RunRow[] }).runs)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your runs.")
    }
  }

  async function act(key: string, action: () => Promise<void>, closeAfter = false) {
    setWorking(key)
    setError(null)
    try {
      await action()
      if (closeAfter) setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.")
    } finally {
      setWorking(null)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) void load()
      }}
    >
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2">
          <History className="h-4 w-4" aria-hidden="true" />
          My runs
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-4 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>My runs</SheetTitle>
          <SheetDescription>
            Your saved runs, newest first. Open one to see its results, or download it as JSON.
          </SheetDescription>
        </SheetHeader>

        {busy && (
          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            A run is in progress. You can open a saved run once it finishes.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="-mx-2 flex-1 overflow-y-auto px-2" aria-busy={runs === null && !error}>
          {runs === null && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
          {runs?.length === 0 && (
            <p className="text-sm text-muted-foreground">No saved runs yet. Start one by naming a disease.</p>
          )}
          <ul className="space-y-2">
            {runs?.map((run) => (
              <li key={run.id} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{run.disease}</p>
                    <p className="text-xs text-muted-foreground">
                      <time dateTime={run.createdAt}>{new Date(run.createdAt).toLocaleString()}</time>
                    </p>
                  </div>
                  <Badge variant={run.status === "failed" ? "destructive" : run.status === "done" ? "secondary" : "outline"}>
                    {STATUS_LABEL[run.status]}
                  </Badge>
                </div>
                {describe(run.summary) && <p className="mt-1 text-xs text-muted-foreground">{describe(run.summary)}</p>}
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={busy || working !== null}
                    onClick={() => act(`open-${run.id}`, () => onOpenRun(run.id), true)}
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    {working === `open-${run.id}` ? "Opening…" : "Open"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5"
                    disabled={working !== null}
                    onClick={() => act(`export-${run.id}`, () => downloadRun(run))}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {working === `export-${run.id}` ? "Exporting…" : "Export JSON"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  )
}
