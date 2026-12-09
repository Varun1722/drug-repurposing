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

**Contract (approved 2026-12-09).** Run one recorded stage 1 candidate job through an Inngest function against a recorded service double, interrupt it at every step boundary, and show that each idempotency key gets at most one remote job, at most one committed result and one charge, and that every job ends `done`, or `failed` with a reason. A TLA+ model checks this before any workflow code; the local Dev Server then confirms the one assumption the model makes about Inngest. No route, UI, Python, frozen-file or deployment change; no Inngest Cloud, Neon or paid call. `serve.py`, `lib/candidate-service.ts` and `lib/candidate-types.ts` are not edited (007d owns them).

Words used below: **retrieval** is the remote candidate job while it runs; **submit** is its acceptance; **poll** reads its state; **export** commits its result and charge to Postgres.

**Job protocol** (a draft of roadmap §9.2's keyed contract, spoken by the double; 008s implements it in Python):
- Idempotency key = `(run_id, step, round)`; wire form `<run_id>:<step>:<round>` with the run id in lower case (Postgres compares uuids without case; the service compares keys as strings), e.g. `<run>:stage1_candidates:1`.
- `GET /epoch` → `{ epoch }`: a random id the service draws at start, and again when its key table reaches `KEYS_MAX`.
- `POST /submit { idempotency_key, epoch, request }` → `202 { job_id, state, created }`. The same key in the same epoch returns the existing job with `created: false` and starts nothing. An epoch other than the service's: `409 { error: "epoch_changed" }`, no job. Full queue: `503`. Invalid request: `422`.
- `GET /status/{job_id}`: as `serve.py` after 007d (`{ job_id, kind: "candidates", state, …, result | error }`), including `404 { job_id, state: "unknown" }`.
- Why an epoch: a restart forgets the key table, so a replayed submit cannot tell "never accepted" from "accepted, then forgotten". Binding the submit to an epoch saved before it turns that case into `epoch_changed` (fail with a reason) instead of a second job. The model checks this (variant B below).

**Workflow** (Inngest function `stage1-candidate-job`, one run per key; each step makes at most one HTTP call and one SQL statement, and returns ids and states only, never the result):
1. `reserve`: `GET /epoch`, then insert the job row with that epoch; on conflict a no-op `DO UPDATE … RETURNING` returns the existing row unchanged (the first epoch wins, so a second run for the same key reuses it; `DO NOTHING` plus a `SELECT` can miss a row a concurrent reserve committed). A terminal row ends the run with its stored outcome; a row with a job id goes straight to polling.
2. `submit`: `POST /submit` with the saved epoch, then one `UPDATE … RETURNING` the row: from `reserved`, a job id makes it `submitted` and `epoch_changed` makes it `failed`; `submit_attempts` counts each submit on a non-terminal row. A row that already has a job id (another run saved it) is left alone and that job is polled; a different job id from the one the service returned is an `AssertionError`.
3. `poll-<i>` for `i < POLLS_MAX`, with `step.sleep` of `POLL_INTERVAL` between: `queued` or `running` counts a poll; `done` hashes the result (`sha256` of 007a's canonical JSON of `result`, the same hash as a manifest's `result_sha256`; `result_bytes` is that JSON's UTF-8 length) and, in one statement, commits the hash and byte count and charges one unit; a later `done` reply for the committed job with another hash or size is an `AssertionError` and never overwrites; `failed` → `failed` (`job_failed`, the service's `error` stored verbatim); `unknown` → `failed` (`job_forgotten`), never a resubmit; older than `POLL_DEADLINE` since `submitted_at` by the database clock → `failed` (`poll_deadline`).
4. A step that runs out of retries: `onFailure` marks the row `failed` with the error's reason word: `service_unavailable` (timeout, connection, 5xx including a full queue, 429), `bad_response` (a reply that breaks the protocol, or a permanent 4xx; not retried), `invalid_request` (422, not retried) or `internal_error` (an `AssertionError`, rethrown as `NonRetriableError`).
- Every write is conditional on a non-terminal row and the row's job id, so a replayed write changes nothing, and a terminal row never changes again.

**Storage** (`lib/db-schema.ts` and migration `0009_stage_jobs`; 007d added none): `stage_jobs`: `id uuid pk` · `run_id → runs.id on delete cascade` · `step text` · `round int` · `unique (run_id, step, round)` · `service_epoch text not null` · `remote_job_id text` · `state text` (`reserved | submitted | done | failed`) · `reason text` · `remote_error jsonb` · `result_sha256 text` · `result_bytes int` · `charge_units int not null default 0` · `submit_attempts int not null default 0` · `polls int not null default 0` · `created_at`, `submitted_at`, `finished_at`. Checks (each a named CHECK, each re-asserted on read): `failed` iff `reason` is set, and `reason` is one of the eight words; `done` iff result hash and bytes are set; `charge_units = 1` iff `done`, else 0; `remote_job_id` set from `submitted` on, and `submitted_at` iff `remote_job_id`; `remote_error` only with `job_failed`; `finished_at` iff terminal; `result_sha256` is 64 lowercase hex; bytes and counters non-negative; `round > 0`.

**Files.** `lib/stage-jobs.ts`: plain functions the steps call (`reserveStageJob`, `recordSubmitted`, `recordPoll`, `failStageJob`, `getStageJob`), one SQL statement each; `getStageJob` re-checks every storage rule as an assert. `lib/stage1-job-workflow.ts`: the Inngest client and function, and the keyed HTTP calls (`shortcut:` a second stage 1 client beside `candidate-service.ts` until 008s merges the contracts). `tests/_stage1-double.ts`: the double, an HTTP server on 127.0.0.1 that returns the recorded result from `tests/fixtures/candidate-ra.recorded.json` (16.7 KB), with `serve.py`'s `MAX_QUEUED` 50 and `MAX_KEPT` 50 and `KEYS_MAX` 1,000. Test controls: finish or fail a job, evict a result, restart (new epoch, forgets jobs and keys), rotate keys (new epoch, keeps jobs), a hook on accept, and a switch that ignores the key. Its ledger lists every job it ever accepted, with key and epoch. `scripts/recover-008a.ts`: the Dev Server exercise.

- Lane: science/security (a duplicate remote job is duplicate paid work once docking uses this protocol). Models: Opus 5.5 for the implementer and the independent test author (user override of the Fable row). Review: a first pass ran on Sonnet 5.5 (the reviewer agent's default, not the requested Opus); the user asked for it again on Fable 5.2, which the harness could not route a subagent to, and chose Opus 5.5 for the second pass. Haiku for mechanical chores only.
- Limits and budgets: `POLL_INTERVAL` 2 s, `POLLS_MAX` 60, `POLL_DEADLINE` 120 s (the adapter's wait today); HTTP timeouts 5 s (epoch), 15 s (submit), 20 s (poll); `retries: 3` per step. A run is at most 2 + 60 steps and 59 sleeps (about 121 Inngest executions without retries, about 6 for a 2 s job; each retry adds one, so a run whose every step retries 3 times is at most about 307); the Free plan's 50,000 a month is at least 162 such runs. Step outputs under 1 KB against Inngest's 4 MiB; the result (16.7 KB here, about 160 KB at `top_k` 100) is hashed inside the poll step. Concurrency: one executing step per key and one overall (within the Free plan's 5). Inngest counts executing steps, not runs in flight: a run sleeping between polls frees its slot, so several stage 1 jobs can be queued on the service at once (it refuses past 50 with 503). No throttle (one local service); never `rateLimit` or `debounce`. Queue depth: in 008a only the tests send events; 008b admits runs and states the depth and any cap on jobs in flight. The double holds at most 50 queued, 50 finished and 1,000 keys (about 100 KB).
- Invariants: at most one remote job per key (the double's ledger); at most one committed result and one charge per key (row, unique key and checks); a committed result is the row's own job's, with the hash and byte count of the bytes the service returned; every row ends `done`, or `failed` with a reason. Pair checks: database checks on write, asserts on read (`getStageJob`), and the demo compares the double's ledger with the row. Each read-side assert gets a test that breaks only the stored row (007's rule).
- Failure cases (each a test, through PGlite, the neon-http stand-in and the double; an interruption is simulated by re-running a step from its start): (1) submit interrupted after the double accepted and before the id was saved: one job, one commit, one charge; (2) submit interrupted before the request arrived: one job; (3) unknown acceptance: the service restarted between accept and the replay: `epoch_changed`, the ledger shows only the lost job, nothing committed; (4) restart between reserve and submit: `epoch_changed`, no job; (5) keys rotated between accept and replay: `epoch_changed`, no second job; (6) poll interrupted between the status read and its write: same outcome, one commit; (7) export interrupted after the commit statement: the replay commits and charges nothing more; (8) retrieval interrupted, the service restarted while the job ran: `job_forgotten`, no resubmit; (9) a finished result evicted (`MAX_KEPT`) before the poll: `job_forgotten`; (10) the job failed: `job_failed` with the service's error as sent; (11) still running at 120 s or 60 polls: `poll_deadline`; (12) queue full: retried, then `service_unavailable` with no job; (13) two runs of the same key at once: one job, one commit; (14) a replayed commit with a different hash: assert, no overwrite; (15) a malformed reply (no `job_id`, unknown state): `bad_response`; (16) each write and read is one statement (one neon-http call). Invalid data: (15), and rows edited by hand (charge 2, `done` without a hash, `failed` without a reason) trip the read asserts.
- Placement: TypeScript only: `lib/stage-jobs.ts`, `lib/stage1-job-workflow.ts`, `lib/db-schema.ts` and one migration (after 007d), the double, the script, `inngest` in `package.json`. No Next route: the exercise serves the function with `inngest/node`; 008b adds `app/api/inngest/route.ts`.
- Explicit options: Inngest `retries`, both `concurrency` limits and `checkpointing: false` (v4 turns it on by default; standard orchestration saves each step's result before the next starts); poll interval, count and deadline; HTTP timeouts; the key format; the double's three caps. Dev mode only through `INNGEST_DEV=1` in the exercise (no `isDev` option, so the SDK reads its own environment). No `idempotency` option: safety must not depend on Inngest dropping a duplicate event (case 13).
- Dropped data: an unfinished job keeps its row (`reserved` or `submitted`), its submit and poll counts and its job id; a failed job keeps its reason word and the service's error verbatim. Remote work that ends without a commit is never charged or cancelled: a job lost to a restart, a job accepted but never recorded (submit retries exhausted, another run's `epoch_changed`, or a second run's submit after another run failed the row), a job past `poll_deadline`, a `job_failed` job, and a job that finished and was then forgotten (`job_forgotten` after eviction at `MAX_KEPT` or a restart) (`shortcut:` in `lib/stage-jobs.ts`; 008c reconciles charges with spend). The double's ledger keeps every such job. A run that gives up before `reserve` inserted the row (the service unreachable for `GET /epoch`) leaves no row: its reason stays only in the Inngest run, and 008b records stage failures on the run. `onFailure` has two attempts (Inngest's fixed policy), and Inngest runs no `onFailure` for a cancelled run; either way the row stays non-terminal until the same event is sent again (a sweeper is roadmap §9.6, with 008b). `polls` counts replies from every run and replay of the key, so duplicate runs reach `POLLS_MAX` sooner; the database-clock deadline is unaffected.
- Formal check: TLA+ with TLC 1.8.0 (MIT, jar pinned by sha256), `formal/job-protocol/JobProtocol.tla`. **P1 `OneJob`:** each key has at most one remote job, at most one committed result and at most one charge, and a committed result is the row's own job's. Harm: paid work done twice, or a result charged twice. **P2 `Ends`:** a key's row, once it exists, ends `done`, or `failed` with a reason (`FailedHasReason`), never changes after that (`TerminalIsFinal`), and every workflow run ends; weak fairness on the workflow only, so the service may hang a job forever. Harm: a job stuck forever, holding budget, with no reason a researcher can read. Bounds: one key, two interleaving workflow runs, 3 step interruptions (each re-runs the step from its start; side effects stay), 1 service restart (forgets jobs and keys), 1 key rotation, `MAX_KEPT` eviction, 3 polls, and any step may exhaust its retries (before `reserve` inserted the row, that leaves no row). Broken variants, each a config that must fail: **A** the service ignores the key (accept, crash before the id is saved, replay: a second job); **B** the submit sends the service's current epoch instead of the saved one (accept, crash, restart, replay: a second job); **C** the commit does not check the row is still `submitted` (commit, crash, replay: a second charge); **D** no poll deadline (a hung job is polled forever). Assumptions: Inngest runs a step at least once and re-runs it, with the same saved inputs, until its result is recorded; a recorded result is never re-run; each SQL statement is atomic and returns the row as it is after the statement; `onFailure`'s write succeeds; runs are not cancelled. Coverage and last-checked commit: `.claude/skills/verify-job-protocol/SKILL.md`. One command: `formal/job-protocol/check.sh` (about 15 s; the model passes, each variant fails on its property).

**Decisions (user, 2026-12-09).** Unknown acceptance after a restart is fenced by a service epoch, not by keys kept on disk. The commit stores the result's sha256 and byte count, not the result; 008b saves candidates. The charge is one unit on the job row; the run budget waits for 008c. Code starts after 007d merges and this branch is rebased (the migration takes the next number); the contract and the model are committed first. `inngest` 4.27.0 (Apache-2.0, exact pin): in this pnpm tree it adds 179 packages and about 100 MB. TypeScript stays 5.7.3: `tsc` passes on a function that uses `createFunction`, `step.run`, `step.sleep`, both `concurrency` limits, `onFailure` and `inngest/node`'s `serve` (`skipLibCheck` is on), so its peer range (≥ 5.8) is a warning only. `@opentelemetry/api` stays 1.9.1: the 72 OpenTelemetry peer warnings come from instrumentations that `inngest` loads only through its opt-in `extendedTracesMiddleware`, which 008a does not use. The Dev Server (`inngest-cli` 1.53.0, SSPL) is a local tool run by `npx`, never a dependency. `checkpointing: false`. Tooling: pstack's `create-formal-verification-skill` and `maintain-formal-verification-skill` copied at `cursor/plugins@848dd7c` (MIT), plus a project-local `verify-job-protocol` skill that holds the coverage record and the last-checked commit; `statechart` deferred. Retrieval is the remote job while it runs and export is the commit; no Next route in 008a; the model lives in `formal/job-protocol/`.

**Gate and demo.** Independent tests from this contract; the `heisenberg/` gates; `formal/job-protocol/check.sh`. The Dev Server exercise (`npx inngest-cli@1.53.0 dev`, local, no account): the double kills the worker process the moment it accepts the job, before it replies; the harness starts a new worker; Inngest replays `submit`; the double returns the same job; the run commits. It prints the double's ledger next to the row: one job, one result, one charge. Then the same run against variant A shows two jobs, which proves the replay happened. If Inngest does not replay the step with the same inputs, stop and reopen the engine choice with the user (DBOS, Vercel Workflow). Two reviewers: correctness; concurrency, spend and security. The user signs off on the demo.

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
