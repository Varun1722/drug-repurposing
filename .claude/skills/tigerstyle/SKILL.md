---
name: tigerstyle
description: Heisenberg's engineering style, adapted from TigerBeetle's TigerStyle for TypeScript (Next.js) and Python (Stage 1, model services). Use when designing, writing or reviewing any Heisenberg code, route, service, pipeline stage or benchmark, and when the user says "tigerstyle", "is this safe", "put a limit on it", "assert or catch", or asks about limits, assertions, error handling, explicit options, function size, lint rules, build-versus-buy, property tests, model checking or formal verification.
---

# TigerStyle for Heisenberg

Source: TigerBeetle, [`docs/TIGER_STYLE.md`](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md). TigerStyle was written for Zig and for a database. This skill keeps its goals and translates its mechanisms to a garbage-collected TypeScript web app plus Python data and model services. Where a rule is kept as-is, it is not repeated here: read the original.

**Goals, in this order: safety, performance, developer experience.** In Heisenberg, safety means **no silently wrong result**: a drug quietly dropped, a leaked benchmark pair, a score from the wrong disease ID. A failed run that says why is always better than a finished run that is wrong.

**Design before code.** Simplicity is the hardest revision, not the first draft. An hour of design is worth weeks in production. A problem found in design is cheap; in production it is expensive.

**Zero unknown debt.** Research spikes and shortcuts are fine when they are visible: mark each one `// shortcut: <the limit>, <when to upgrade>`. Never leave a limit nobody knows about.

---

## 1. What we kept, translated or dropped

| TigerStyle rule | Here |
|---|---|
| Limits on every loop and queue | **Kept, strict.** §3 |
| Assertions, pair assertions, crash on corruption | **Kept**, with a narrower crash: the unit of work fails, not the server. §4 |
| Handle every error | **Kept, strict.** §4 |
| Back-of-the-envelope estimates; batching; own pace; control plane and data plane | **Kept.** §2 |
| Explicit options at the call site | **Kept**, for options that matter. §7 |
| Units in names; index, count and size as distinct types | **Kept.** §8 |
| Say why | **Kept.** |
| No recursion | **Narrowed:** no recursion whose depth comes from input. §5 |
| Static allocation at startup | **Translated** into a memory budget. §6 |
| 70 lines per function | **Kept for TypeScript, statements for Python, off for React components.** §5 |
| Explicitly sized integers (`u32`) | **Translated** into distinct ID types. §8 |
| Zero dependencies; Zig for all tooling | **Translated** into a dependency budget and one language per layer. §10 |
| Test exhaustively; deterministic simulation (TigerBeetle's VOPR) | **Translated** into property tests and model checking, where example tests can't reach the breaking case. §14 |
| Out pointers, `*const` over 16 bytes, hot loops without `self`, `@divExact`, `zig fmt`, 4-space indent | **Dropped:** Zig-specific or cosmetic. Use each language's own formatter. |

---

## 2. Design: estimate, batch, run at your own pace

- **Sketch before you build a stage.** For network, disk, memory and CPU, estimate bandwidth and latency, then optimise the slowest resource first. Example: PubChem allows 5 requests/s for the whole server, so 150 drug lookups use 30 s of everyone's budget. [`docs/upstream-rate-limits.md`](../../../docs/upstream-rate-limits.md) is the model to copy.
- **Batch.** ChEMBL takes 50 compounds per call. TxGNN scores 19 diseases in 64 s against 46 s for one, so always score in batches.
- **Don't do work directly in reaction to a request.** A request creates a run. Workers take the run's steps at a fixed pace per upstream service. Planned engine: Inngest (roadmap §2). Use `concurrency` and `throttle`, which queue; **never `rateLimit` or `debounce` for work that must happen, because they drop it.**
- **Control plane versus data plane.** Auth, run records and status are the control plane. Lookups, scoring, docking and LLM calls are the data plane, done in batches.
- **Pass IDs between steps, not data.** Keep reviews, PDB files and tables in Postgres or blob storage. Step payloads have hard size limits.

## 3. Put a limit on everything

Every limit is a named constant with a unit in its name, and its reason in a comment.

| Kind | Rule | Repo example |
|---|---|---|
| Loop over a collection | Cap the collection where it enters, and refuse (400) above the cap | `MAX_PAIRS = 1_000` in the structures route |
| Retry or poll | Maximum attempts **and** maximum total time | `retry.ts` policies |
| Pagination | Maximum pages, derived from the reported total plus slack; raise when exceeded | `trials_fetch.fetch_trials` still needs this |
| LLM or agent rounds | Maximum rounds and a per-run token budget | `MAX_EXPANSION_ROUNDS = 2`; `MAX_TOKENS_PER_RUN` (default 1,000,000, `lib/runs.ts`) |
| Fan-out (`Promise.all`, thread pools) | Fixed concurrency; never one task per input item without a cap | |
| In-memory caches | Maximum size, or a finite key set stated in a comment | `prompts.ts` cache: one entry per prompt file |
| Loops that end on an outside signal | A comment saying why they end | `sse.ts` read loop: stream end, or the route's `maxDuration` |
| Queues and runs | Maximum depth and a deadline that fits the platform limit | |
| A stored record built from source content | Cap every kept field and count where it enters; lay the record out against its byte budget and record what does not fit as a state, never a throw | 010b's `trace_cap`: per-field caps alone left a 1.6 MB worst case against a 432 KiB trace |

**Check that the constants agree with each other.** Limits that depend on each other get a test, for example `drugs_max <= lookups_per_s * route_s`. The structures route once allowed 500 drugs in a 120 s route that can resolve about 450.

## 4. Errors and assertions: use both

They handle different failures.

| | Operating error (expected) | Programmer error (a bug) |
|---|---|---|
| Examples | Upstream 429 or 503, bad user input, an LLM reply that fails the schema, database down | A known pair in the evaluation set; more pairs than `MAX_PAIRS` after the cap; a run going from `done` back to `running` |
| Tool | Validation (zod, pydantic) at the boundary, and try/catch | `assert` |
| Outcome | Handled: retry, degrade with a recorded reason, 400, or run marked failed | The unit of work stops loudly and Sentry gets the error |

1. **Assert only on data your own code produced.** Data from outside (request bodies, LLM output, upstream APIs, files) is validated and handled. An assert on `req.json()` turns a user's typo into a 500. Outside data never carries authority or reaches storage raw: who acts comes from the session or the environment, never from a data file (010c3: an owner id in a human file), and a provider's error text keeps only its status and kind (010c1: Exa's error body bound for immutable rows; 010b: XML 1.1 input).
2. **Catch narrowly.** Catch the class you can act on (`error instanceof ExternalCallError`) and rethrow the rest. Never `catch { return [] }`: it swallows outages and bugs alike.
3. **Catch everything in exactly one place**, the top of the unit of work (route handler or workflow step). That place only reports (`reportError`) and marks the run failed. It never continues. In Inngest, rethrow an assertion failure as `NonRetriableError`: retrying a bug wastes executions. An error that crosses a serializer (Inngest's `onFailure`, a queue, HTTP) keeps only what the serializer keeps: Inngest keeps `name`, `message`, `stack`, `code` and `cause`, so 008a's own fields were lost and every reason became `internal_error`. Carry the meaning in what survives, and test it through the real serializer.
4. **Assert where a broken rule gives a silently wrong answer:** ID mapping, cohort and benchmark sets, run state transitions, budgets and caps, data written then read back. Don't count assertions per function. UI code needs none.
5. **Pair assertions.** Check a property twice, by two code paths: before writing and after reading, or on both sides of the TypeScript to Python boundary. Each read-side half gets a test that breaks only the stored side (edit the row, recompute every other hash) and expects the assert; a pair check no test trips can be deleted unnoticed. The test must trip only the check it names: assert its message, or make a break no earlier check can see (007d found three tests tripping a different check). The reviewer proves it: delete each read-side rule alone and rerun the tests; a rule whose removal leaves them green has no test (013p: the answer-key rules and eleven more, and a cap test that passed through another rule).
6. **Never drop data silently.** An item left out (a drug with no SMILES, a disease with no mapping) is recorded in the run with its reason, next to `warnings`. A new view of existing data keeps every status its source already distinguishes: 007d's first ranking hid MATRIX trained negatives and which merged-node member a control belongs to.
7. **A reason, or a state made of several parts, comes from one statement or a fresh read.** A statement's own snapshot cannot see the writer it waited for (008c: a cancel reported as a deadline), and two reads can straddle a settle (008c: a live run answering 503; 008a's fallback `SELECT`). Read the refusal's reason after the refusal, and read a run and its ledger together.

TypeScript: `assert` from `lib/assert.ts`. The `asserts` signature also narrows types, so it replaces `!` non-null assertions.

```ts
// lib/assert.ts
export class AssertionError extends Error { name = "AssertionError" }
export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AssertionError(message)
}
```

Python: `python -O` strips `assert`. Code that may run with `-O` (services) raises explicitly: `if not ok: raise InvariantError(...)`. Stage 1 command-line runs may use plain `assert`. `except Exception:` also catches `AssertionError`, so rule 2 applies.

**Stage 1 benchmark.** Filters decide what is eligible. Hashes prove a rebuild is **the same**, not that it is **correct**: a filter bug reproduces itself and still matches. So `uv run python -m stage1.benchmark_audit` re-checks the recorded output against the raw sources, with its own copy of the rules:
- every trial date ≥ cutoff;
- no pair in MATRIX `labels` or with a known-pair flag;
- no pair that is a PrimeKG indication, off-label or contraindication edge;
- development and evaluation diseases don't overlap;
- merged-node flags agree with the crosswalk;
- baselines use only knowledge from a snapshot at or before the cutoff, and their stored scores recompute from it.

Run it after every locked pass. It exits non-zero on any violation, and a violation voids the result. The current runner is frozen, so it does not call the audit itself; a future runner calls it before `write_result`.

**A check that cannot match anything passes silently.** MATRIX `labels.source_ec_id` is empty in this snapshot, so a join on it finds nothing and "0 violations" means nothing. Every check reports how many rows it could have matched (positive space), not only its violations. The same holds in tests: a sweep over records, rows or files asserts it saw at least one, and is shown failing once with a planted violation (013p's Gate A rules passed over an emptied id list; 008s's log-redaction sweep read pytest's teardown records, which are empty).

**Frozen code.** Files whose hashes a recorded result depends on (`CODE_FILES` in `benchmark_run.py`, plus `cohort.py` through the cohort hash) are not refactored, reformatted or "cleaned up". New checks go in new files.

## 5. Control flow and function shape

- **Simple, explicit control flow.** TypeScript: `async`/`await` only, no mixed `.then`, no exceptions as control flow. Python: no metaclass or decorator tricks that hide control flow.
- **No recursion whose depth comes from input** (LLM JSON, ontology or PrimeKG graphs, user data). Neither language optimises tail calls; Python stops at 1,000 frames. Walk graphs with an explicit stack and a depth or node cap. Retries and polling are loops, never self-calls.
- **Guard clauses at the top** for rejecting bad input: `if (proteins.length === 0) return badRequest(...)`.
- **Nested `if/else` for domain decisions** where every combination is a real case. Put the positive condition first (`if (index < count)`). Split compound conditions (`a and (b or c)` hides four cases). For each lone `if`, ask what the `else` should handle or assert. Chained conditional expressions are banned for decisions:

  ```python
  # Not: status = "before_cutoff" if not in_window else "excluded" if reasons else "eligible"
  if in_window:
      if reasons:
          status = "excluded"
      else:
          status = "eligible"
  else:
      status = "before_cutoff"
  ```

- **Exhaustive `switch`** over TypeScript union types, with a `never` default, so the compiler enforces "all cases handled".
- **Push `if`s up and `for`s down.** The parent function holds the control flow and the state. Helpers are pure and compute what should change.
- **Smallest scope.** TypeScript: `const`, block scope. Python has no block scope (loop variables outlive the loop), so small functions are its only scoping tool.
- **Function size.** The reason is physical: one screen.
  - TypeScript `.ts`: 70 lines, not counting blank and comment lines.
  - `.tsx` React components: no limit.
  - Python: no line count; Ruff `PLR0915` (50 statements) and `C901` (complexity 10).

  The number is a prompt to look, not a goal. Split by job, never into helpers that exist only to get under the number.

## 6. Memory budget (static allocation, translated)

- Load models, DuckDB connections and lookup tables once at startup, never per request.
- Stream or limit: no `.df()` or `fetchall()` on a query without a bound.
- Cap every cache and buffer (§3).
- Put the hard limit where the runtime enforces it: Modal `memory=`, Docker `--memory`/`--cpus`, DuckDB `memory_limit`, Node `--max-old-space-size`.
- Write the sketch down. TxGNN peaks at 7.9 GB, so its container gets 10 GB and a fixed batch size.
- No object pools or preallocated buffers in business code; the garbage collector handles it. Preallocated numpy arrays in hot loops are fine.

## 7. Explicit options

Pass an option at the call site when its default **depends on the machine, can change on upgrade, changes results, or limits a resource**. Record the value actually used with the run. Leave every other default alone. Deliberately omitting an option counts as explicit when a comment says why (see `temperature` and `max_completion_tokens` in `llm.ts`).

| Setting | Rule |
|---|---|
| DuckDB | `duckdb.connect(path, read_only=..., config={"memory_limit": ..., "threads": ..., "temp_directory": ...})` at every connect. The default is 80% of RAM and all cores. No default parameter values for these. |
| `ORDER BY` feeding a rank or top-N | Always add a tie-breaker column; tied rows can come back in a different order and change a hash |
| LLM | The model id is pinned to a dated snapshot where the provider offers one. Reasoning effort is set. A per-run token budget limits cost. All are recorded on the trace. |
| HTTP | Every call has a timeout and a retry policy (`retry.ts`; `timeout=` in Python `requests`) |
| Files | `open(..., encoding="utf-8")` (Ruff `PLW1514`) |
| Containers | Modal `cpu`, `memory`, `timeout`, `max_containers`; Docker `--memory`, `--cpus` |
| Routes | `maxDuration` is set, and every call inside gets a smaller `maxTotalMs` |

## 8. Names and types

- **Units and qualifiers last**, most significant word first: `latency_ms_max`, `affinity_kcal_mol`, `drug_pairs_max`.
- **IDs are distinct types**, our version of TigerStyle's sized integers. A MONDO id, a PrimeKG `node_id` (possibly merged, like `5180_…`), a DrugBank id, a CURIE and an Every Cure id are never interchangeable. TypeScript: branded types. Python: `NewType`. Convert only in named mapping functions. When a record carries an id and an id derived from it (a disease and its PrimeKG group, a run and its owner), the reader re-derives and compares; a check on the writing side alone is half a pair. An id turned into text for a key, a hash or a string comparison takes one form, made in one named function: Postgres compares uuids without regard to case, strings do not (007a's upper-case run id; 008a's idempotency key gave two jobs for one row).
- **A brand comes only from a function that checks the value** (`parseMondoId(raw): MondoId`), never from `as`.
- **Schemas before hand-written checks.** External data is `unknown` until a zod schema parses it. Derive the type with `z.infer` instead of keeping an interface and a type guard that can drift apart. Use the zod already installed; no second schema library.
- **A date is checked as a date.** A calendar date or datetime is parsed as a real value (`z.iso.date()`, `z.iso.datetime()`, or a check of the day, hour and minute ranges), never matched by a shape regex alone, and both sides of a date comparison are checked so. 009's outcome rule compared a free-text evidence date; 010a's first `dataTimestamp` regex accepted `2026-02-30T25:61:61`.
- **`satisfies` over `as`.** `as` tells the compiler to stop checking; `satisfies` checks without widening. Cast only after validation. When an empty array is impossible, say so in the type (`[T, ...T[]]`) instead of writing `!` at the use site.
- **Index, count and size are different things.** Index to count: add one. Count to size: multiply by the unit. Say how you round when you divide.
- Nouns over participles (`pipeline`, not `preparing`). Don't give one word two meanings.
- **A missing value keeps its producer's reason.** A score that does not exist (`trained_label`, `not_eligible`, `no_score`) and one that exists but is held back (`txgnn_withheld`) are different facts. Code, tests and docs use the status the data carries, never a paraphrase such as "withheld" or "no score exists".
- **Frozen text says what was counted.** Before a name or a sentence is hashed into a file later slices inherit (a reason code, a scope sentence, a fixture claim), recount it from the data and read it as a stranger would. 007b's fixture said "the active metabolite" where the label says "an". 013p froze `related_to_selected: 95` where 56 were related only to a disease that was never drawn, and "at least one known drug" where 2 of 30 diseases had none of their own.
- **Comments say why.** Code shows what.

## 9. Logs: what goes where

Vercel keeps runtime logs for **1 hour (Hobby) or 1 day (Pro)**. Anything needed later goes to a durable place:

| Information | Where |
|---|---|
| Something a user should know (a skipped drug, a degraded step) | The run record (`warnings`, or the step output) |
| Errors and recovered degradations | `reportError` (Sentry, plus `console.error` or `console.warn`) |
| LLM calls, tokens, prompts | Langfuse traces |
| Debug prints | Nowhere: delete them before committing |

Lint: `no-console` allows `warn` and `error`, and bans `log` and `info`. Keep an audit line only with a disable comment that says why.

## 10. Dependencies and tools

Buy when the hard part is correctness you would otherwise test forever: durability, crash recovery, distributed rate limits. Build when it is under about 100 lines of domain logic on infrastructure we already run. Justify, pin and licence-check every dependency.

| Need | Decision |
|---|---|
| Durable runs, background jobs, shared rate limits | Inngest (the free tier queues above 5 running steps). DBOS if run state must stay in Neon. Temporal or Restate only with long-running workers. |
| Lookup cache | Keep ours (Postgres) |
| TypeScript to Python contract | Generate TypeScript types from FastAPI's OpenAPI (`openapi-typescript`); zod on one side, pydantic on the other |
| Property tests and model checking | fast-check (TypeScript), Hypothesis (Python); TLA+ with TLC for ordering and crash properties (§14) |
| Upstream fault injection | msw, plus seeded faults in `retry.ts` |
| DataFrame checks | Plain checks, or Pandera; not Great Expectations |
| Stage 1 orchestration | None: CLI steps, manifests and hashes |
| Per-run LLM budget | Built: `runs.tokens`, checked before and charged after every call in `lib/llm.ts` |

One language per layer, scripts included: TypeScript in `heisenberg/`, Python in `services/`. No shell beyond a few lines.

## 11. Enforcement

**Status (2026-12-07):**
- **CI** runs `pnpm lint` (oxlint), `pnpm test` and `tsc --noEmit`.
- **Stage 1** runs Ruff with the list below.
- **Rules off for rollout** are listed in `heisenberg/oxlint.config.ts` with their finding counts. Until each one is enabled, the review checks it by hand.

**TypeScript:** `@cloudflare/oxlint-config` (errors only, type-aware), in `heisenberg/oxlint.config.ts`. Failing rules started off; enable one rule per commit, with its fixes. The biggest is `no-floating-promises`: an unawaited promise is an unhandled error (§4).
- `@nkzw/no-instanceof`: **off**. It already exempts error classes. The 24 remaining uses are `instanceof Response` and `Node`, platform globals with one copy per process.
- `no-console`: `["error", { allow: ["warn", "error"] }]`. Off in `tests/**` and `scripts/**`.
- `max-lines-per-function`: 70, ignoring blank and comment lines. Off for `**/*.tsx` and `tests/**`. Existing offenders are listed in an override that only shrinks.
- Keep `tsc --noEmit` in CI.
- `tsconfig`: `strict` and `noUnusedLocals` are on. `noUncheckedIndexedAccess` is not yet on: it raises 423 errors, so it needs its own migration.

**Python (Ruff `select`, in `services/stage1/pyproject.toml`):** the defaults (`E4`, `E7`, `E9`, `F`) plus `B`, `BLE001`, `C901`, `PLR0912`, `PLR0915`, `PLW1514`, `RUF`. `PLW1514` is a preview rule, so `preview = true` and `explicit-preview-rules = true` are set. Never `S101`, which flags every `assert`. Frozen benchmark files, and existing functions over the size limits, get per-file ignores with a comment naming them.

## 12. Review

**Default: `ponytail-review` on the diff, before every commit or pull request.** Its order (correct, safe, holds under load, tested, fast, lean) matches ours. Fix *Must fix* items or say why not. Add these checks it does not make:

1. A loop, queue, page fetch or fan-out without a stated limit (§3).
2. A catch that returns a default instead of handling or rethrowing (§4).
3. An internal invariant that only a bug can break, not asserted (§4).
4. An option that limits a resource or changes results, left to its default (§7).
5. Data dropped without a recorded reason (§4.6).
6. Any edit to frozen benchmark code (§4).

**Optional, for large features or refactors:** `thermo-nuclear-code-quality-review` (cursor/plugins), adding the file-size and structure lens. Our rules win over it: parallelism must be bounded, assertions are not clutter, safety findings rank above structure, frozen code is exempt.

**Not used:** `deslop`. Its useful part is covered here. Its rule against "defensive checks" would delete assertions. Cleanup keeps assertions and removes catch-and-default.

## 13. Where to be strict, where to relax

| Strict | Relaxed |
|---|---|
| Limits, budgets and deadlines on all external work | Function length in React components |
| Error handling; nothing swallowed or dropped | Assertion density in UI and glue code |
| Distinct ID types and mapping checks | Formatting, beyond each language's formatter |
| Benchmark eligibility rules and frozen code | "Zero dependencies" becomes a dependency budget |
| Explicit options that change results or limit resources | Defaults that do neither |
| Estimates before building a stage | Prototypes and spikes, when marked as `shortcut:` and kept out of runs users see |

## 14. Formal checks: when example tests are not enough

Example tests check the cases someone thought of. Two tools check more:

| Question | Tool | Runs on |
|---|---|---|
| Can steps happen in a bad order? A crash between two steps, a retry, two requests at once, a service restart that forgets its jobs | **Model checker:** TLA+ with TLC (needs Java; 21 is installed locally) | A small model of the design, written before the code |
| Does a function hold for every input? Metrics, merges, ID mappings, parsers, readers of saved data | **Property tests:** Hypothesis (Python), fast-check (TypeScript) | The real code, with generated inputs |

- **When:** the contract names a property whose break costs paid work, loses or leaks data, or gives a wrong science result, and example tests can't reach the breaking case. Otherwise example tests are enough.
- **Say it plainly:** one sentence for the property, one for the harm.
- **Show it failing.** Break the guarded code on purpose (remove the check, reorder two steps) and see the check catch it. A check never seen failing proves nothing.
- **A counterexample is a finding.** Never weaken the property or the model until it passes.
- **A model lists its assumptions** ("Inngest runs a step at least once") and the files and functions it covers, with the commit it was last checked against. A change to a covered file reruns it. An assumption about a third party is confirmed by a real test (008a's recovery test).
- **Every code path that ends a row names its model action**, or the coverage table lists it as not modelled; the reviewer rereads the table at each covered change (008a's `GiveUp` failed a row the code never creates; 008s's skill sent the attempt cap through `onFailure`, which the code does not); 008c's model refused a dispatch on a budget stop, which the code's guard does not read). A model's refusal guard reads exactly the conditions the code's guard reads.
- **Cheap to rerun:** one command, seconds, a pinned tool version.
- **Tooling, added with its first use:** pstack's `create-formal-verification-skill`, `maintain-formal-verification-skill` and `statechart` (cursor/plugins, MIT), copied into `.claude/skills/` at a pinned commit; Hypothesis or fast-check as a dev dependency with its first test.
