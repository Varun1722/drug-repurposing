---------------------------- MODULE JobProtocol ----------------------------
(***************************************************************************)
(* The 008a job protocol: an Inngest workflow submits one stage 1 job by   *)
(* idempotency key, saves its id, polls it, and commits its result and     *)
(* charge in Postgres. Contract: docs/rolling-wave/heisenberg/slices/      *)
(* 008-durable-workflow.md, sections 008a, 008s and 008b.                  *)
(*                                                                         *)
(* P1 OneJob: each key has at most one remote job, at most one committed   *)
(*    result and at most one charge, and a committed result is the row's  *)
(*    own job's, made for the row's own request (008s). Harm: paid work    *)
(*    done twice, a result charged twice, or a result saved under a       *)
(*    request nobody made.                                                 *)
(* P2 Ends: every key's row ends done, or failed with a reason, every      *)
(*    done row ends with a saved record or a not_saved reason (008b), and  *)
(*    every workflow run ends. Harm: a job stuck forever with no reason,   *)
(*    or paid work with nothing to show and no reason.                     *)
(* P3 OneRecord (008b): at most one record set is ever written for the     *)
(*    key, and a saved record is made from the row's committed artifact.   *)
(*    Harm: a candidate saved from bytes nobody paid for, or saved twice.  *)
(*                                                                         *)
(* One key (keys share nothing: the service's key table and the row's      *)
(* unique constraint are per key) and two workflow runs for it, which may  *)
(* interleave (safety does not rely on Inngest's per-key concurrency).     *)
(* 008s: each run carries a request (its digest), and two runs of one key *)
(* may carry different ones (two events for one key: a caller bug). The  *)
(* row keeps the first reserve's digest; three checks use it: the reserve *)
(* compares it, the service binds its key table to it (key_conflict), and *)
(* every job view's digest is compared with the row's (bad_response).     *)
(* One caller and one contract version: the key table's other bindings   *)
(* and authentication, versions and byte limits are checked by contract  *)
(* tests, not here; a step they reject ends in GiveUp.                    *)
(* 008b: after a done commit the run's save step reads the artifact again  *)
(* (it may be the job's own, another content, or gone), then ONE statement *)
(* writes the records and the stage_results row together (rec): the first *)
(* writer wins (the unique key), so a result written as not_saved leaves   *)
(* no record. A sweeper fails a stale non-terminal row `abandoned` and     *)
(* gives a stale done row without a result `not_saved`.                    *)
(*                                                                         *)
(* Assumptions:                                                            *)
(*  - Inngest runs a step at least once and re-runs it from its start,     *)
(*    with the same saved inputs, until its result is recorded; a recorded *)
(*    result is never re-run (Crash). 008a's Dev Server run confirms this. *)
(*  - Each SQL statement is atomic (one statement per write and read).     *)
(*  - The service may restart (forgets jobs, keys, draws a new epoch),     *)
(*    rotate its key table at KEYS_MAX (new epoch, keeps jobs), evict a    *)
(*    finished job (MAX_KEPT), or never finish a job (a hang).             *)
(*  - A step may exhaust its retries; onFailure then fails the row (or, on *)
(*    a done row without a result, writes not_saved), and that write       *)
(*    succeeds (GiveUp is atomic).                                         *)
(*  - 008b: a run may vanish without onFailure (cancelled, or both of      *)
(*    onFailure's attempts failed): Lose leaves every row as it is. The    *)
(*    sweeper (Sweep, weakly fair: the cron keeps firing) closes it. It is *)
(*    enabled at any time here, which is stronger than the code's 30-minute*)
(*    wait: safety does not depend on its timing.                          *)
(*  - Each statement returns the row as it is after the statement; the    *)
(*    code uses one UPDATE ... RETURNING that locks the row (READ          *)
(*    COMMITTED would otherwise return a stale row from a fallback SELECT).*)
(*                                                                         *)
(* Covers (heisenberg/): lib/stage-jobs.ts (every function),               *)
(* lib/stage-results.ts, lib/stage1-job-workflow.ts (the functions and its *)
(* keyed HTTP calls), tests/_stage1-double.ts (submit, epoch, status,      *)
(* restart, rotate, evict). Last checked against commit: see               *)
(* .claude/skills/verify-job-protocol/SKILL.md.                            *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Runs,               \* workflow runs for the one key
    MaxCrashes,         \* step interruptions, all runs together
    MaxRestarts,        \* service restarts
    MaxRotations,       \* key-table rotations at KEYS_MAX
    MaxPolls,           \* POLLS_MAX; stands for POLL_DEADLINE too
    MaxLost,            \* runs that vanish without onFailure (008b)
    \* Broken variants; each is FALSE in the real protocol.
    IgnoreKey,          \* A: the service does not reconcile by key
    SendCurrentEpoch,   \* B: submit sends the service's epoch, not the saved one
    UnguardedCommit,    \* C: the commit does not check the row is still submitted
    NoPollDeadline,     \* D: a job that stays queued is polled forever
    IgnoreDigest,       \* E: no digest anywhere (008a's protocol): no reserve compare,
                        \*    no key-table binding, no view check
    UncheckedSave,      \* F: the save stores whatever artifact it read (008b)
    NoSweep,            \* G: no sweeper (008b); D also sets it, to isolate the deadline
    AppendSave,         \* H: the record insert has no conflict key (008b)
    Reqs,               \* request digests a run may carry
    Nil                 \* a model value: a run with nothing in flight

NONE == "none"
NoJob == 0   \* job ids are 1, 2, ...
Terminal == {"done", "failed"}
StepStart == [r_epoch |-> "r_epoch", r_insert |-> "r_epoch", r_memo |-> "r_epoch",
              s_post |-> "s_post", s_write |-> "s_post", s_memo |-> "s_post",
              p_status |-> "p_status", p_write |-> "p_status", p_memo |-> "p_status",
              v_read |-> "v_read", v_write |-> "v_read", v_memo |-> "v_read"]

VARIABLES
    epoch,      \* service: its current epoch
    keyTable,   \* service: the job id held for the key, or NoJob
    jobState,   \* service ledger: every job ever accepted (1..n) -> queued|done|failed|forgotten
    jobReq,     \* service ledger: the request digest each job was accepted for
    restarts, rotations,
    row,        \* Postgres: the stage_jobs row for the key
    rec,        \* Postgres: the stage_results row (and its records) for the key (008b)
    commits,    \* ghost: commit statements that took effect
    saves,      \* ghost: record sets written (008b)
    asserted,   \* ghost: an AssertionError fired (a different job id on the row)
    pc,         \* each run's position: a step's micro-steps, or "end"
    memo,       \* each run's saved step outputs (Inngest memoization)
    local,      \* each run's in-flight value inside a step (lost on a crash)
    crashes,
    lost,       \* runs that vanished without onFailure
    runReq      \* each run's request digest (its event data); never changes

vars == <<epoch, keyTable, jobState, jobReq, restarts, rotations, row, rec, commits, saves,
          asserted, pc, memo, local, crashes, lost, runReq>>

Jobs == DOMAIN jobState
NoRow == [state |-> NONE, epoch |-> 0, job |-> NoJob, reason |-> NONE,
          charge |-> 0, committed |-> NoJob, polls |-> 0, req |-> NONE]
NoRec == [state |-> NONE, src |-> NoJob]   \* src: the job whose artifact was saved (0 = other content)

Init ==
    /\ epoch = 1 /\ keyTable = NoJob /\ jobState = [j \in {} |-> NONE] /\ jobReq = [j \in {} |-> NONE]
    /\ restarts = 0 /\ rotations = 0
    /\ row = NoRow /\ rec = NoRec /\ commits = 0 /\ saves = 0 /\ asserted = FALSE
    /\ pc = [r \in Runs |-> "r_epoch"]
    /\ memo = [r \in Runs |-> [epoch |-> 0, job |-> NoJob]]
    /\ local = [r \in Runs |-> Nil]
    /\ crashes = 0 /\ lost = 0
    /\ runReq \in [Runs -> Reqs]

Service == <<epoch, keyTable, jobState, jobReq, restarts, rotations>>
Ghosts == <<commits, asserted>>
Extra == <<rec, saves, lost>>   \* 008b state that the 008a steps never touch

\* Fail the row with a reason, only if it is not terminal yet.
FailRow(reason) ==
    IF row.state \in Terminal THEN row
    ELSE [row EXCEPT !.state = "failed", !.reason = reason]

\* Where a run goes once a step has returned the row: a done row is saved, a failed row ends.
After(state, next) ==
    IF state = "done" THEN "v_read" ELSE IF state = "failed" THEN "end" ELSE next

----------------------------------------------------------------------------
(* Step "reserve": GET /epoch, then INSERT ... ON CONFLICT DO UPDATE (a    *)
(* no-op) RETURNING the row (the first epoch wins). 008b: the insert also  *)
(* has the in-flight cap as a precondition; a refusal ends the run with no *)
(* row, which is GiveUp before the insert (the cap relates keys: not here).*)

ReserveEpoch(r) ==
    /\ pc[r] = "r_epoch"
    /\ local' = [local EXCEPT ![r] = [epoch |-> epoch]]
    /\ pc' = [pc EXCEPT ![r] = "r_insert"]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, crashes, Extra>>

ReserveInsert(r) ==
    /\ pc[r] = "r_insert"
    /\ LET new == IF row.state = NONE
                  THEN [NoRow EXCEPT !.state = "reserved", !.epoch = local[r].epoch,
                                     !.req = runReq[r]]
                  ELSE row
       IN /\ row' = new
          /\ local' = [local EXCEPT ![r] = new]
    /\ pc' = [pc EXCEPT ![r] = "r_memo"]
    /\ UNCHANGED <<runReq, Service, Ghosts, memo, crashes, Extra>>

\* Inngest records the step's result; the run branches on it. 008s: a row reserved for
\* another request ends the run key_conflict (the step throws; onFailure fails a
\* non-terminal row in one statement, taken here as one atomic move, as GiveUp).
\* 008b: a done row goes to the save step.
ReserveMemo(r) ==
    /\ pc[r] = "r_memo"
    /\ LET conflict == ~IgnoreDigest /\ local[r].req # runReq[r]
       IN /\ memo' = [memo EXCEPT ![r] = [epoch |-> local[r].epoch, job |-> local[r].job]]
          /\ pc' = [pc EXCEPT ![r] =
                      IF conflict THEN "end"
                      ELSE After(local[r].state, IF local[r].job # NoJob THEN "p_status" ELSE "s_post")]
          /\ row' = IF conflict THEN FailRow("key_conflict") ELSE row
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ UNCHANGED <<runReq, Service, Ghosts, crashes, Extra>>

----------------------------------------------------------------------------
(* Step "submit": POST /submit {key, epoch}, then one UPDATE that records   *)
(* the job id on a reserved row (or fails it on epoch_changed) and         *)
(* RETURNS the row.                                                        *)

SubmitPost(r) ==
    /\ pc[r] = "s_post"
    /\ LET sent == IF SendCurrentEpoch THEN epoch ELSE memo[r].epoch
           n == Cardinality(Jobs) + 1
       IN IF sent # epoch
          THEN /\ local' = [local EXCEPT ![r] = [kind |-> "epoch_changed", job |-> NoJob]]
               /\ UNCHANGED <<keyTable, jobState, jobReq>>
          ELSE IF ~IgnoreKey /\ keyTable # NoJob
          THEN /\ local' = [local EXCEPT ![r] =
                     IF IgnoreDigest \/ jobReq[keyTable] = runReq[r]
                     THEN [kind |-> "job", job |-> keyTable]
                     ELSE [kind |-> "key_conflict", job |-> NoJob]]
               /\ UNCHANGED <<keyTable, jobState, jobReq>>
          ELSE /\ jobState' = [j \in Jobs \cup {n} |->
                                 IF j = n THEN "queued" ELSE jobState[j]]
               /\ jobReq' = [j \in Jobs \cup {n} |->
                                 IF j = n THEN runReq[r] ELSE jobReq[j]]
               /\ keyTable' = n
               /\ local' = [local EXCEPT ![r] = [kind |-> "job", job |-> n]]
    /\ pc' = [pc EXCEPT ![r] = "s_write"]
    /\ UNCHANGED <<runReq, epoch, restarts, rotations, row, Ghosts, memo, crashes, Extra>>

\* 008s: key_conflict, and a job view whose digest is not the row's (bad_response), throw;
\* onFailure fails a non-terminal row (one atomic move, as GiveUp).
SubmitWrite(r) ==
    /\ pc[r] = "s_write"
    /\ LET reply == local[r]
           foreign == ~IgnoreDigest /\ reply.kind = "job" /\ jobReq[reply.job] # row.req
           new == IF reply.kind = "key_conflict" THEN FailRow("key_conflict")
                  ELSE IF foreign THEN FailRow("bad_response")
                  ELSE IF row.state # "reserved" THEN row
                  ELSE IF reply.kind = "epoch_changed" THEN FailRow("epoch_changed")
                  ELSE [row EXCEPT !.state = "submitted", !.job = reply.job]
       IN /\ row' = new
          /\ local' = [local EXCEPT ![r] = new]
          \* lib/stage-jobs.ts asserts the row holds the job the service returned.
          /\ asserted' = (asserted \/ (reply.kind = "job" /\ ~foreign /\ new.job # NoJob
                                          /\ new.job # reply.job))
    /\ pc' = [pc EXCEPT ![r] = "s_memo"]
    /\ UNCHANGED <<runReq, Service, commits, memo, crashes, Extra>>

SubmitMemo(r) ==
    /\ pc[r] = "s_memo"
    /\ memo' = [memo EXCEPT ![r].job = local[r].job]
    /\ pc' = [pc EXCEPT ![r] = After(local[r].state, "p_status")]
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, crashes, Extra>>

----------------------------------------------------------------------------
(* Step "poll-<i>": GET /status/{job}, then one UPDATE guarded by the row's *)
(* state and job id that RETURNS the row; "done" commits and charges.      *)

\* 008s: a done job's artifact is read in the same step; its bytes may not match the
\* view's hash, byte count or result version ("corrupt"). The view carries the job's digest.
PollStatus(r) ==
    /\ pc[r] = "p_status"
    /\ LET j == memo[r].job
           seen == IF jobState[j] = "forgotten" THEN "unknown" ELSE jobState[j]
       IN \E s \in (IF seen = "done" THEN {"done", "corrupt"} ELSE {seen}) :
            local' = [local EXCEPT ![r] = [status |-> s, req |-> jobReq[j]]]
    /\ pc' = [pc EXCEPT ![r] = "p_write"]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, crashes, Extra>>

PollWrite(r) ==
    /\ pc[r] = "p_write"
    /\ LET status == local[r].status
           j == memo[r].job
           guard == row.state = "submitted" /\ row.job = j
           foreign == ~IgnoreDigest /\ local[r].req # row.req
           commit == status = "done" /\ ~foreign
                     /\ (guard \/ (UnguardedCommit /\ row.job = j /\ row.state = "done"))
           new ==
             IF commit THEN [row EXCEPT !.state = "done", !.committed = j,
                                        !.charge = row.charge + 1]
             ELSE IF foreign THEN FailRow("bad_response")
             ELSE IF ~guard THEN row
             ELSE IF status = "corrupt" THEN FailRow("artifact_mismatch")
             ELSE IF status = "failed" THEN FailRow("job_failed")
             ELSE IF status = "unknown" THEN FailRow("job_forgotten")
             ELSE IF NoPollDeadline THEN row
             ELSE IF row.polls + 1 >= MaxPolls
                  THEN [FailRow("poll_deadline") EXCEPT !.polls = row.polls + 1]
             ELSE [row EXCEPT !.polls = row.polls + 1]
       IN /\ row' = new
          /\ local' = [local EXCEPT ![r] = new]
          /\ commits' = commits + (IF commit THEN 1 ELSE 0)
    /\ pc' = [pc EXCEPT ![r] = "p_memo"]
    /\ UNCHANGED <<runReq, Service, asserted, memo, crashes, Extra>>

\* The poll's result is recorded; the run saves, ends, or sleeps and polls again.
PollMemo(r) ==
    /\ pc[r] = "p_memo"
    /\ pc' = [pc EXCEPT ![r] = After(local[r].state, "p_status")]
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, crashes, Extra>>

----------------------------------------------------------------------------
(* Step "save" (008b): read the job's artifact again (GET job view and      *)
(* artifact), then ONE statement writes the records and the stage_results  *)
(* row together. The artifact is the job's own, another content (its hash  *)
(* or byte count differs from the committed row's), or gone (evicted).     *)

SaveRead(r) ==
    /\ pc[r] = "v_read"
    /\ LET j == row.committed
       IN \E a \in (IF jobState[j] = "forgotten" THEN {"gone"} ELSE {"own", "other"}) :
            local' = [local EXCEPT ![r] = [art |-> a]]
    /\ pc' = [pc EXCEPT ![r] = "v_write"]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, crashes, Extra>>

\* The first writer wins (the stage result's unique key). A record needs the artifact to be the
\* committed one (F skips that check); H has no conflict key, so a second writer inserts again.
SaveWrite(r) ==
    /\ pc[r] = "v_write"
    /\ LET art == local[r].art
           storable == art = "own" \/ (UncheckedSave /\ art = "other")
           record == [state |-> "saved", src |-> IF art = "own" THEN row.committed ELSE NoJob]
           wins == rec.state = NONE \/ AppendSave
           new == IF ~wins THEN rec
                  ELSE IF storable THEN record
                  ELSE IF rec.state = NONE THEN [state |-> "not_saved", src |-> NoJob]
                  ELSE rec
       IN /\ rec' = new
          /\ saves' = saves + (IF wins /\ storable THEN 1 ELSE 0)
    /\ pc' = [pc EXCEPT ![r] = "v_memo"]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, local, crashes, lost>>

SaveMemo(r) ==
    /\ pc[r] = "v_memo"
    /\ pc' = [pc EXCEPT ![r] = "end"]
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, crashes, Extra>>

RunStep(r) ==
    \/ ReserveEpoch(r) \/ ReserveInsert(r) \/ ReserveMemo(r)
    \/ SubmitPost(r) \/ SubmitWrite(r) \/ SubmitMemo(r)
    \/ PollStatus(r) \/ PollWrite(r) \/ PollMemo(r)
    \/ SaveRead(r) \/ SaveWrite(r) \/ SaveMemo(r)

----------------------------------------------------------------------------
(* Interruptions and the service's own moves.                              *)

\* The worker dies inside a step: what the step did outside stays done, its
\* in-flight value is lost, and Inngest runs the step again from its start.
Crash(r) ==
    /\ pc[r] # "end"
    /\ crashes < MaxCrashes
    /\ pc' = [pc EXCEPT ![r] = StepStart[pc[r]]]
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ crashes' = crashes + 1
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, Extra>>

\* A step runs out of retries, or is rejected for good (008s: a credential, a version, a
\* byte or job cap, SUBMIT_ATTEMPTS_MAX); onFailure fails the row (one UPDATE). Before reserve
\* has inserted the row there is nothing to fail: the reason stays only in the Inngest run.
\* 008b: a done row without a result gets not_saved (first writer wins), and a refused reserve
\* (the in-flight cap) is this action before the insert.
GiveUp(r) ==
    /\ pc[r] # "end"
    /\ row' = IF row.state = NONE THEN row ELSE FailRow("step_failed")
    /\ rec' = IF row.state = "done" /\ rec.state = NONE
              THEN [state |-> "not_saved", src |-> NoJob] ELSE rec
    /\ pc' = [pc EXCEPT ![r] = "end"]
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ UNCHANGED <<runReq, Service, Ghosts, memo, crashes, saves, lost>>

\* 008b: the run vanishes and onFailure never writes (a cancelled run; both onFailure attempts
\* failed). Every row stays as it is.
Lose(r) ==
    /\ pc[r] # "end"
    /\ lost < MaxLost
    /\ lost' = lost + 1
    /\ pc' = [pc EXCEPT ![r] = "end"]
    /\ local' = [local EXCEPT ![r] = Nil]
    /\ UNCHANGED <<runReq, Service, row, Ghosts, memo, crashes, rec, saves>>

\* 008b: the cron sweeper. A stale non-terminal row fails abandoned; a stale done row without a
\* result gets not_saved. Enabled at any time: safety must not rely on the 30-minute wait.
Sweep ==
    /\ ~NoSweep
    /\ \/ /\ row.state \in {"reserved", "submitted"}
          /\ row' = FailRow("abandoned")
          /\ rec' = rec
       \/ /\ row.state = "done" /\ rec.state = NONE
          /\ rec' = [state |-> "not_saved", src |-> NoJob]
          /\ row' = row
    /\ UNCHANGED <<runReq, Service, Ghosts, pc, memo, local, crashes, saves, lost>>

\* Not fair: a job may hang forever.
Finish(j) ==
    /\ jobState[j] = "queued"
    /\ \E s \in {"done", "failed"} : jobState' = [jobState EXCEPT ![j] = s]
    /\ UNCHANGED <<runReq, jobReq, epoch, keyTable, restarts, rotations, row, Ghosts, pc, memo, local, crashes, Extra>>

\* MAX_KEPT: a finished job falls out of memory.
Evict(j) ==
    /\ jobState[j] \in Terminal
    /\ jobState' = [jobState EXCEPT ![j] = "forgotten"]
    /\ UNCHANGED <<runReq, jobReq, epoch, keyTable, restarts, rotations, row, Ghosts, pc, memo, local, crashes, Extra>>

Restart ==
    /\ restarts < MaxRestarts
    /\ restarts' = restarts + 1
    /\ epoch' = epoch + 1
    /\ keyTable' = NoJob
    /\ jobState' = [j \in Jobs |-> "forgotten"]
    /\ jobReq' = jobReq
    /\ UNCHANGED <<runReq, rotations, row, Ghosts, pc, memo, local, crashes, Extra>>

\* KEYS_MAX reached: the key table starts over under a new epoch; jobs stay.
Rotate ==
    /\ rotations < MaxRotations
    /\ rotations' = rotations + 1
    /\ epoch' = epoch + 1
    /\ keyTable' = NoJob
    /\ UNCHANGED <<runReq, jobReq, jobState, restarts, row, Ghosts, pc, memo, local, crashes, Extra>>

Next ==
    \/ \E r \in Runs : RunStep(r) \/ Crash(r) \/ GiveUp(r) \/ Lose(r)
    \/ \E j \in Jobs : Finish(j) \/ Evict(j)
    \/ Restart \/ Rotate \/ Sweep

Spec == Init /\ [][Next]_vars /\ \A r \in Runs : WF_vars(RunStep(r))
             /\ (NoSweep \/ WF_vars(Sweep))

----------------------------------------------------------------------------
(* Properties.                                                             *)

TypeOK ==
    /\ row.state \in {NONE, "reserved", "submitted", "done", "failed"}
    /\ row.charge \in Nat /\ commits \in Nat /\ saves \in Nat
    /\ row.req \in Reqs \cup {NONE}
    /\ rec.state \in {NONE, "saved", "not_saved"}
    /\ \A j \in Jobs : jobState[j] \in {"queued", "done", "failed", "forgotten"}

\* P1: at most one remote job, one committed result and one charge per key;
\* the committed result is the row's own job's, made for the row's own request (008s);
\* no assertion fired.
OneJob ==
    /\ Cardinality(Jobs) <= 1
    /\ commits <= 1
    /\ row.charge <= 1
    /\ row.state = "done" => row.committed = row.job
    /\ row.state = "done" => jobReq[row.committed] = row.req
    /\ ~asserted

\* P3 (008b): at most one record set is written, and a saved record is made from the row's
\* committed artifact, of a done row.
OneRecord ==
    /\ saves <= 1
    /\ rec.state = "saved" => (row.state = "done" /\ rec.src = row.committed)

\* P2, the part that holds in every state: failed iff a reason is recorded.
FailedHasReason == (row.state = "failed") <=> (row.reason # NONE)

\* A terminal row never changes again, nor does a written result.
TerminalIsFinal == [][row.state \in Terminal => row' = row]_row
RecIsFinal == [][rec.state # NONE => rec' = rec]_rec

\* P2: a row that exists ends done or failed, a done row ends with a result (a record or a
\* not_saved reason), and every run ends.
Ends ==
    /\ (row.state # NONE) ~> (row.state \in Terminal)
    /\ (row.state = "done") ~> (rec.state # NONE)
    /\ \A r \in Runs : <>(pc[r] = "end")
=============================================================================
