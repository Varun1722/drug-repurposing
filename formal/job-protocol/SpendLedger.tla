---------------------------- MODULE SpendLedger ----------------------------
(***************************************************************************)
(* The 008c spend gate: parallel paid attempts (LLM requests, Exa          *)
(* searches, Modal submits) against ONE run's approved ceiling, with a     *)
(* cancel, an expiry (deadline), lost replies and a sweeper. Contract:     *)
(* docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, "008c".    *)
(* A separate module from JobProtocol.tla: the two share only the run row  *)
(* guard (cancelled, expired), which both model; composing them would      *)
(* multiply states with no new interaction.                                *)
(*                                                                         *)
(* P4 WithinBudget: spent + reserved never exceeds the ceiling, except by  *)
(*    an overrun the provider caused by ignoring its output cap, which is  *)
(*    recorded (overrunTotal) and stops the run. Harm: a run charged past  *)
(*    the ceiling its owner approved.                                      *)
(* P5 NoPaidAfterCancel: no attempt is dispatched after the cancel or the  *)
(*    expiry committed. Harm: money spent after the researcher stopped.    *)
(* P6 Reconciled: every reservation ends settled or released; a settled    *)
(*    charge is at least what the provider billed (an attempt whose reply  *)
(*    was lost is charged at its estimate, the upper bound) and at most    *)
(*    its estimate. Harm: spend that never reaches the ledger, or a charge *)
(*    above the reserved bound.                                            *)
(*                                                                         *)
(* One run, a few attempts (units stand for micro-USD or tokens: the two   *)
(* ledgers move together in the code). Est is one attempt's worst case.    *)
(*                                                                         *)
(* Assumptions (each is a claim about a third party or the database):      *)
(*  - Each SQL statement is atomic; the cancel writes the run row and       *)
(*    every guarded reserve and dispatch is a guarded write to the same    *)
(*    row, so one of them runs first (READ COMMITTED row lock). The cancel *)
(*    is two statements: the flag, then the release of reserved attempts.  *)
(*  - A provider honours the output cap it is sent and a prompt's tokens   *)
(*    never exceed its bytes plus the framing, so an attempt's cost is at   *)
(*    most Est. BadProvider drops this: the overrun is then recorded.      *)
(*  - A provider may bill an attempt whose reply was lost (cost Est) or    *)
(*    not (cost 0); the sweeper charges a lost attempt at Est.             *)
(*  - The abort of an attempt in flight by a cancel is a timing action and *)
(*    not modelled: an attempt in flight finishes and settles here, which  *)
(*    is stronger than the code (a test checks the abort).                 *)
(* Not modelled, each tested instead: per-call retry caps, the rate        *)
(* arithmetic, the key-reuse replay (a second reserve of one key).         *)
(*                                                                         *)
(* Covers (heisenberg/): lib/spend.ts (reserveSpend, dispatchSpend,        *)
(* settleSpend, releaseSpend, sweepSpend), lib/runs.ts (cancel route),     *)
(* lib/retry.ts and lib/llm.ts (the per-attempt hook).                     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Attempts,       \* paid attempts of the run
    Est,            \* one attempt's reservation (worst case)
    Ceiling,        \* the approved ceiling
    MaxInflight,    \* attempts in flight at once
    Excess,         \* how far a provider that ignores its cap goes over Est (BadProvider)
    MaxLost,        \* attempts whose process vanishes (a crash, a lost reply)
    \* Broken variants; each is FALSE in the real protocol.
    NoDispatchGate,     \* I: dispatch does not read the cancel or the expiry
    ReadThenCharge,     \* J: today's shortcut: read the ceiling, send, charge after the reply
    CheckThenReserve,   \* K: the budget is read in one statement and reserved in the next
    LostReplyUncharged, \* L: the sweeper releases a lost attempt at 0 instead of charging Est
    NoSpendSweep,       \* M: no sweeper
    BadProvider         \* a provider may bill Est + Excess (the output cap is not honoured)

VARIABLES
    st,         \* each attempt: idle|checked|reserved|dispatched|settled|released|denied
    cost,       \* each attempt: what the provider billed (set at dispatch)
    chg,        \* each attempt: what the ledger charged
    gone,       \* each attempt: its process vanished
    seen,       \* each attempt: the answer of a separate budget read (J and K only)
    spent, reserved, inflight,
    cancelled, expired,
    overrunTotal,   \* sum of billed amounts above Est, recorded
    paidAfterStop,  \* ghost: an attempt was dispatched after a cancel or an expiry
    lost

vars == <<st, cost, chg, gone, seen, spent, reserved, inflight, cancelled, expired,
          overrunTotal, paidAfterStop, lost>>

Live == {a \in Attempts : st[a] \in {"reserved", "dispatched"}}
Stop == cancelled \/ expired

Init ==
    /\ st = [a \in Attempts |-> "idle"] /\ cost = [a \in Attempts |-> 0]
    /\ chg = [a \in Attempts |-> 0] /\ gone = [a \in Attempts |-> FALSE]
    /\ seen = [a \in Attempts |-> FALSE]
    /\ spent = 0 /\ reserved = 0 /\ inflight = 0
    /\ cancelled = FALSE /\ expired = FALSE
    /\ overrunTotal = 0 /\ paidAfterStop = FALSE /\ lost = 0

Fits == spent + reserved + Est <= Ceiling /\ inflight < MaxInflight

----------------------------------------------------------------------------
(* An attempt: reserve, dispatch, settle (or release).                      *)

\* The separate read (J and K): the answer is stored, and acted on in the next statement.
Check(a) ==
    /\ (ReadThenCharge \/ CheckThenReserve)
    /\ st[a] = "idle"
    /\ seen' = [seen EXCEPT ![a] = IF ReadThenCharge THEN spent < Ceiling /\ ~Stop
                                   ELSE Fits /\ ~Stop]
    /\ st' = [st EXCEPT ![a] = "checked"]
    /\ UNCHANGED <<cost, chg, gone, spent, reserved, inflight, cancelled, expired,
                   overrunTotal, paidAfterStop, lost>>

\* reserveSpend: one guarded UPDATE of the run row (the counters), so two attempts cannot both pass.
Reserve(a) ==
    /\ ~ReadThenCharge /\ ~CheckThenReserve
    /\ st[a] = "idle" /\ ~Stop /\ Fits
    /\ st' = [st EXCEPT ![a] = "reserved"]
    /\ reserved' = reserved + Est /\ inflight' = inflight + 1
    /\ UNCHANGED <<cost, chg, gone, seen, spent, cancelled, expired, overrunTotal, paidAfterStop, lost>>

\* K: the stored answer is trusted; the counters are not re-checked.
ReserveUnchecked(a) ==
    /\ CheckThenReserve
    /\ st[a] = "checked" /\ seen[a]
    /\ st' = [st EXCEPT ![a] = "reserved"]
    /\ reserved' = reserved + Est /\ inflight' = inflight + 1
    /\ UNCHANGED <<cost, chg, gone, seen, spent, cancelled, expired, overrunTotal, paidAfterStop, lost>>

\* A refusal for the budget or a closed run ends the attempt and stops the run (stop_reason is set,
\* so every later reserve is refused). A refusal for concurrency only waits: not modelled as a move.
Deny(a) ==
    /\ ~ReadThenCharge /\ ~CheckThenReserve
    /\ st[a] = "idle"
    /\ Stop \/ spent + reserved + Est > Ceiling
    /\ st' = [st EXCEPT ![a] = "denied"]
    /\ expired' = TRUE
    /\ UNCHANGED <<cost, chg, gone, seen, spent, reserved, inflight, cancelled, overrunTotal, paidAfterStop, lost>>

\* What the provider bills for an attempt sent now: nothing (it refused), Est, or, if it ignores its
\* cap, more.
Bills == {0, Est} \cup (IF BadProvider THEN {Est + Excess} ELSE {})

\* dispatchSpend: reserved -> dispatched only while the run is not cancelled or expired. J sends
\* straight from the check (no reservation at all).
Dispatch(a) ==
    /\ \/ st[a] = "reserved"
       \/ ReadThenCharge /\ st[a] = "checked" /\ seen[a]
    /\ ~gone[a]
    /\ NoDispatchGate \/ ~Stop
    /\ st' = [st EXCEPT ![a] = "dispatched"]
    /\ \E c \in Bills : cost' = [cost EXCEPT ![a] = c]
    /\ paidAfterStop' = (paidAfterStop \/ Stop)
    /\ UNCHANGED <<chg, gone, seen, spent, reserved, inflight, cancelled, expired, overrunTotal, lost>>

\* The guard refuses: the reservation is released, nothing is sent.
DispatchRefused(a) ==
    /\ st[a] = "reserved" /\ ~gone[a] /\ Stop /\ ~NoDispatchGate
    /\ st' = [st EXCEPT ![a] = "released"]
    /\ reserved' = reserved - Est /\ inflight' = inflight - 1
    /\ UNCHANGED <<cost, chg, gone, seen, spent, cancelled, expired, overrunTotal, paidAfterStop, lost>>

\* settleSpend: the reply arrives; charge the measured cost, free the reservation. A cost above Est is
\* an overrun: recorded, and the run is stopped. J has no reservation: it charges after the reply.
Settle(a) ==
    /\ st[a] = "dispatched" /\ ~gone[a]
    /\ st' = [st EXCEPT ![a] = "settled"]
    /\ chg' = [chg EXCEPT ![a] = cost[a]]
    /\ spent' = spent + cost[a]
    /\ reserved' = IF ReadThenCharge THEN reserved ELSE reserved - Est
    /\ inflight' = IF ReadThenCharge THEN inflight ELSE inflight - 1
    /\ overrunTotal' = overrunTotal + (IF cost[a] > Est THEN cost[a] - Est ELSE 0)
    /\ expired' = (expired \/ cost[a] > Est)
    /\ UNCHANGED <<cost, gone, seen, cancelled, paidAfterStop, lost>>

----------------------------------------------------------------------------
(* The run, and what goes wrong.                                            *)

\* The cancel is two statements: the flag, then the release of reserved attempts.
Cancel ==
    /\ ~cancelled /\ cancelled' = TRUE
    /\ UNCHANGED <<st, cost, chg, gone, seen, spent, reserved, inflight, expired,
                   overrunTotal, paidAfterStop, lost>>

CancelRelease(a) ==
    /\ cancelled /\ st[a] = "reserved"
    /\ st' = [st EXCEPT ![a] = "released"]
    /\ reserved' = reserved - Est /\ inflight' = inflight - 1
    /\ UNCHANGED <<cost, chg, gone, seen, spent, cancelled, expired, overrunTotal, paidAfterStop, lost>>

\* The deadline passes (or the budget is used up): at any time.
Expire ==
    /\ ~expired /\ expired' = TRUE
    /\ UNCHANGED <<st, cost, chg, gone, seen, spent, reserved, inflight, cancelled,
                   overrunTotal, paidAfterStop, lost>>

\* The attempt's process vanishes: a crash, a timeout the caller never settles, a lost reply.
Lose(a) ==
    /\ lost < MaxLost /\ ~gone[a] /\ st[a] \in {"reserved", "dispatched"}
    /\ gone' = [gone EXCEPT ![a] = TRUE] /\ lost' = lost + 1
    /\ UNCHANGED <<st, cost, chg, seen, spent, reserved, inflight, cancelled, expired,
                   overrunTotal, paidAfterStop>>

\* sweepSpend: a vanished attempt is closed. Reserved: released. Dispatched: the provider may have billed
\* it, so it is charged at Est, the upper bound (L: released at 0).
Sweep(a) ==
    /\ ~NoSpendSweep /\ gone[a] /\ st[a] \in {"reserved", "dispatched"}
    /\ LET charge == IF st[a] = "reserved" \/ LostReplyUncharged THEN 0 ELSE Est
       IN /\ st' = [st EXCEPT ![a] = IF charge = 0 THEN "released" ELSE "settled"]
          /\ chg' = [chg EXCEPT ![a] = charge]
          /\ spent' = spent + charge
    /\ reserved' = reserved - Est /\ inflight' = inflight - 1
    /\ UNCHANGED <<cost, gone, seen, cancelled, expired, overrunTotal, paidAfterStop, lost>>

Next ==
    \/ \E a \in Attempts : Check(a) \/ Reserve(a) \/ ReserveUnchecked(a) \/ Deny(a) \/ Dispatch(a)
                           \/ DispatchRefused(a) \/ Settle(a) \/ CancelRelease(a) \/ Lose(a) \/ Sweep(a)
    \/ Cancel \/ Expire

Spec == Init /\ [][Next]_vars
        /\ \A a \in Attempts : WF_vars(Dispatch(a)) /\ WF_vars(DispatchRefused(a))
                               /\ WF_vars(Settle(a)) /\ WF_vars(Sweep(a)) /\ WF_vars(CancelRelease(a))

----------------------------------------------------------------------------
TypeOK ==
    /\ \A a \in Attempts : st[a] \in {"idle", "checked", "reserved", "dispatched", "settled", "released", "denied"}
    /\ spent \in Nat /\ reserved \in Nat /\ inflight \in Nat /\ overrunTotal \in Nat

\* P4: the ledger never passes the ceiling, except by a recorded overrun.
WithinBudget == spent + reserved <= Ceiling + overrunTotal

\* The run row's counters equal the ledger's rows (the code's I3).
CountersMatch ==
    /\ reserved = Est * Cardinality(Live)
    /\ inflight = Cardinality(Live)

\* P5.
NoPaidAfterCancel == ~paidAfterStop

\* P6, safety: a closed attempt was charged at least what the provider billed (unless the provider broke
\* its cap) and at most its estimate.
ChargeCovers ==
    \A a \in Attempts : st[a] \in {"settled", "released"} =>
        /\ (~BadProvider => chg[a] >= cost[a])
        /\ (~BadProvider => chg[a] <= Est)

\* P6, liveness: every reservation ends: a dispatched attempt is settled, a reserved one moves on.
Reconciled ==
    \A a \in Attempts : (st[a] = "dispatched" ~> st[a] \in {"settled", "released"})
                        /\ (st[a] = "reserved" ~> st[a] # "reserved")
=============================================================================
