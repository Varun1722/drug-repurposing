"""007d: known-treatment overlap as its own job kind on the stage 1 service.

Fake runners whose timing the test controls, behind the real HTTP app on a live local port (the
pattern of test_serve.py). Checks the strict request, the route, the job's `kind` and failed jobs.
"""

import socket
import threading
import time

import pytest
import requests
import uvicorn

from stage1 import serve
from stage1.serve import CandidateJobs, CandidateRequest, TreatmentOverlapRequest, create_app
from stage1.treatment_overlap import OverCapError, QueryTimeoutError

ROUTE = "/submit/treatment-overlap"


class Runner:
    """A stand-in runner. `hold` blocks it until released; `fail` makes it raise."""

    def __init__(self, reply: dict, fail: BaseException | None = None, hold: bool = False):
        self.reply = reply
        self.fail = fail
        self.calls: list = []
        self.started = threading.Event()
        self.release = threading.Event()
        if not hold:
            self.release.set()

    def __call__(self, request) -> dict:
        self.calls.append(request)
        self.started.set()
        assert self.release.wait(5), "the test never released the runner"
        if self.fail:
            raise self.fail
        return {**self.reply, "query": request.query}


def overlap_runner(**kwargs) -> Runner:
    return Runner({"source": "treatment_overlap", "status": "ok"}, **kwargs)


def candidate_runner(**kwargs) -> Runner:
    return Runner({"status": "ok", "candidates": []}, **kwargs)


@pytest.fixture
def live():
    """The app on a real local port; `start(candidates, overlap)` returns its base URL."""
    servers = []

    def start(candidates: Runner, overlap: Runner) -> str:
        jobs = CandidateJobs(runner=candidates, overlap_runner=overlap)
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(create_app(jobs), log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        while not server.started:
            time.sleep(0.01)
        servers.append((server, thread, jobs))
        return f"http://127.0.0.1:{sock.getsockname()[1]}"

    yield start
    for server, thread, jobs in servers:
        server.should_exit = True
        thread.join(5)
        jobs.shutdown()


def poll(base: str, job_id: str, until=("done", "failed"), timeout: float = 10.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        body = requests.get(f"{base}/status/{job_id}", timeout=5).json()
        if body["state"] in until:
            return body
        time.sleep(0.02)
    raise AssertionError(f"job {job_id} did not finish: {body}")


# ---- the request ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "body",
    [
        {"query": "ra"},  # top_k is required: no default
        {"top_k": 5},  # so is the query
        {"query": "ra", "top_k": -1},
        {"query": "ra", "top_k": 101},
        {"query": "ra", "top_k": "5"},  # strict: no string, bool or float as a number
        {"query": "ra", "top_k": True},
        {"query": "ra", "top_k": 5.0},
        {"query": "ra", "top_k": None},
        {"query": "ra", "top_k": 5, "known_drugs": ["EC:1"]},  # no way to inject known drugs
        {"query": "ra", "top_k": 5, "variant": "raw"},  # a candidate option is not an overlap one
        {"query": "", "top_k": 5},
        {"query": "   ", "top_k": 5},
        {"query": "a\x00b", "top_k": 5},
        {"query": "x" * 201, "top_k": 5},
    ],
)
def test_a_bad_overlap_request_is_a_422_and_starts_no_job(live, body):
    candidates, overlap = candidate_runner(), overlap_runner()
    base = live(candidates, overlap)
    assert requests.post(f"{base}{ROUTE}", json=body).status_code == 422
    assert overlap.calls == [] and candidates.calls == []


def test_the_top_k_limits_themselves_are_accepted(live):
    overlap = overlap_runner()
    base = live(candidate_runner(), overlap)
    for top_k in (0, 100):
        reply = requests.post(f"{base}{ROUTE}", json={"query": "x" * 200, "top_k": top_k})
        assert reply.status_code == 202
        poll(base, reply.json()["job_id"])
    assert [c.top_k for c in overlap.calls] == [0, 100]


# ---- the job ----------------------------------------------------------------------------------


def test_a_valid_overlap_submit_is_a_202_and_a_done_job_of_kind_treatment_overlap(live):
    candidates, overlap = candidate_runner(), overlap_runner()
    base = live(candidates, overlap)
    reply = requests.post(f"{base}{ROUTE}", json={"query": "ra", "top_k": 5})
    assert reply.status_code == 202
    assert set(reply.json()) == {"job_id", "state"} and reply.json()["state"] == "queued"
    done = poll(base, reply.json()["job_id"])
    assert done["state"] == "done" and done["kind"] == "treatment_overlap"
    assert done["result"] == {"source": "treatment_overlap", "status": "ok", "query": "ra"}
    assert done["request"] == {"query": "ra", "top_k": 5}
    assert done["error"] is None
    assert candidates.calls == []
    assert len(overlap.calls) == 1 and isinstance(overlap.calls[0], TreatmentOverlapRequest)


def test_a_candidate_job_reports_kind_candidates_and_never_reaches_the_overlap_runner(live):
    candidates, overlap = candidate_runner(), overlap_runner()
    base = live(candidates, overlap)
    job_id = requests.post(f"{base}/submit", json={"query": "ra"}).json()["job_id"]
    done = poll(base, job_id)
    assert done["state"] == "done" and done["kind"] == "candidates"
    assert overlap.calls == [] and isinstance(candidates.calls[0], CandidateRequest)


def test_the_kind_is_reported_while_queued_and_running_too(live):
    overlap = overlap_runner(hold=True)
    base = live(candidate_runner(), overlap)
    first = requests.post(f"{base}{ROUTE}", json={"query": "a", "top_k": 1}).json()["job_id"]
    second = requests.post(f"{base}/submit", json={"query": "b"}).json()["job_id"]
    assert overlap.started.wait(5)
    running = requests.get(f"{base}/status/{first}").json()
    queued = requests.get(f"{base}/status/{second}").json()
    assert (running["state"], running["kind"]) == ("running", "treatment_overlap")
    assert (queued["state"], queued["kind"]) == ("queued", "candidates")
    overlap.release.set()
    assert poll(base, second)["kind"] == "candidates"


@pytest.mark.parametrize(
    "error",
    [
        OverCapError("result is 600000 bytes, over 524288"),
        QueryTimeoutError("knowledge query interrupted after 30.0 s"),
        FileNotFoundError("no matrix.duckdb here"),
    ],
)
def test_a_failing_overlap_runner_is_a_failed_job_with_its_error_kind_and_message(live, error):
    base = live(candidate_runner(), overlap_runner(fail=error))
    job_id = requests.post(f"{base}{ROUTE}", json={"query": "ra", "top_k": 5}).json()["job_id"]
    failed = poll(base, job_id)
    assert failed["state"] == "failed" and failed["kind"] == "treatment_overlap"
    assert failed["result"] is None
    assert failed["error"] == {"kind": type(error).__name__, "message": str(error)}
    # and the service still answers
    assert requests.get(f"{base}/status/nope").status_code == 404


def test_both_kinds_share_one_queue_and_a_full_queue_is_a_503(live, monkeypatch):
    monkeypatch.setattr(serve, "MAX_QUEUED", 1)
    candidates = candidate_runner(hold=True)
    base = live(candidates, overlap_runner())
    assert requests.post(f"{base}/submit", json={"query": "a"}).status_code == 202
    assert requests.post(f"{base}{ROUTE}", json={"query": "b", "top_k": 1}).status_code == 503
    candidates.release.set()


def test_an_unknown_id_is_still_the_plain_404_unknown_body(live):
    base = live(candidate_runner(), overlap_runner())
    reply = requests.get(f"{base}/status/nope")
    assert reply.status_code == 404
    assert reply.json() == {"job_id": "nope", "state": "unknown"}


def test_the_job_queue_takes_either_request_and_keeps_the_kind():
    overlap = overlap_runner()
    jobs = CandidateJobs(runner=candidate_runner(), overlap_runner=overlap)
    job = jobs.submit(TreatmentOverlapRequest(query="ra", top_k=3))
    deadline = time.monotonic() + 5
    while jobs.get(job.job_id)["state"] != "done" and time.monotonic() < deadline:
        time.sleep(0.01)
    view = jobs.get(job.job_id)
    assert (view["state"], view["kind"]) == ("done", "treatment_overlap")
    assert view["request"] == {"query": "ra", "top_k": 3}
    jobs.shutdown()
