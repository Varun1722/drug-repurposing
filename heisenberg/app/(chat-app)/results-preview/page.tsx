"use client";

import { openResultsPanel, ResultsPanel, SCENARIOS, useResultsDemo, useResultsPanel } from "@/components/sections/chat-app/results";

/**
 * Preview of the results panel on example data, inside the real app shell. It is a review page,
 * not a product screen: the buttons on the left jump between the panel's states, and the panel's
 * own buttons work on a small simulation (see useResultsDemo). Nothing here calls the backend.
 * Remove this route once the panel is wired to the pipeline.
 */
export default function ResultsPreviewPage() {
  const { scenario, setScenario, props, log } = useResultsDemo("ready");
  const panel = useResultsPanel();

  return (
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-6 max-sm:max-h-[38%] sm:px-6">
        <div>
          <h1 className="font-semibold text-lg">Results panel preview</h1>
          <p className="mt-1 max-w-prose text-muted-foreground text-sm">
            Example data, not a real run. Pick a state to see how the panel looks, or use the panel&apos;s own buttons: they run a small simulation.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Panel state">
          {SCENARIOS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={scenario === s.key}
              onClick={() => setScenario(s.key)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors ${
                scenario === s.key ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {!panel.open && (
          <button type="button" onClick={openResultsPanel} className="w-fit cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent">
            Reopen results panel
          </button>
        )}

        <div>
          <h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">Last actions</h2>
          {log.length === 0 ? (
            <p className="mt-1 text-muted-foreground text-xs">Nothing yet.</p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-xs">
              {log.map((l, i) => (
                <li key={`${i}-${l}`}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ResultsPanel {...props} />
    </div>
  );
}
