---
slice: 008-durable-workflow
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 008. Run the pipeline on the server so a run survives restart

## Purpose

Replace the browser-tab controller (`run-session.ts`) with a server-side workflow that can be interrupted and resumed, and that runs the candidate service from 003 as a stage.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S1b). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: B (v1 extended: the rest of the disease-first workflow, tested)
- Depends on: 007
- Relative size: medium to large

Draft scope:

- Pick the workflow engine (Vercel Workflow SDK, Inngest or DBOS) with one exercise: interrupt a run during retrieval, remote submission, polling and export, and recover.
- Idempotency keys, persisted remote job ids before polling, bounded retries, cancel, and a spend ceiling enforced by the orchestrator.
- Stage states `pending`, `running`, `succeeded`, `failed`, `cancelled`, `blocked`, `skipped`, with artifact validation and scientific review tracked separately.

Draft done-when:

- The interrupt-and-resume test passes with no duplicate completed jobs.
- The engine choice is written down with the test result.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
