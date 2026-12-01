---
slice: 008-durable-workflow
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 008. Run the pipeline on the server so a run survives restart

## Purpose

Replace the browser-tab controller (`run-session.ts`) with a server-side workflow that can be interrupted and resumed, and that runs the candidate service from 003 as a stage.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 008a

**Choose a workflow engine by recovery.** Requires 007b.

Use a recorded service double to exercise retrieval, uncertain submission, polling and export boundaries. Write down the recovery result and engine choice from the existing shortlist.

**Review and test.** Interrupt immediately after the remote service accepts a job but before its ID is saved. Reconcile by idempotency key and show exactly one job and one committed result.

### 008b

**Resume one candidate job on the server.** Requires 008a.

Move the candidate stage into the chosen durable workflow. Persist job identity, status, retries and artifact checks separately from scientific review.

**Review and test.** Start the recorded run, close the browser, restart the process during polling and reopen it. Check that the same job produces the same saved candidate.

### 008c

**Stop a run within its budget.** Requires 008b.

Apply bounded retries, cancellation and spend limits at the server boundary. Record the estimate before paid work and retain completed artifacts.

**Review and test.** Simulate a cancelled run and an exhausted budget. Inspect the partial run and verify that no additional paid stage starts.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S1b).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
