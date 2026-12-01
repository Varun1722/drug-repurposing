---
slice: 001-remove-legacy
status: done
created: 2026-12-01
updated: 2026-12-01
---

# 001. Remove the legacy Python CLI and the old single-page UI

## Purpose

Take out code nothing live uses, so later slices start from a repo that matches the product. The frozen Python CLI and the old `/legacy` UI kept pointing readers at behaviour the app no longer has.

## Original Slice Contract

### Behavior

- The repo no longer contains the Python CLI, the `/legacy` page, the components only that page used, the `/results-preview` review route, or the synchronous docking endpoint.
- The new chat and the async docking path are unchanged.

### Acceptance Criteria

- Each removed item has no remaining importer or caller.
- `pnpm test`, `npx tsc --noEmit` and `pnpm build` pass.
- The docking worker still compiles.
- Documentation and comments that pointed at the removed code are updated, and anything the roadmap still needs from it points at git history.

### Verification

- Test suite, type check, production build, and a search for leftover mentions.

### Expected Intermediate State

- The repo compiles, builds and passes tests.

### Likely Approach

- Find each item's importers, delete in one pass, then fix tests, the protected-paths list, docs and comments.

### Execution Fit

- Suggested owner: agent
- Reason: broad find-all-references and mechanical deletion.
- Human handoff: review the deletion list before merge.
- Agent fallback: none needed.
- Timebox: one session.

### Parallel Work Chunks

- Serial/local-only: the deletions, test edits and doc edits touch the same files.

### Scope Boundaries

- Included: `legacy/python-pipeline/`; `app/legacy` and the seven components only it used (`app-header`, `research-panel`, `data-panel`, `drug-detail-panel`, `report-panel`, `runs-panel`, `molecule-viewer`); the `/results-preview` route, example data and demo hook; the `dock` endpoint in `services/docking/gnina_worker.py`; matching entries in `lib/protected-paths.ts` and its test; docs and comments that referenced them.
- Excluded: the docking code and structure routes (kept for target-first, slice 014); any change to the new chat's behaviour.

### Risks

- Losing reference behaviour for SMILES canonicalization, CIF-to-PDB and PubMed XML parsing. Mitigated by pointing the roadmap items at commit `f60f892`.
- Modal keeps serving the old `dock` endpoint until the worker is redeployed.

### User-Facing Decisions

- The drug detail view has no screen in the new design and is removed until slice 010 rebuilds it. Decided 2026-12-01.
- No unattended CLI run until the durable workflow in slice 008 exists. Decided 2026-12-01.

## Readiness Notes

- Deletion list proposed with evidence for each item and approved by the user on 2026-12-01.
- Slice numbering follows delivery order; plan id S-numbers are kept in each slice's notes.
- Milestone: A (v1 candidate generation). Cross-references to other slices were renumbered on 2026-12-01 when the roadmap was regrouped into milestones.

## Implementation Notes

- Done on branch `chore/remove-legacy`, in two commits: the planning docs, then the removal. 60 files deleted.
- `@tailwindcss/typography` was also removed (not in the original list): nothing used the `prose` class once the old report panel was gone.
- `heisenberg/next-env.d.ts` was changed by the build and reverted.
- Roadmap items that need the old behaviour now cite `f60f892`; the two extra paper prompts are recoverable with `git show f60f892:legacy/python-pipeline/prompts/paper/<name>.prompt`.

## Test Notes

- Observed: `pnpm test` 528 of 528 pass (530 before; the two missing are the per-page protected-path checks for the removed routes). `npx tsc --noEmit` exit 0. `pnpm build` succeeds and the route list has no `/legacy` or `/results-preview`. `gnina_worker.py` compiles.
- Not exercised: the docking worker on Modal (it has no tests), and the app in a browser.

## Review Notes

- Pull request: https://github.com/Varun1722/drug-repurposing/pull/16, merged into `feat/new-agent` on 2026-12-01 (merge commit `b2a38f7`) with both CI checks passing and none failing.
- Still to do by the user: `modal deploy services/docking/gnina_worker.py` to stop serving the old endpoint.

## Completion Learnings

- **Git history is now the reference for removed behaviour.** Roadmap items for SMILES canonicalization, CIF-to-PDB and PubMed XML parsing cite commit `f60f892`. Slices 010 and 014 should read the old code and its tests from there, not rewrite from memory.
- **Docking scores are still named `confidenceScore` in code.** The worker's job events and the `api/analyze`, `api/report`, `api/expand` and `api/chat` routes all use that field name, so fixing only the user-facing wording would leave the misleading name in the data. This widens slice 002.
- **The worker's job events do not say which binding-site tier was used.** The old README implied they did. Slice 002's "log the actual docking parameters" should include the box method.
- **The removed `dock` endpoint is still reachable on Modal** until the worker is redeployed. It is the only open item from this slice.
- **Environment:** the default Homebrew `node` on this machine is broken (missing library). Use `/opt/homebrew/opt/node@22/bin`, which matches `engines` in `package.json`. The pnpm store is warm, so `pnpm install --frozen-lockfile --offline` works without downloading.
- **Pushing needs the right GitHub account.** `gh` and Git Credential Manager were signed in as an account without write access to the repo. `gh auth switch -u Varun1722` fixed it. Check the active account before the first push of a slice.
- **Push every commit before opening the PR.** PR 16 merged before a follow-up commit was pushed, so that commit needed a second PR (17). One PR per slice, fully pushed, avoids the split.
- **A grep for importers is a good first step for removals.** It found two items the original list missed (the unused typography plugin and a stale comment in `lib/rounds.ts`).
