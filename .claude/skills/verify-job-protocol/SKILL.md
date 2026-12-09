---
name: verify-job-protocol
description: Check the 008a durable job protocol (submit by idempotency key, save the job id, poll, commit and charge) with its TLA+ model after any change to the code it covers. Use when editing heisenberg/lib/stage-jobs.ts, heisenberg/lib/stage1-job-workflow.ts, heisenberg/tests/_stage1-double.ts, the stage_jobs table, the stage 1 submit/status contract (services/stage1/src/stage1/serve.py, 008s), or formal/job-protocol/, and when the user asks whether a job can run twice, be charged twice or never end.
---

# Verify the job protocol

## What it proves

- **P1 `OneJob`:** each idempotency key has at most one remote job, at most one committed result and at most one charge, and a committed result is the row's own job's. Harm: paid work done twice, or a result charged twice.
- **P2 `Ends` (with `FailedHasReason`, `TerminalIsFinal`):** every key's row ends `done`, or `failed` with a reason word, and every workflow run ends. Harm: a job stuck forever with no reason a researcher can read.

Scope: one key, two workflow runs that may interleave, at most 3 step interruptions, 1 service restart, 1 key-table rotation, 3 polls (`MaxPolls` stands for `POLLS_MAX` and `POLL_DEADLINE`). A pass covers these bounds only.

## Assumptions

- Inngest runs a step at least once and re-runs it from its start, with the same saved inputs, until its result is recorded; a recorded result is never re-run. Confirmed on the local Dev Server by `heisenberg/scripts/recover-008a.ts` (008a).
- Every write and read is one SQL statement, so each is atomic on neon-http and PGlite.
- The service may restart (forgets jobs and keys, new epoch), rotate its key table at `KEYS_MAX` (new epoch, keeps jobs), evict a finished job (`MAX_KEPT`), or hang a job forever.
- A step may run out of retries; `onFailure` then fails the row in one statement.

## Coverage

| Model action | Code |
|---|---|
| `ReserveEpoch`, `ReserveInsert`, `ReserveMemo` | step `reserve`: `GET /epoch`, `reserveStageJob` |
| `SubmitPost`, `SubmitWrite`, `SubmitMemo` | step `submit`: keyed `POST /submit` with the saved epoch, `recordSubmitted` |
| `PollStatus`, `PollWrite`, `PollMemo` | step `poll-<i>`: `GET /status/{id}`, `recordPoll` |
| `GiveUp` | `onFailure` → `failStageJob` |
| `Crash` | Inngest re-running an interrupted step |
| `Finish`, `Evict`, `Restart`, `Rotate` | the service double (and 008s's Python service) |

Broken variants (each must fail): **A** `IgnoreKey`, the service does not reconcile by key (crash after accept, replay, second job); **B** `SendCurrentEpoch`, submit sends the service's epoch instead of the saved one (crash, restart, replay, second job); **C** `UnguardedCommit`, the commit does not check the row is still `submitted` (replayed export charges twice); **D** `NoPollDeadline`, a hung job is polled forever.

**Last checked against:** commit `35a8fee` (`lib/stage-jobs.ts`, `lib/stage1-job-workflow.ts`, `tests/_stage1-double.ts`). Each action maps to the code (second review, 008a): `GiveUp` before `reserve` leaves no row, as `failStageJob` (an UPDATE only) does. Not modelled: cancelled runs and `submit_attempts`. Move this line to the commit you check next.

## Run

```sh
formal/job-protocol/check.sh
```

Java 21; downloads TLC 1.8.0 once into `formal/.tools/` and checks its sha256. About 15 s. Every line must say `ok`; it exits non-zero otherwise. Output, including counterexamples, is in `formal/job-protocol/out/<config>.out`.

## When it fails

- Read the counterexample in `out/<config>.out` as steps (`State n: <Action(run)>`), and replay each step against the real code.
- A step the code cannot take: the model is wrong; fix the model, never the property.
- Every step possible: a bug in the code. Report it as steps in the code's words and the harm in one sentence. Never weaken the property or the bounds to make it pass.
- A broken variant that passes: the model lost the ability to catch that break; fix the model.

## When the code changes

A change to a covered file reruns the check. An intended change to the protocol updates `JobProtocol.tla`, this skill's coverage table and the last-checked line in the same PR. For drift that skipped this skill, use `/maintain-formal-verification-skill`.
