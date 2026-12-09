"""007d, 008s: known-treatment overlap as its own job kind behind contract v1.

Stub runners whose timing the test controls, behind the real app on a live local port, through the v1 wire
helpers of test_serve.py (tokens minted there from the contract). Checks the strict request (no defaults), the
job's `kind`, the shared queue and failed jobs, which carry `{code, exception}` only.
"""

import pytest
from test_serve import OVERLAP, Runner, new_run, rejected, workers

from stage1.serve import CandidateRequest, TreatmentOverlapRequest
from stage1.treatment_overlap import OverCapError, QueryTimeoutError


@pytest.fixture
def worker(caplog):
    yield from workers(caplog)


RESULT = {"schema_version": 1, "source": "treatment_overlap", "status": "ok"}


def overlap_runner(**kwargs) -> Runner:
    return Runner(lambda request: {**RESULT, "query": request.query}, **kwargs)


def candidate_runner(**kwargs) -> Runner:
    return Runner({"status": "ok", "candidates": []}, **kwargs)


@pytest.mark.parametrize(
    "request_",
    [
        {"query": "ra"},  # top_k is required: no default
        {"top_k": 5},  # so is the query
        {"query": "ra", "top_k": -1},
        {"query": "ra", "top_k": 101},
        {"query": "ra", "top_k": "5"},  # strict: no string, bool or float as a number
        {"query": "ra", "top_k": True},
        {"query": "ra", "top_k": 5.5},
        {"query": "ra", "top_k": None},
        {"query": "ra", "top_k": 5, "known_drugs": ["EC:1"]},  # no way to inject known drugs
        {"query": "ra", "top_k": 5, "variant": "raw"},  # a candidate option is not an overlap one
        {"query": "", "top_k": 5},
        {"query": "   ", "top_k": 5},
        {"query": " ra", "top_k": 5},  # no trimming: the digest covers the bytes as sent
        {"query": "a\x00b", "top_k": 5},
        {"query": "x" * 201, "top_k": 5},
    ],
)
def test_a_bad_overlap_request_is_a_422_and_starts_no_job(worker, request_):
    w = worker(runner=candidate_runner(), overlap=overlap_runner())
    run = new_run()
    reply = w.submit(run, "treatment_overlap", request=request_)
    assert reply.status_code == 422
    assert reply.json()["error"] == "invalid_request"
    assert w.overlap.calls == [] and w.runner.calls == []


def test_the_top_k_and_query_limits_themselves_are_accepted(worker):
    w = worker(runner=candidate_runner(), overlap=overlap_runner())
    run = new_run()
    for round, top_k in ((1, 0), (2, 100)):
        reply = w.submit(
            run, "treatment_overlap", round=round, request={"query": "x" * 200, "top_k": top_k}
        )
        assert reply.status_code == 202, reply.text
        w.wait(run, reply.json()["job_id"])
    assert [c.top_k for c in w.overlap.calls] == [0, 100]


def test_a_valid_overlap_submit_is_202_and_a_done_job_of_kind_treatment_overlap(worker):
    w = worker(runner=candidate_runner(), overlap=overlap_runner())
    run = new_run()
    reply = w.submit(run, "treatment_overlap")
    assert reply.status_code == 202
    assert reply.json()["kind"] == "treatment_overlap"
    assert reply.json()["idempotency_key"] == f"{run}:stage1_treatment_overlap:1"
    done = w.wait(run, reply.json()["job_id"])
    assert (done["state"], done["kind"], done["error"]) == ("done", "treatment_overlap", None)
    assert done["artifact"]["result_version"] == 1
    assert w.artifact(run, done["artifact"]["artifact_id"]).json() == {
        **RESULT,
        "query": OVERLAP["query"],
    }
    assert w.runner.calls == []
    assert len(w.overlap.calls) == 1 and isinstance(w.overlap.calls[0], TreatmentOverlapRequest)


def test_a_candidate_job_reports_kind_candidates_and_never_reaches_the_overlap_runner(worker):
    w = worker(runner=candidate_runner(), overlap=overlap_runner())
    run = new_run()
    done = w.wait(run, w.submit(run, "candidates").json()["job_id"])
    assert (done["state"], done["kind"]) == ("done", "candidates")
    assert w.overlap.calls == [] and isinstance(w.runner.calls[0], CandidateRequest)


def test_the_kind_is_reported_while_queued_and_running_too(worker):
    w = worker(runner=candidate_runner(), overlap=overlap_runner(hold=True))
    run = new_run()
    first = w.submit(run, "treatment_overlap").json()["job_id"]
    second = w.submit(run, "candidates").json()["job_id"]
    assert w.overlap.started.wait(5)
    running = w.wait(run, first, states=("running",))
    queued = w.view(run, second).json()
    assert (running["state"], running["kind"]) == ("running", "treatment_overlap")
    assert (queued["state"], queued["kind"]) == ("queued", "candidates")
    w.overlap.release.set()
    assert w.wait(run, second)["kind"] == "candidates"


@pytest.mark.parametrize(
    "error",
    [
        OverCapError("result is 600000 bytes, over 524288"),
        QueryTimeoutError("knowledge query interrupted after 30.0 s"),
        FileNotFoundError("no matrix.duckdb here"),
    ],
)
def test_a_failing_overlap_runner_is_a_failed_job_with_its_class_name_only(worker, error):
    w = worker(runner=candidate_runner(), overlap=overlap_runner(fail=error))
    run = new_run()
    reply = w.view(run, w.submit(run, "treatment_overlap").json()["job_id"])
    failed = w.wait(run, reply.json()["job_id"])
    assert failed["state"] == "failed" and failed["kind"] == "treatment_overlap"
    assert failed["artifact"] is None
    assert failed["error"] == {"code": "runner_error", "exception": type(error).__name__}
    assert str(error) not in w.view(run, failed["job_id"]).text
    assert w.view(run, "f" * 32).status_code == 404, "and the service still answers"


def test_both_kinds_share_one_queue_and_a_full_queue_is_503_queue_full(worker):
    w = worker(runner=candidate_runner(hold=True), overlap=overlap_runner(), max_queued=1)
    run = new_run()
    assert w.submit(run, "candidates").status_code == 202
    rejected(w.submit(run, "treatment_overlap"), 503, "queue_full")
    assert w.overlap.calls == []


def test_an_unknown_id_is_the_plain_404_unknown_body(worker):
    w = worker(runner=candidate_runner(), overlap=overlap_runner())
    reply = w.view(new_run(), "nope")
    assert reply.status_code == 404
    assert reply.json() == {"job_id": "nope", "state": "unknown"}
