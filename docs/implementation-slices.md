# Implementation slices

1 December 2026 · Proposal for review · Slice L (remove legacy) is built on `chore/remove-legacy`; nothing else is built yet

Splits the work in [house-md-v2-plan.md](house-md-v2-plan.md) into slices that each end in one reviewable PR into `develop`. It follows [problem-statement.md](problem-statement.md) (v1 disease-first, then v2 target-first) and [stage1-spec.md](stage1-spec.md) (tasks T1 to T8). The revised plan strengthens each milestone; it is not a third product.

**Order:** finish and evaluate v1, pass a gate, then build v2 target-first, then optional extensions.

## 1. Starting point (checked in the code on `f60f892`)

- **Stage 1:** T1 to T3 are done (reference data, MATRIX store, TxGNN smoke test). T4 (`generate_candidates`), T5 to T7 (benchmark) are not started. `services/stage1/src/stage1/` has no candidate function and no HTTP service yet.
- **Web app:** the live pipeline runs in the browser tab (`components/sections/chat-app/run-session.ts`). It is docking-first: literature review, LLM-extracted proteins, structures, GNINA docking, then report. Nothing in it comes from MATRIX or TxGNN.
- **Two things are called "legacy"**, and they are different (section 2).

## 2. Legacy: what can go

The rule is "remove what is unused". I checked each item by finding what imports it.

### Remove in slice L (nothing live depends on these)

| Item | Evidence it is unused |
|---|---|
| `legacy/python-pipeline/` (38 files, 3.1 MB, 358 offline tests) | Its README says nothing outside it imports it and it imports nothing from the app. Only docs and code comments mention it. |
| `heisenberg/app/legacy/page.tsx` (1,462 lines), the old single-page UI | The new chat (`run-session.ts`, merged in PR #15) runs the same steps. Only links to it are comments and the protected-paths list. |
| `components/app-header`, `research-panel`, `data-panel`, `drug-detail-panel`, `report-panel`, `runs-panel`, `molecule-viewer` | Each is imported only by `app/legacy/page.tsx` or by another item in this list. |
| `/results-preview` route, `results/fixtures.ts`, `results/useResultsDemo.ts` | The ui-integration plan says to delete them once the panel is fed by the pipeline. Slice 4 did that. |
| `/legacy` and `/results-preview` entries in `lib/protected-paths.ts` and `tests/protected-paths.test.ts` | They go with the routes. |
| Synchronous `dock` endpoint in `services/docking/gnina_worker.py`, and the `GNINA_ENDPOINT_URL` variable | Only `legacy/python-pipeline/agent3.py` used it. Removing it needs a Modal redeploy, which is yours to run. |
| Comments and docs that point at `legacy/` | `README.md`, `docs/roadmap.md` (sections 1, 2, 3, 6), `heisenberg/prompts/README.md`, and comments in `lib/pubchem.ts`, `lib/pdb.ts`, `lib/rounds.ts`, `run-session.ts`, `conversation-store.ts`. |

Positional "confidence" (`90 - i * 5`) lived in the old `data-panel`, so it disappears with this slice.

### What you lose, and where it comes back

- **Edge-case tests for SMILES canonicalization, CIF-to-PDB and PubMed XML.** They were the behavioural reference for roadmap section 2. After deletion they stay in git history. I will record the last commit that contains them (`f60f892`) next to those roadmap items. They are needed in S3 (PubMed) and S6 (chemistry preparation).
- **The two extra paper prompts** (`therapeutic_landscape`, `conclusion`). Same: in history, and the roadmap item points at the commit.
- **The drug detail view** (confidence gauge, molecule viewer). It has no screen in the new design yet. It is rebuilt in S3 as part of the dossier, with named scores instead of a gauge.
- **Unattended CLI runs.** Gone until the durable workflow in S1 exists.

### Kept on purpose, not legacy

Docking code (`services/docking/`, `lib/dock-*.ts`, the structure routes, `lib/pdb.ts`). The problem statement says to keep it for v2 and take it off the v1 path. S6 uses it. It stays, but stops being the default path in S3.

## 3. Slices

Each slice is one branch and one PR off `develop`. Sizes are relative.

| Slice | What it delivers | Done when | Size |
|---|---|---|---|
| **L Remove legacy** | Everything in section 2. | `grep -ri legacy` finds only deliberate mentions. `pnpm test`, `tsc` and `next build` pass. `services/docking` tests pass. | small |
| **S0 Scientific honesty** | Scores carry their real names (GNINA pose score, CNN affinity, Vina). Replace "N% confidence" wording in `api/chat`, `api/analyze`, `api/report`, `api/expand`. Split stage categories so unknown, withdrawn and approved-for-indication are not folded into `novel` (`lib/stage.ts`). Log actual docking parameters. Fix stale statements in the docs (the list in plan section 3). | Fixtures for score names and stage categories. A check that no output says "confidence %" for a docking score. | small to medium |
| **S1a Evidence records** | Postgres tables and TypeScript types for `RunManifest`, `EvidenceRecord`, `ClaimRecord`, `StageResult`, `DecisionRecord` (plan section 5.1). Additive migration. | Records round-trip in the PGlite test setup. Every claim needs an evidence id or an `unverified` label. | medium |
| **S1b Durable workflow** | A server-side run that survives restart, replacing the browser controller. Engine picked by one recovery exercise (Vercel Workflow SDK, Inngest, DBOS): interrupt during retrieval, submission, polling and export. Idempotency keys, persisted job ids, cancel, spend ceiling. | Interrupt-and-resume test passes with no duplicate completed jobs. Engine choice written down with the test result. | medium to large |
| **S1c Canonical dossier export** | One JSON dossier per run plus a rendered view from it. Reports render from stored records and make no new searches. | A recorded run exports the same dossier twice, byte for byte. | small to medium |
| **S2a Candidate service** | T4: `generate_candidates` in `services/stage1` with the output contract from the spec (per-model score and rank, flags, snapshot ids). Async submit/poll HTTP API. TypeScript adapter. | Five development diseases, including a merged-node disease and one no model covers, return full tables. | medium |
| **S2b Honest TxGNN** | Validate the checkpoint config and settle seed and split (smoke script says `complex_disease` seed 42; spec says `full_graph` seed 1). Restrict to the curated drug list by default. Add `n_known_indications`, `borrow_weight`, and the low-confidence flag. Compare models on the common universe and on full coverage. | Checkpoint manifest with hashes. Tables show what was dropped by mapping and filtering. | medium |
| **S2c Benchmark lock** | T5: ground truth from ClinicalTrials.gov with the 100-pair audit. T6: random, popularity and similar-disease baselines. Freeze the manifest (cutoffs, grouping, metrics, exclusions) before any result is looked at. The 20 existing diseases stay development data. | Frozen benchmark manifest; baseline tables in the same format as model tables. | medium |
| **S3 First evidence dossier** | Top 10 dossiers for one disease without docking: ChEMBL (exists), Open Targets, ClinicalTrials.gov, openFDA, PubMed with a real XML parser instead of regexes, Exa for gaps. A counter-evidence pass per candidate, typed missing states, cited prose. The results panel shows the dossier. LLM candidate suggestions become a separately labelled exploratory channel. | Complete source lineage for each of the 10; unavailable sources shown as unresolved; a claim set a reviewer can audit. | large |
| **S4 Evaluation and gate** | T7: frozen comparison against the baselines with paired bootstrap intervals, mapping and evidence audits, error analysis. Written decision: promote, retain, or reject. | Reproducible package and the decision. **This is the v1 gate.** | medium |
| **S6 Target-first branch** | Built after the gate. Target intake, chemistry preparation (RDKit canonicalization, CIF-to-PDB), retained poses, controls and structural baselines. Reuses S1 records and S3 dossier. | Control report, pose artifacts, baseline comparison, cost accounting. | large |
| **S5, S7 Extensions** | Drug-first discovery; public perturbation evidence. Only with a demonstrated need and a test. | Not scheduled. | |

**Order change from the plan's table:** your note puts target-first (S6) before drug-first (S5), so S6 is built first. IDs stay the same for traceability.

### Dependencies and what can run in parallel

```
L → S0 → S1a → S1b → S1c ─┐
          │                ├→ S3 → S4 → [gate] → S6 → S5/S7
          └→ S2a → S2b → S2c ┘
```

- **S2a to S2c are Python work in `services/stage1`.** They do not touch the TypeScript app, so they can run beside S1 (the plan lists S2 after S1, but only the adapter needs S1). That needs two worktrees to avoid file clashes.
- **L, S0 and S1a all touch `heisenberg/`.** Run them one at a time.

## 4. Decided

- **2026-12-01:** slice L goes ahead as listed in section 2, on `chore/remove-legacy`.
- Still open: one branch per slice named for its slice (proposed), and the base branch for each PR.
