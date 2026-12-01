# MD simulation tool — live recon (chat.bio.xyz)

Recorded 2026-10-16 in the Browser pane (account `lagov80318`, pay-as-you-go). Chat `0b9e6645-1fb6-40e6-8d3e-87cc920351a7`, job `599e9dc1-2dbd-46ae-85c9-294813c90cc9`.
Screenshots: `md/screenshots/01…05`. Icons: `qa/icons-md.json`. Build contract = this file (no separate spec — small slice).

## What could and could not be captured live

| State | Source |
|---|---|
| Empty state, MD chip selected | live DOM + screenshot 01 |
| Input form — "Upload docked complex" / "Receptor + binder sequences" | live DOM + screenshots 02, 03 |
| Submitting → Preparing → Setting up & equilibrating (log trace, ETA, elapsed) | live DOM + polling payloads, screenshot 04 |
| Error | live DOM + screenshot 05 |
| **Producing** (progress bar, live RMSD line + chart) and **Complete** (validation panel, trajectory viewer, binding movie) | **read from the shipped JS bundle** — never rendered live |

The live run (1YCR example, Quick) **failed ~2m 20s after submit**: `MD tool failed: MD validation produced no verdict; verify that MD_MODAL_URL is configured and the complex is eligible`. The deployment's MD backend is not configured, so no success state exists to record on this account (same situation as Scientific Report). The producing/complete UI was recovered from the page chunk `app/(protected)/chat/[sessionId]/page-*.js` (component `eX`/`eZ`), chunk `19518` (module `26093` = result panel, `29809` = verdict helper, `34683` = collapsible, `13216` = movie card, `6014` = MP4 download) and the lazy chunk `23376.<hash>.js` (`MdTrajectoryViewer`, Mol*). Every className below is verbatim from source; behaviour is read, not observed.

## Flow

1. `/chat` → composer chip **MD simulation** (menu row "MD simulation" under *Drug discovery tools*; chip row is now Deep Research · Binder Design · Target Analysis · MD simulation). Placeholder `Co-fold a receptor + binder (or upload a docked complex) to run MD…`.
2. **Send does not start a run.** `POST /api/chat/conversations/create` + `/api/auth/bioagents-token`, hard-nav to `/chat/<uuid>` (~3 s). The page shows **only** the MD card — no user bubble, no assistant message. The prompt is the grey `· <prompt>` text in the card header. Title bar says "New Chat"; sidebar Recents lists the prompt.
3. In the card the user picks input mode + depth and presses **Run MD (depth)**. A run needs either a docked-complex PDB, or a receptor (PDB id *or* sequence) plus a binder sequence.
4. **Reload loses the card** (state is in-memory only): the chat becomes "Untitled Conversation" with an empty body. The hook also gives up with "Lost contact with the MD job. It may still be running — reload to reattach." after 15 failed polls.

The composer under the card stays enabled and is an ordinary chat composer.

## API (the only thing a different backend has to implement)

| Call | Body / response |
|---|---|
| `POST /api/tools/md/submit` (headers: `Authorization`, `Idempotency-Key`) | `{mode:"complex"\|"sequences", target_sequence?, binder_sequence?, target_pdb_id?, complex_pdb_b64?, depth:"quick"\|"triage"\|"standard"\|"rigorous", target_chain:"A", binder_chain:"B"}` → `202 {job_id, design_id:"md", depth, status:"queued", status_url}` |
| `GET /api/tools/md/<job>` | `{job_id, status:"queued"\|"processing"\|"completed"\|"failed"\|"cancelled", created_at, updated_at, error?, result?:{results:[{id, metrics}]}}` |
| `GET /api/tools/md/<job>/events?after=<seq>` | `{job_id, events:[{sequence, event:"progress", payload}]}` |
| `POST /api/tools/md/<job>/stop` | cancels |
| `GET <mdToolArtifact>(job, design, "movie"\|"trajectory")` | `{url}` (≤3 tries, 400·2ⁿ ms backoff on 5xx) → mp4 / multi-model PDB |

Polling: both GETs every **4 s** (first after 0.8 s); the network log showed ~5.3 s because status + events fire together. Elapsed ticks every 1 s.

Captured event payloads (in order):
```
1 progress {stage:"resolving_complex", message:"Preparing docked complex…", mode:"complex", depth:"quick", replicas:8, production_ns:1, equil_ps:100, target_chain:"A", binder_chain:"B"}
2 progress {stage:"md_running", message:"Preparing MD replica submissions…", depth:"quick", replicas:8, production_ns:1, equil_ps:100}
3 progress {md_progress:{stage:"submitting", replicas_total:8, production_ns:1, depth:"quick"}}
```
Read from source (not seen live): `progress {md_progress:{ns_completed, production_ns, interface_rmsd_series:[[ns, Å],…]}}` while producing. Timeline seen: queued 0–83 s, processing from 83 s, failed at ~140 s.

Depth presets (button `title`): Quick `1 × 10 ns · fastest`, Triage `1 × 30 ns`, Standard `3 × 50 ns`, Rigorous `3 × 100 ns · deepest`. (The server preset for Quick actually reported `8 replicas × 1 ns · 100 ps equilibration`.)

Result metrics (`result.results[0].metrics`, all optional): `md_depth, md_stable_pass, md_interface_rmsd_last_window, md_interface_rmsd, md_hbond_occupancy, md_contact_persistence, md_mmgbsa_dg, md_mmgbsa_sem, md_radius_of_gyration, md_ns_completed, md_replica_total, md_replica_pass_count, md_replicas_launched, md_filter_reason, md_movie_key, md_trajectory_key`.

## State machine (client)

`input → submitting → preparing → equilibrating → producing → finalizing → complete | error`

Phase labels: input `""`, submitting `Submitting…`, preparing `Preparing docked complex`, equilibrating `Setting up & equilibrating on Modal`, producing `Running production dynamics`, finalizing `Analyzing interface + rendering movie`, complete `Complete`, error `Error`.

- Events with `stage:"resolving_complex"` → phase `preparing`; log `phase` line = message, plus `info` line `Preset: {replicas} × {production_ns} ns · {equil_ps} ps equilibration`. `stage:"md_running"` → `equilibrating` (unless already producing/finalizing); log line = message (default `Dispatched to Modal — equilibrating…`).
- `md_progress` with `ns_completed > 0` → `producing` (`finalizing` once `ns_completed ≥ production_ns`); `interface_rmsd_series` replaces the chart series; each new last point logs a `tick` line `Production {ns:.1f} ns · interface RMSD {Å:.2f} Å · holding ✓|drifting` (holding when < 3 Å).
- ETA = linear extrapolation from the first progress sample: `(now − t₀)/(ns − ns₀) × (production_ns − ns)`; `ETA estimating…` until two samples exist.
- On `completed`: log `Complete · MD-stable ✓|not MD-stable[ · ΔG x.x kcal/mol]` (kind ok/warn), `design = {id, engine:"md_tool", metrics, passed_filter:true}`.
- On `failed`/`cancelled`: error = `status.error` or `MD job <status>`. **Stop** → `POST …/stop`, local error `Cancelled`. **Start over** resets to the input form. Log keeps the last 200 lines; each line is stamped with elapsed seconds.

## DOM + classes

Card (all phases): `div.my-3.rounded-lg.border.border-sky-500/25.bg-sky-500/[0.03].p-3[data-testid=md-tool-card]` — rect at 1440: x 516.5, w 768 (thread column `mx-auto max-w-3xl py-6`, `flex flex-col gap-2`). Computed bg `oklab(0.685 -0.0912 -0.1423 / .03)`, border same /.25.
Header: `div.mb-2.flex.items-center.gap-2` → `IconAtom h-4 w-4 text-sky-400` · `span.font-medium.text-foreground.text-sm "MD simulation"` · `span.truncate.text-[11px].text-muted-foreground "· <prompt>"`.

**Input** `div.space-y-3[md-input-form]`
- mode tabs `div.flex.gap-2` → `button.rounded.border.px-2.py-1.text-[11px]` + active `border-sky-500/50 bg-sky-500/10 text-sky-300` / idle `border-border text-muted-foreground` (`md-mode-complex`, `md-mode-sequences`).
- complex: hidden `input[type=file][accept=.pdb][md-file-input]`; dropzone `button.flex.w-full.items-center.justify-center.gap-2.rounded.border.border-dashed.border-border.py-3.text-[11px].text-muted-foreground.hover:border-sky-500/50` with `IconArrowWallUp h-3.5 w-3.5` and text `Upload a docked complex PDB (chain A = receptor, B = binder)` (becomes the file name once chosen); example link `button.text-[11px].text-sky-400.hover:underline.disabled:opacity-50[md-example-1ycr]` `Try an example: MDM2–p53 (1YCR)` (→ `Loading…` while it fetches `/fixtures/1ycr.pdb`; sets depth quick; label `1ycr.pdb (MDM2–p53)`).
- sequences: `input[md-target-pdb-id]` (`w-full rounded border border-border bg-black/20 px-2 py-1 text-[11px]`, ph `Receptor PDB id (e.g. 1YCR) — or paste a sequence below`), two `textarea.h-16.w-full.rounded.border.border-border.bg-black/20.px-2.py-1.font-mono.text-[10px]` (`md-target-seq` ph `Receptor sequence (optional if PDB id given)`, `md-binder-seq` ph `Binder sequence`), note `p.text-[10px].text-muted-foreground/70`: `Co-fold uses Boltz-2 (needs a target MSA; ~5–10 min). For a fast run, upload a docked complex instead.`
- depth `div.flex.flex-wrap.gap-1.5[md-depth-select]` → `button.rounded.border.px-2.py-1.text-[10px]` (same active/idle colours) `[data-md-depth]`.
- run `button.w-full.rounded.bg-sky-500/90.py-1.5.font-medium.text-[11px].text-white.hover:bg-sky-500.disabled:opacity-40[md-run]` `Run MD ({depth})`; enabled when a PDB is loaded (complex) or (target seq **or** PDB id) **and** binder seq (sequences).

**Progress** `div.space-y-2.5[md-progress]`
- `div.flex.items-center.gap-2.text-[12px].text-foreground`: `IconLoader h-3.5 w-3.5 animate-spin text-sky-400`, `span.font-medium` phase label, optional `span.text-[10px].text-muted-foreground "· 8 × 1 ns"` (replicas × production_ns).
- `div.flex.flex-wrap.gap-x-4.gap-y-0.5.text-[10px].text-muted-foreground`: `elapsed <span.tabular-nums.text-foreground>7s</span>` (format `Xs` / `Xm YYs`), `[md-eta]` `ETA ~<tabular>…` or `ETA estimating…`, and while producing/finalizing `<tabular>{ns.1f}</tabular> / {production_ns} ns`.
- bar: producing → `div.h-1.5.w-full.overflow-hidden.rounded-full.bg-border/50 > div[md-progress-bar].h-full.rounded-full.bg-sky-500.transition-all` width = ns/production_ns %; otherwise indeterminate `bg-border/40 > div.h-full.w-1/3.animate-pulse.rounded-full.bg-sky-500/40`.
- live RMSD line (once a point exists) `p.text-[11px].text-muted-foreground[md-live-rmsd]` `interface RMSD <span.tabular-nums.text-emerald-400|text-amber-400>1.82 Å</span> holding ✓|drifting`.
- chart (≥2 points) `svg[md-tool-rmsd-chart].mt-2.w-full.max-w-[320px]` 320×140: axes `stroke-border` at x=30 / y=120; dashed `stroke-rose-400` line at 3 Å labelled `3 Å (stable ≤)` (`fill-rose-400 text-[9px]`, end-anchored x=312); series `polyline.fill-none.stroke-primary` stroke 1.5 + last point `circle r=2.5 fill-primary`; y max = 1.1 × max(3.5, series), x max = max(production_ns, last ns, 1); labels `text-[9px] fill-muted-foreground` (y max top-left, `0`, `{ns} ns` bottom-right).
- log `div.max-h-40.overflow-y-auto.rounded.border.border-border/60.bg-black/30.p-2.font-mono.text-[10px].leading-relaxed[md-log-trace]` rows `div.flex.gap-2` = `span.shrink-0.text-muted-foreground/50.tabular-nums "[1m 23s]"` + text coloured by kind: info `text-muted-foreground`, phase `text-sky-300`, tick `text-foreground`, ok `text-emerald-400`, warn `text-amber-400`, error `text-rose-400`.
- `button.text-[10px].text-rose-400.hover:underline "Stop"`.

**Error** `div.space-y-2[md-error]` → `p.text-[11px].text-rose-400` message + `button.text-[10px].text-sky-400.hover:underline "Start over"`. Screenshot 05.

**Complete** (from source)
1. `div.mb-2.flex.flex-wrap.gap-x-4.text-[10px].text-muted-foreground` → `ran in <tabular text-foreground>1m 12s</tabular>`.
2. Validation panel `div.mb-3.rounded-lg.border.border-sky-500/20.bg-sky-500/[0.03].p-3[md-validation-panel]` containing a default-open collapsible (`space-y-2`; header row `flex min-h-7 items-center justify-between gap-2`, title button `h3.font-semibold.text-foreground.text-sm` = `MD validation · {depth}`, marker `IconAtom h-3.5 w-3.5 text-info`; right side: verdict badge + `IconChevronBottom size-3.5` (rotates −90° when closed)).
   - Badge `span.rounded-sm.border.px-2.py-0.5.font-medium.text-[10px]` + status colours (below): `MD-stable` (pass) / `Not MD-stable` (fail) / `Stability not established` (unknown). `data-testid` = `md-validated-badge` when stable else `md-stability-badge`.
   - `p.mb-1.text-muted-foreground.text-xs`: `{pass}/{total} completed replicas stable · {launched} launched` (or `Completed replica results not reported`). If `md_replicas_launched` null: `Launched replica count is not reported; completion coverage is unknown.` If total < launched: warn text `Partial replica evidence: some launched replicas did not return a usable result.`
   - `p.mb-2.text-[10px].text-muted-foreground`: `Replica consensus policy not reported. Historical policy and metric calculation versions are not recorded; values are shown as reported.`
   - 2-col grid `grid grid-cols-2 gap-2`, tile `rounded-sm bg-muted/40 px-2 py-1.5` (title = tooltip): label `text-[10px] text-muted-foreground` + `IconCircleInfo h-3 w-3 text-muted-foreground/60`, value `font-semibold text-sm tabular-nums`. Tiles: **Interface RMSD** `x.xx Å` · **H-bond occupancy** `NN%` · **Native contacts retained (Q)** `NN%` · **MM-GBSA ΔG estimate** `x.x kcal/mol`; absent → `Not reported`.
   - `p.mt-2.text-[10px].text-muted-foreground`: `MM-GBSA is an advisory energy estimate, not measured binding affinity.`; `md_filter_reason` → `p.mt-2.text-muted-foreground.text-xs` `Reported MD note: …`.
   - 3-col `mt-2 grid grid-cols-3 gap-x-3 gap-y-1 text-[10px] text-muted-foreground`: `ΔG SEM: ±x.x kcal/mol`, `Rg: x.x Å`, `Simulated: N ns` (value `tabular-nums text-foreground`, `—` when null).
   - Trajectory (when `md_trajectory_key`): `p.mb-1.text-[10px].text-muted-foreground/70 "Trajectory (play / scrub)"` then viewer `div.relative.h-72.w-full.overflow-hidden.rounded-lg.bg-viewer-canvas` (Mol*, controls left/right/top hidden, trajectory-controls + animation shown, cartoon coloured by chain id). Loading overlay (`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-lg bg-viewer-canvas px-6 text-center text-muted-foreground`): label `Loading MD trajectory`, detail `Downloading trajectory… 12.3 MB / 20.1 MB` → `Rendering frames…` → `Loading trajectory…`, `h-1 w-48` progress while downloading. Failure: `rounded-md border border-dashed border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground` `MD trajectory isn't available for this design yet.` + reason `text-[10px] opacity-70`.
   - Binding movie (when `md_movie_key`): `div.overflow-hidden.rounded-xl.border.border-border.bg-card[binder-md-movie]`: header `flex flex-wrap items-start gap-3 border-b border-border px-4 py-3` = tile `h-9 w-9 rounded-lg border border-sky-500/20 bg-sky-500/10` with `IconClapboard h-5 w-5 text-sky-500`, `h3.font-semibold.text-foreground.text-sm "Binding movie"`, right `MP4` link-button (`h-auto gap-1 p-0 text-muted-foreground text-xs hover:text-foreground`, `IconArrowWallDown size-3.5`; `Downloading…` / `Retry download` + `Download failed. Try again.` in `text-status-fail-text`). Body `<video[md-movie-player] aspect-video w-full bg-viewer-canvas controls autoplay loop muted playsInline>` with a loading overlay `Loading binding movie…`; unavailable → `p.text-muted-foreground.text-sm "Binding movie unavailable."` + outline `Retry movie`. No key → `p.mt-3.text-muted-foreground.text-xs "Binding movie not reported."`
3. `<details class="mt-2">` `summary.cursor-pointer.text-[10px].text-muted-foreground.hover:text-foreground "Run log"` + the log trace.

Status tokens (dark, computed on `:root`): pass text `#6ee7b7` border `#0a4a35` surface `#04231a`; warn `#fcd34d` / `#4a3407` / `#241a02`; fail `#fca5a5` / `#4a1414` / `#240a0a`; info `#60a5fa`; muted `#141414`; border `#333`; primary `#8edc87`; foreground `#fafafa`; muted-foreground `#a1a1aa`. Verdict colour = `Qs(verdict)`: true → pass, false → fail, null → `border-border bg-muted/20 text-muted-foreground`.

## Not captured / known gaps
- No successful run: producing/complete states and numbers are source-derived; the Mol* controls bar look and the real MP4 are not seen. The clone swaps Mol* for NGL (already a dependency) and keeps the "multi-model PDB" contract.
- Sequences mode was not submitted (Boltz-2 co-fold, 5–10 min, would hit the same unconfigured MD backend). Its stage messages are unknown — the UI just prints whatever `message` arrives.
- Live chip/menu naming has drifted from the clone's recon (menu now: Add files · Research mode Fast/Deep Research · Biomedical databases · Drug discovery tools Segment images / Track cells / Target Analysis / MD simulation; Scientific Report is gone).
- Left in the scratchpad: a 34 KB Vercel checkpoint HTML from a blocked `curl` of the chunk (not bypassed — chunks were read through the already-authorised pane instead).
