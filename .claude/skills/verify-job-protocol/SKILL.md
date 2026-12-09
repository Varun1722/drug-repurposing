---
name: verify-job-protocol
description: Check the 008a durable job protocol (submit by idempotency key, save the job id, poll, commit and charge) with its TLA+ model after any change to the code it covers. Use when editing heisenberg/lib/stage-jobs.ts, heisenberg/lib/stage1-job-workflow.ts, heisenberg/tests/_stage1-double.ts, the stage_jobs table, the stage 1 submit/status contract (services/stage1/src/stage1/serve.py, 008s), or formal/job-protocol/, and when the user asks whether a job can run twice, be charged twice or never end.
---

# Verify the job protocol

## What it proves

- **P1 `OneJob`:** each idempotency key has at most one remote job, at most one committed result and at most one charge, and a committed result is the row's own job's, made for the row's own request (008s). Harm: paid work done twice, a result charged twice, or a result saved under a request nobody made.
- **P2 `Ends` (with `FailedHasReason`, `TerminalIsFinal`, `RecIsFinal`):** every key's row ends `done`, or `failed` with a reason word; every `done` row ends with a stage result (a saved record, or `not_saved` with a reason; 008b); and every workflow run ends, even when a run vanishes without `onFailure` (the sweeper closes it). Harm: a job stuck forever with no reason a researcher can read, or paid work with nothing to show and no reason.
- **P3 `OneRecord` (008b):** at most one record set is ever written for a key, and a saved record is made from the row's committed artifact. Harm: a candidate saved from bytes nobody paid for, or saved twice.

Scope: one key, two workflow runs that may interleave, at most 3 step interruptions, 1 service restart, 1 key-table rotation, 1 vanished run, 3 polls (`MaxPolls` stands for `POLLS_MAX` and `POLL_DEADLINE`). A pass covers these bounds only. About 2.5 minutes.

## Assumptions

- Inngest runs a step at least once and re-runs it from its start, with the same saved inputs, until its result is recorded; a recorded result is never re-run. Confirmed on the local Dev Server by `heisenberg/scripts/recover-008a.ts` (008a).
- Every write and read is one SQL statement, so each is atomic on neon-http and PGlite.
- The service may restart (forgets jobs and keys, new epoch), rotate its key table at `KEYS_MAX` (new epoch, keeps jobs), evict a finished job (`MAX_KEPT`), or hang a job forever.
- A step may run out of retries, or be rejected for good (008s: credential, version, byte or job caps); `onFailure` then fails the row in one statement (`GiveUp`). `SUBMIT_ATTEMPTS_MAX` is not modelled: at the cap `recordSubmitted` fails a `reserved` row `limit_exceeded` inside the submit step itself, which is `GiveUp`'s effect on the row without `onFailure`.
- 008s: each run carries one request digest; two runs of one key may carry different ones. One caller and one contract version: authentication, versions, byte limits and the key table's caller and version bindings are checked by contract tests, not by the model.
- 008b: a run may vanish without `onFailure` (cancelled, or both of `onFailure`'s attempts failed): `Lose`. The sweeper (`Sweep`, weakly fair, enabled at any time, which is stronger than the code's 30-minute wait) fails a stale non-terminal row `abandoned` and gives a stale `done` row without a result `not_saved`. A `done` row's artifact may be read again as its own, another content, or gone (`SaveRead`); the record and the stage result are one statement and the first writer wins (`SaveWrite`).
- 008b, not modelled, each tested instead: `failStep`'s write of a `stage_results` row when no job row exists (reserve never reached the service; the route then answers `stage_closed` and never re-runs the stage, because a second run would commit a job whose save the first writer already refused), a read-back `AssertionError` after a `saved` commit (the row stays `saved`; the step fails and Inngest retries it, a replay returns the same row), the in-flight cap (a reserve refused by it ends the run with no row, which is `GiveUp` before the insert), the per-run candidate cap (the trigger), the rank and coverage comparison (a pure function), authentication and sizes (008s). `GiveUp` on a `done` row without a result writes `not_saved` from any step; a duplicate run for one key can therefore write `not_saved` before another run saves (the first writer wins; a caller bug).

## Coverage

| Model action | Code |
|---|---|
| `ReserveEpoch`, `ReserveInsert`, `ReserveMemo` | step `reserve`: `GET /v1/epoch`, `reserveStageJob` (stores the digest), the digest compare (`key_conflict`) |
| `SubmitPost`, `SubmitWrite`, `SubmitMemo` | step `submit`: keyed `POST /v1/jobs` with the saved epoch (the service's key table binds the digest), the view's digest check, `recordSubmitted` |
| `PollStatus`, `PollWrite`, `PollMemo` | step `poll-<i>`: `GET /v1/jobs/{id}`, on `done` `GET /v1/artifacts/{id}` and its hash, bytes and version check (`artifact_mismatch`), the view's digest check, `recordPoll` |
| `GiveUp` | `onFailure` → `failStageJob` |
| `Crash` | Inngest re-running an interrupted step |
| `Finish`, `Evict`, `Restart`, `Rotate` | `services/stage1/src/stage1/serve.py` and the TypeScript double |
| `SaveRead`, `SaveWrite`, `SaveMemo` | step `save`: job view and artifact read again, canonical hash and bytes against the row, then `saveStageOutput` (`lib/stage-results.ts`, one statement: records and `stage_results` together, first writer wins) |
| `Lose` | a cancelled run, or `onFailure` failing twice: no code runs |
| `Sweep` | `stage1-sweep` cron → `sweepStageJobs` (two statements: rows → `abandoned`, `done` rows without a result → `not_saved: abandoned`) |

Broken variants (each must fail): **A** `IgnoreKey`, the service does not reconcile by key (crash after accept, replay, second job); **B** `SendCurrentEpoch`, submit sends the service's epoch instead of the saved one (crash, restart, replay, second job); **C** `UnguardedCommit`, the commit does not check the row is still `submitted` (replayed export charges twice); **D** `NoPollDeadline` with `NoSweep` and no lost runs, so the deadline is the only thing that ends a hung job (polled forever); **E** `IgnoreDigest`, no request digest anywhere (008a's protocol): one run reserves for request b, another submits request a, and a's result is committed under b's row; **F** `UncheckedSave` (008b), the save stores whatever artifact it read, so a record is made from bytes that are not the committed ones (`OneRecord`); **G** `NoSweep` (008b), a vanished run leaves a non-terminal row forever (`Ends`); **H** `AppendSave` (008b), the record insert has no conflict key, so a second run writes a second record set (`OneRecord`; its config leaves out `RecIsFinal`, which the overwrite also breaks, so `OneRecord` is what shows).

**Last checked against:** commit `8abfb08` (008b: `lib/stage-results.ts`, `lib/stage1-routes.ts`, `lib/stage-jobs.ts` sweeper and reserve cap, `lib/stage1-job-workflow.ts` save, `onFailure` and sweep function; the model and variants A to H pass as expected). Earlier, commit `06aa3b4` (008s: `lib/stage-jobs.ts`, `lib/stage1-job-workflow.ts`, `lib/candidate-service.ts`, `services/stage1/src/stage1/serve.py`, `tests/_stage1-double.ts`). Each action maps to the code (008s implementer and correctness reviewer): `ReserveMemo`'s conflict is `reserveStep`'s `key_conflict` throw, failed by `onFailure`; `SubmitPost` is the worker's epoch check, then its key binding (`created`, `replayed` or `key_conflict`); `SubmitWrite`'s view check is `checkIdentity` before `recordSubmitted`; `PollStatus`'s corrupt branch is the artifact's byte count, sha256 or result version failing (`artifact_mismatch`); an artifact gone at read is `unknown` (`job_forgotten`). `GiveUp` before `reserve` leaves no row, as `failStageJob` (an UPDATE only) does. Not modelled: cancelled runs, `submit_attempts` and `SUBMIT_ATTEMPTS_MAX`. Move this line to the commit you check next.

## Run

```sh
formal/job-protocol/check.sh
```

Java 21; downloads TLC 1.8.0 once into `formal/.tools/` and checks its sha256. About 50 s. Every line must say `ok`; it exits non-zero otherwise. Output, including counterexamples, is in `formal/job-protocol/out/<config>.out`.

## When it fails

- Read the counterexample in `out/<config>.out` as steps (`State n: <Action(run)>`), and replay each step against the real code.
- A step the code cannot take: the model is wrong; fix the model, never the property.
- Every step possible: a bug in the code. Report it as steps in the code's words and the harm in one sentence. Never weaken the property or the bounds to make it pass.
- A broken variant that passes: the model lost the ability to catch that break; fix the model.

## When the code changes

A change to a covered file reruns the check. An intended change to the protocol updates `JobProtocol.tla`, this skill's coverage table and the last-checked line in the same PR. For drift that skipped this skill, use `/maintain-formal-verification-skill`.
