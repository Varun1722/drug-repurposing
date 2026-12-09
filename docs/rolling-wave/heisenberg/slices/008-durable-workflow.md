---
slice: 008-durable-workflow
status: pending
created: 2026-12-01
updated: 2026-12-09
---

# 008. Run the pipeline on the server so a run survives restart

## Purpose

Replace the browser-tab controller (`run-session.ts`) with a server-side workflow that can be interrupted and resumed, and that runs the candidate service from 003 as a stage.

## Decisions

- **2026-12-08: the workflow engine is Inngest, hosted on Inngest Cloud's Free plan.** Basis: direct (user).
  - Development and 008a's recovery test run against the local Inngest Dev Server (`npx inngest-cli dev`, no account).
  - Previews and production use Inngest Cloud: a permanent free plan, not a trial. Its limits are 50,000 executions a month, 5 steps running at once (more steps wait in a queue; they do not fail), 30-day maximum run, 24 h of traces, and 2 preview-branch environments. Inngest's Vercel integration syncs the app on each deploy.
  - Use `concurrency` and `throttle` (they queue work). Never use `rateLimit` or `debounce` for work that must happen (they drop it). Inngest flow control also replaces the shared rate limiter planned in `docs/upstream-rate-limits.md` (layer 2).
  - Self-hosting is rejected for now. The engine must run all the time, and needs an external Redis and Postgres to be safe. On Google Cloud Run its defaults (in-memory queue, local SQLite) would lose queued runs whenever an instance is replaced.
  - Revisit hosting if run data becomes confidential (try Inngest's encryption middleware first), if more than 5 steps must run at once and Pro ($99 a month) costs more than self-hosting, or if runs must last longer than 30 days. Moving between Cloud and self-hosted changes only `INNGEST_BASE_URL` and the two keys.
  - 008a now confirms this choice instead of choosing. If Inngest fails the recovery test, reopen the choice from the shortlist (DBOS, Vercel Workflow).

## Planned pull requests

Pending outlines, not approvals or deployment instructions. See the [delivery table](../project.md#delivery-order).

### 008a

**Confirm Inngest by recovery.** Requires 007b.

Use a recorded service double to exercise retrieval, uncertain submission, polling and export boundaries. Run them on Inngest against the local Dev Server (see Decisions) and write down the recovery result.

**Review and test.** Before writing the workflow, model-check the job protocol (tigerstyle §14): submit, save the ID, poll, commit and charge, with a crash between any two steps and a service restart that forgets its jobs (Stage 1's `MAX_KEPT`). Properties: at most one remote job and one committed result per idempotency key; every job ends done, or failed with a reason. Then, on the Dev Server, interrupt immediately after the remote service accepts a job but before its ID is saved. Reconcile by idempotency key and show exactly one job and one committed result; this confirms the model's assumption about how Inngest replays a step.

- Lane: science/security
- Limits and budgets: one local fixture, bounded replay attempts and elapsed time; use references, not tables. Explicit options: queue depth, concurrency, lease/deadline, retry policy and retention window.
- Invariants: unique accepted job/result/charge per logical key; compare service ledger to durable run state. Failure cases: interrupted retrieval/submit/poll/export, forgotten job or unknown acceptance; fail with reason rather than blindly resubmit.
- Placement: TS/Inngest and recorded service double, no cloud activation. Dropped data: persist incomplete step, attempt history and failure reason. Formal check: TLA+/TLC before code; remove key reconciliation to show counterexample, then confirm replay assumption on real local engine.

### 008s

**Protect the worker seam before crossing a trust boundary.** Requires 008a. Deliver a locally exercised versioned submit/poll contract; no public exposure of the loopback service, credential provisioning or deployment.

- Lane: science/security
- Limits and budgets: bound request/response bytes, run-scoped jobs, queue/concurrency, submit attempts, poll count and total timeout; reject over-limit before enqueue.
- Invariants: authenticate and authorize caller for job/run before accept or read; bind idempotency key to caller, version and request digest. Pair-check result version, artifact hash and run/job identity. Never log credentials.
- Failure cases: invalid/missing credential, wrong-run poll, unknown version, conflicting key reuse, oversize, stale job and hash mismatch; replaying an identical authorized submit returns the original job. Demonstrate rejection with no work started or foreign data returned.
- Placement: Python validated worker contract and TS client checked against its OpenAPI schema; exchange artifact IDs, not payload tables. Explicit options: supported versions, credential audience, timeouts, retryable statuses and caps. Dropped data: bounded redacted reason codes. Formal check: reuse 008a model for covered protocol changes; independent adversarial contract tests. Passing locally is not authorization to deploy.

### 008b

**Resume one candidate job on the server.** Requires 008a, 008s and 007d.

Move the candidate stage into the chosen durable workflow. Persist job identity, status, retries and artifact checks separately from scientific review.

**Review and test.** Start the recorded run, close the browser, restart the process during polling and reopen it. Check that the same job produces the same saved candidate.

- Lane: science/security
- Limits and budgets: one recorded case through bounded submit/poll, no LLM/GPU; pass artifact references. Explicit options: source versions, deadlines, result caps and retry limits.
- Invariants: compare stored source-specific ranks/coverage to worker output, including treatment overlap; separate execution success, artifact validation and scientific acceptance. Failure cases: interrupted poll, missing source and corrupt artifact; no implicit negative or invented rank.
- Placement: TS durable stage consumes versioned Python job. Dropped data: persist absent sources and partial artifacts with reasons. Formal check: rerun 008a model on covered changes; independent restart/readback gate.

### 008c

**Stop a run within its budget.** Requires 008b.

Apply bounded retries, cancellation and spend limits at the server boundary. Record the estimate before paid work and retain completed artifacts.

**Review and test.** Simulate a cancelled run and an exhausted budget. Inspect the partial run and verify that no additional paid stage starts. Extend 008a's model with cancellation and parallel LLM calls: no paid step starts after cancel, and the budget's worst-case overshoot is stated as a number (the `shortcut:` in `lib/runs.ts`).

- Lane: science/security
- Limits and budgets: Fast ≤10 min; Deep ≤60 min, ≤100 eligible candidates and ≤10 full dossiers; proposed ceilings, not latency claims. Pin spend, concurrency and token ceilings; no automatic GPU escalation.
- Invariants: check reservations before dispatch and reconcile charges at commit. Failure cases: cancellation during retry and parallel calls approaching ceiling; show recorded partial result, retained artifacts and actual vs estimated spend.
- Placement: TS server/workflow, not browser. Explicit options: mode, deadline, retry/charge caps and approval before paid dispatch. Dropped data: list unstarted/failed stages and reasons. Formal check: extend TLC as above; remove cancellation guard to demonstrate counterexample.

## Design reference

[Canonical v3 §7](../../../house-md-v3-plan.md#7-execution-and-data-contracts).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
