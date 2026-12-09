---
name: heisenberg-delivery
description: How work is delivered in Heisenberg - lanes, models, gates, review, sign-off, parallel worktrees and the learning rule. Use with every rolling-wave phase in this repo (prepare-next-slice, implement-slice, implement-tests, review-slice, complete-slice) and for chores, and when the user says "next slice", "implement this", "review the slice", "which lane", "complete the slice", or asks how work is planned, built, reviewed or signed off.
---

# Heisenberg delivery

The rolling-wave skills are the backbone: shape, prepare, implement, review, complete, with slices in `docs/rolling-wave/heisenberg/`. This skill adds what was decided on 2026-12-08. **Where it differs from a rolling-wave skill, this skill wins in this repo.**

- Code rules: `.claude/skills/tigerstyle/SKILL.md`.
- Smallest complete change: the ponytail skill.
- Precedence: tigerstyle (safety) > ponytail (lean) > rolling-wave principles (simple, surgical).
- The one conflict, smallest change against zero debt, is settled by a `// shortcut: <limit>, <when to upgrade>` comment plus a roadmap checkbox.

---

## 1. Pick a lane first

Ask: **can this change a result a researcher reads, or someone's access or money?**
- Yes: **science/security** lane.
- No, and the work is mechanical: **chore** lane.
- Otherwise: **feature** lane.
- When unsure, take the higher lane.

Record `Lane: <chore | feature | science/security>` in the slice contract.

| | Chore | Feature | Science/security |
|---|---|---|---|
| Examples | Enable one lint rule, rename, dependency bump, `noUncheckedIndexedAccess` fixes, roadmap §9.5 items | A route or workflow step, UI wiring, proxy auth, the job contract | Scores, eligibility, ID mapping, benchmark, cohort, auth, budgets, spend |
| Model | Haiku | Opus | Fable (design, build and review) |
| Prepare | One line: what and why | Short contract plus the TigerStyle block (§2) | Full contract plus the TigerStyle block; grill the decisions |
| Tests | Existing tests pass; add one only if behaviour changed | Same pass as the code (§3) | Written independently, from the contract (§3) |
| Review | CI gates only | 1 reviewer (§5) | 2-3 reviewers: correctness plus science or security (§5) |
| Extra gate | None | None | Stage 1 audit, benchmark comparison, security check or formal check (tigerstyle §14), as the contract names |
| Sign-off | Glance at the diff | Demo: input, output, one failure case | Demo plus the audit or benchmark numbers; the user signs off on the science |

The model split follows the organisation's rule (Haiku for mechanical work). Opus is used where the work needs judgement.

## 2. Prepare: the TigerStyle block

This adds to `prepare-next-slice`. Every feature and science contract carries this block, at most about 10 lines:

```
Lane:
Limits and budgets:   each with its estimate (network, disk, memory, CPU; rate limits; tokens; time)
Invariants:           what is asserted, and where it is checked twice (pair checks)
Failure cases:        each one becomes a test
Placement:            TypeScript or Python (roadmap §9.4); any change at a seam and its contract test
Explicit options:     settings that limit a resource or change results
Dropped data:         where anything left out is recorded, with its reason
Formal check:         none, or the property, its harm and the tool (tigerstyle §14)
```

The failure cases **are** the test list. This overrides `prepare-next-slice`'s rule against requiring a test plan, for the feature and science lanes only.

## 3. Build

This overrides `implement-slice` and `implement-tests`.

- **Chore and feature: tests in the same pass.** Write one test per failure case plus one test with invalid data, alongside the code. `implement-slice`'s "do not write tests" rule does not apply. Run `implement-tests` only if review asks for more coverage.
- **Science/security: independent tests.** A separate agent writes the tests from the contract's failure cases and invariants, without reading the implementation, in parallel with the implementer. Run them at the join. Tests written by the same session as the code miss things (003b's review learning).
- **Formal checks** named in the contract: write and check the model before the code it describes, so its findings shape the design. Property tests are written with the other tests (independently, in the science lane).
- **Agents:**
  - One owner per file.
  - The shared contract goes in the brief.
  - Agents run only checks on their own files.
  - The main session integrates and runs the full gates once (§4).
- **Frozen code is never edited:** `services/stage1/src/stage1/{benchmark_run,benchmark_metrics,benchmark_lock,baselines,cohort}.py`. New checks go in new files.

## 4. Gates: green before review

| Area | Commands |
|---|---|
| `heisenberg/` | `pnpm lint`, `npx next typegen && npx tsc --noEmit`, `pnpm test` |
| `services/stage1/` | `uv run ruff check`, `uv run pytest` |
| `services/docking/` | `uv run --python 3.11 --with pytest --with pydantic pytest services/docking/tests -q` (from the repo root) |
| Science lane, when Stage 1 outputs or rules change | `uv run python -m stage1.benchmark_audit`, plus the comparison the contract names |
| A formal check the contract names | Its one command, plus a record that it caught a deliberately broken variant (tigerstyle §14) |

CI runs only the `heisenberg/` row today (roadmap §9.5). Run the Python rows locally.

## 5. Review

This adds to `review-slice`.

- **Method:** `ponytail-review` on the diff, plus the six extra checks in tigerstyle §12.
- **Number of reviewers:** by lane (§1), not by mood.
- **One pass.** Every fix gets a test. A second pass happens only when a *Must fix* touched science or security.
- **Tag each finding** with a short kind, for the learning rule: `[kind: unbounded-loop]`, `[kind: swallowed-error]`, `[kind: missing-assert]`, `[kind: default-option]`, `[kind: dropped-data]`, `[kind: contract-drift]`, `[kind: id-mix]`, or a new short kebab-case kind when none fits.
- **A diff that touches a file a model covers** reruns the model. An intended change updates the model and its last-checked commit in the same PR.

## 6. Sign-off

The user is needed at three points only:
1. approving the contract and its decisions;
2. answering questions that block agents;
3. the demo in §1.

Everything else runs without waiting for the user.

## 7. Complete: notes and the learning rule

This adds to `complete-slice`. **The learning rule runs on every completion, without being asked.**

**Notes.**
- At most 5 bullets of completion learnings in the slice file.
- Open findings become checkboxes in `docs/roadmap.md` (§9.5, or the section they belong to), not prose in the slice.

**Learning rule.** For each `[kind: …]` finding of this slice:
1. Search earlier slices' Review Notes and Completion Learnings under `docs/rolling-wave/heisenberg/` for the same kind.
2. If it appeared before, **or** a machine check could catch it with a few lines of configuration, promote it to the cheapest layer that catches it:
   - **Configuration:** `heisenberg/oxlint.config.ts`, `heisenberg/tsconfig.json`, or `[tool.ruff.lint]` in `services/stage1/pyproject.toml`.
   - **A test** that fails on the pattern.
   - **A property test or a model** (tigerstyle §14), when the kind is an ordering or every-input bug, such as a double submit or a race.
   - **A rule line** in `.claude/skills/tigerstyle/SKILL.md`, only when none of the above can express it.
3. Record it as `Promoted: <kind> → <where>` in the completion learnings.
4. Never promote taste. Promote only what has caused, or would cause, a wrong result, a crash, a leak or lost data.

## 8. Parallel slices in worktrees

This is a standing user override (2026-12-08) of the rolling-wave rule "only one active slice".

- **When:** slices may be active together when neither requires the other in the delivery table (`docs/rolling-wave/heisenberg/project.md`, the "Requires" column) and their contracts share no files.
- **Isolation:** one git worktree and one branch per slice. The slice file is edited only on its own branch.
- **`project.md`** is edited only after a merge, by the main session, so parallel branches never conflict on it.
- **Merging:** in delivery-table order. Rebase the later branch onto the earlier one and rerun the gates (§4) after each merge.
- **Chores** run as a background queue in their own worktree, one rule or rename per commit. Their sources are roadmap §9.5 and the rollout list in `heisenberg/oxlint.config.ts`.
