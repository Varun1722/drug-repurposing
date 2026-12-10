#!/usr/bin/env bash
# The 008a-008c job-protocol models (tigerstyle §14): each model must pass and every broken variant must
# fail on the property it breaks. JobProtocol.tla: the job protocol with cancel and settlement. SpendLedger.tla:
# parallel paid attempts against one run's ceiling (008c). Counterexamples are written to out/<variant>.out.
set -euo pipefail
cd "$(dirname "$0")"
JAR=../.tools/tla2tools-1.8.0.jar
SHA256=28db9aefb82351b746c3d87cfab58a9c82ae704ebcc9ee7544b79e68462d6f1b
[ -f "$JAR" ] || { mkdir -p ../.tools; curl -sSfL -o "$JAR" https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar; }
echo "$SHA256  $JAR" | shasum -a 256 -c - >/dev/null
mkdir -p out
fail=0
run() { # config, expected line, module (default JobProtocol)
  java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -deadlock -noGenerateSpecTE -cleanup \
    -metadir "$(mktemp -d)" -config "$1.cfg" "${3:-JobProtocol}.tla" > "out/$1.out" 2>&1 || true
  if grep -q "$2" "out/$1.out"; then echo "ok    $1: $2"; else echo "FAIL  $1: expected '$2'"; fail=1; fi
}
run JobProtocol "Model checking completed. No error has been found."
run JobCancel "Model checking completed. No error has been found."
run BrokenA_IgnoreKey "Invariant OneJob is violated."
run BrokenB_CurrentEpoch "Invariant OneJob is violated."
run BrokenC_UnguardedCommit "Invariant OneJob is violated."
run BrokenD_NoPollDeadline "Temporal property Ends was violated."
run BrokenE_IgnoreDigest "Invariant OneJob is violated."
run BrokenF_UncheckedSave "Invariant OneRecord is violated."
run BrokenG_NoSweep "Temporal property Ends was violated."
run BrokenH_AppendSave "Invariant OneRecord is violated."
run BrokenN_NoSubmitGate "Invariant NoPaidAfterCancel is violated."
run BrokenO_NoSettleOnFailure "Temporal property Reconciled was violated."
run BrokenP_NoStepCancelCheck "Invariant CancelStops is violated."
run SpendLedger "Model checking completed. No error has been found." SpendLedger
run SpendLedgerOverrun "Model checking completed. No error has been found." SpendLedger
run BrokenI_NoDispatchGate "Invariant NoPaidAfterCancel is violated." SpendLedger
run BrokenJ_ReadThenCharge "Invariant WithinBudget is violated." SpendLedger
run BrokenK_CheckThenReserve "Invariant WithinBudget is violated." SpendLedger
run BrokenL_LostReplyUncharged "Invariant ChargeCovers is violated." SpendLedger
run BrokenM_NoSpendSweep "Temporal property Reconciled was violated." SpendLedger
run BrokenQ_DenyOnOpenReservations "Invariant StopJustified is violated." SpendLedger
exit $fail
