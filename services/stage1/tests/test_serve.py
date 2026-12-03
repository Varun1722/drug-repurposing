"""003c: the candidate service. Submit a disease, poll the job, get the table 003b makes.

Three layers, all always run:
  - `CandidateJobs` (queueing, states, forgetting) with a fake runner whose timing the test controls;
  - the real HTTP app on a live local port, with the same fake runner (status codes, bad input);
  - the real runner on the hand-built world of 003a and 004b, over HTTP, compared with calling
    `combine_candidates` directly: the served result must be the local one, field for field.
The same comparison on the real pinned data is in test_serve_dev_cases.py.
"""

import json
import socket
import threading
import time

import pytest
import requests
import uvicorn
from test_candidates import (
    world,  # noqa: F401  (a fixture; `sources` below asks for it)
)
from test_txgnn_coverage import UNFROZEN, frozen, sources  # noqa: F401  (fixtures)

from stage1 import serve
from stage1.combine import combine_candidates, to_json
from stage1.serve import CandidateJobs, CandidateRequest, QueueFull, create_app


class Runner:
    """A stand-in scorer. `hold` blocks it until released; `fail` makes it raise."""

    def __init__(self, fail: Exception | None = None, hold: bool = False):
        self.fail = fail
        self.calls: list[CandidateRequest] = []
        self.started = threading.Event()
        self.release = threading.Event()
        if not hold:
            self.release.set()

    def __call__(self, request: CandidateRequest) -> dict:
        self.calls.append(request)
        self.started.set()
        assert self.release.wait(5), "the test never released the runner"
        if self.fail:
            raise self.fail
        return {"status": "ok", "query": request.query}


def wait_for(jobs: CandidateJobs, job_id: str, state: str, timeout: float = 5.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        view = jobs.get(job_id)
        if view and view["state"] == state:
            return view
        time.sleep(0.01)
    raise AssertionError(f"job {job_id} never reached {state}: {jobs.get(job_id)}")


# ---- the job queue ------------------------------------------------------------------------------


def test_a_job_is_queued_then_running_then_done_with_the_runners_result_untouched():
    runner = Runner(hold=True)
    jobs = CandidateJobs(runner)
    job = jobs.submit(CandidateRequest(query="ra"))
    assert runner.started.wait(5)
    running = jobs.get(job.job_id)
    assert running["state"] == "running" and running["result"] is None and running["started_at"]

    runner.release.set()
    done = wait_for(jobs, job.job_id, "done")
    assert done["result"] == {"status": "ok", "query": "ra"}
    assert done["error"] is None and done["finished_at"]
    assert done["request"] == {
        "query": "ra",
        "variant": "transformed",
        "top_k": 100,
        "matrix_only": False,
    }
    jobs.shutdown()


def test_a_failed_scorer_is_a_failed_job_with_what_raised_and_no_result():
    jobs = CandidateJobs(Runner(fail=FileNotFoundError("matrix.duckdb is missing")))
    job = jobs.submit(CandidateRequest(query="ra"))
    failed = wait_for(jobs, job.job_id, "failed")
    assert failed["error"] == {"kind": "FileNotFoundError", "message": "matrix.duckdb is missing"}
    assert failed["result"] is None and failed["finished_at"]
    jobs.shutdown()


def test_even_a_systemexit_from_the_scorer_ends_the_job_as_failed():
    jobs = CandidateJobs(Runner(fail=SystemExit(3)))
    job = jobs.submit(CandidateRequest(query="ra"))
    assert wait_for(jobs, job.job_id, "failed")["error"]["kind"] == "SystemExit"
    jobs.shutdown()


def test_a_submit_the_pool_refuses_leaves_no_queued_job_behind():
    jobs = CandidateJobs(Runner())
    jobs.shutdown()
    with pytest.raises(RuntimeError):
        jobs.submit(CandidateRequest(query="ra"))
    assert jobs._jobs == {}


def test_a_query_is_trimmed():
    assert CandidateRequest(query="  rheumatoid arthritis ").query == "rheumatoid arthritis"


def test_an_id_never_issued_is_unknown():
    jobs = CandidateJobs(Runner())
    assert jobs.get("no-such-job") is None
    jobs.shutdown()


def test_jobs_run_one_at_a_time_in_order():
    runner = Runner(hold=True)
    jobs = CandidateJobs(runner)
    first = jobs.submit(CandidateRequest(query="first"))
    second = jobs.submit(CandidateRequest(query="second"))
    assert runner.started.wait(5)
    assert jobs.get(first.job_id)["state"] == "running"
    assert jobs.get(second.job_id)["state"] == "queued"
    assert [c.query for c in runner.calls] == ["first"]
    runner.release.set()
    wait_for(jobs, second.job_id, "done")
    assert [c.query for c in runner.calls] == ["first", "second"]
    jobs.shutdown()


def test_a_full_queue_refuses_the_next_submit(monkeypatch):
    monkeypatch.setattr(serve, "MAX_QUEUED", 2)
    runner = Runner(hold=True)
    jobs = CandidateJobs(runner)
    jobs.submit(CandidateRequest(query="a"))
    jobs.submit(CandidateRequest(query="b"))
    with pytest.raises(QueueFull):
        jobs.submit(CandidateRequest(query="c"))
    runner.release.set()
    jobs.shutdown()


def test_finished_jobs_are_forgotten_oldest_first(monkeypatch):
    monkeypatch.setattr(serve, "MAX_KEPT", 2)
    jobs = CandidateJobs(Runner())
    ids = []
    for name in "abcd":
        job = jobs.submit(CandidateRequest(query=name))
        wait_for(jobs, job.job_id, "done")
        ids.append(job.job_id)
    jobs.submit(CandidateRequest(query="e"))  # forgetting happens on submit
    assert [jobs.get(i) is None for i in ids] == [True, True, False, False]
    jobs.shutdown()


def test_a_queued_job_is_never_forgotten_to_make_room(monkeypatch):
    monkeypatch.setattr(serve, "MAX_KEPT", 0)
    runner = Runner(hold=True)
    jobs = CandidateJobs(runner)
    waiting = [jobs.submit(CandidateRequest(query=q)) for q in "abc"]
    assert all(jobs.get(j.job_id) for j in waiting)
    runner.release.set()
    jobs.shutdown()


# ---- the HTTP contract --------------------------------------------------------------------------


@pytest.fixture
def live():
    """The app on a real local port; yields (base_url, runner)."""

    def start(runner):
        jobs = CandidateJobs(runner)
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(create_app(jobs), log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        while not server.started:
            time.sleep(0.01)
        servers.append((server, thread, jobs))
        return f"http://127.0.0.1:{sock.getsockname()[1]}"

    servers = []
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


def test_submit_returns_202_and_a_job_id_then_status_reports_done(live):
    base = live(Runner())
    reply = requests.post(f"{base}/submit", json={"query": "ra", "top_k": 5, "variant": "raw"})
    assert reply.status_code == 202
    assert set(reply.json()) == {"job_id", "state"} and reply.json()["state"] == "queued"
    done = poll(base, reply.json()["job_id"])
    assert done["state"] == "done" and done["result"]["query"] == "ra"
    assert done["request"] == {"query": "ra", "variant": "raw", "top_k": 5, "matrix_only": False}


def test_an_unknown_job_is_a_404_that_says_unknown(live):
    base = live(Runner())
    reply = requests.get(f"{base}/status/nope")
    assert reply.status_code == 404
    assert reply.json() == {"job_id": "nope", "state": "unknown"}


def test_a_failed_scorer_is_a_200_with_state_failed_and_the_error(live):
    base = live(Runner(fail=ValueError("score file hash changed")))
    job_id = requests.post(f"{base}/submit", json={"query": "ra"}).json()["job_id"]
    failed = poll(base, job_id)
    assert failed["state"] == "failed" and failed["result"] is None
    assert failed["error"] == {"kind": "ValueError", "message": "score file hash changed"}


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"query": ""},
        {"query": "x" * 201},
        {"query": "ra", "top_k": -1},
        {"query": "ra", "top_k": serve.MAX_TOP_K + 1},
        {"query": "ra", "variant": "average"},
        {"query": "ra", "matrix_only": "perhaps"},
        {"query": "ra", "fused": True},  # unknown fields are refused, not ignored
        {"query": "   "},  # blank after trimming
        {"query": "a\x00b"},  # control characters
        {"query": "ra", "top_k": True},  # types are strict: no bool, string or float as a number
        {"query": "ra", "top_k": "5"},
        {"query": "ra", "top_k": 5.0},
        {"query": "ra", "matrix_only": "yes"},
    ],
)
def test_a_bad_request_is_refused_and_starts_no_job(live, body):
    runner = Runner()
    base = live(runner)
    assert requests.post(f"{base}/submit", json=body).status_code == 422
    assert runner.calls == []


def test_the_limits_themselves_are_accepted(live):
    base = live(Runner())
    for body in ({"query": "x" * 200, "top_k": 0}, {"query": "ra", "top_k": serve.MAX_TOP_K}):
        assert requests.post(f"{base}/submit", json=body).status_code == 202


def test_a_full_queue_is_a_503(live, monkeypatch):
    monkeypatch.setattr(serve, "MAX_QUEUED", 1)
    runner = Runner(hold=True)
    base = live(runner)
    assert requests.post(f"{base}/submit", json={"query": "a"}).status_code == 202
    assert requests.post(f"{base}/submit", json={"query": "b"}).status_code == 503
    runner.release.set()


# ---- the served table is the local one ----------------------------------------------------------


@pytest.fixture
def real(live, monkeypatch, sources, frozen):
    """The real runner (`run_local`) pointed at the hand-built world instead of the pinned data."""
    monkeypatch.setattr(serve.LocalSources, "open_local", classmethod(lambda cls: sources))
    monkeypatch.setattr(serve, "load_frozen_scores", lambda: frozen)
    return live(serve.run_local)


def served(base: str, **body) -> dict:
    job_id = requests.post(f"{base}/submit", json=body).json()["job_id"]
    done = poll(base, job_id)
    assert done["state"] == "done", done
    return done["result"]


def local(sources, frozen, query, matrix_only=False, **kwargs) -> dict:
    scores = None if matrix_only else frozen
    return json.loads(to_json(combine_candidates(sources, scores, query, **kwargs)))


@pytest.mark.parametrize(
    "query",
    [
        "rheumatoid arthritis",  # a normal table, with shared, one-model and control rows
        "alzheimer disease",  # a merged PrimeKG node
        "RA",  # ambiguous: choices, no table
        "rheumatoid arthritiss",  # a close name: choices, not a guess
        "zzzz",  # unresolved
        UNFROZEN,  # no model scores it: a finished job whose table says not_covered
    ],
)
def test_the_served_table_equals_the_local_one(real, sources, frozen, query):
    assert served(real, query=query) == local(sources, frozen, query)


def test_the_options_reach_the_reference_function(real, sources, frozen):
    q = "rheumatoid arthritis"
    assert served(real, query=q, variant="raw") == local(sources, frozen, q, variant="raw")
    assert served(real, query=q, top_k=2) == local(sources, frozen, q, top_k=2)
    assert len(served(real, query=q, top_k=2)["candidates"]) == 2
    only = served(real, query=q, matrix_only=True)
    assert only == local(sources, frozen, q, matrix_only=True)
    assert only["txgnn"]["status"] == "not_run"


def test_a_disease_no_model_scores_is_done_not_failed(real):
    result = served(real, query=UNFROZEN)
    assert result["status"] == "not_covered"


def test_a_missing_data_file_is_a_failed_job_not_a_dead_service(live, monkeypatch):
    def missing():
        raise FileNotFoundError("no matrix.duckdb here")

    monkeypatch.setattr(serve.LocalSources, "open_local", classmethod(lambda cls: missing()))
    monkeypatch.setattr(serve, "load_frozen_scores", lambda: None)
    base = live(serve.run_local)
    job_id = requests.post(f"{base}/submit", json={"query": "rheumatoid arthritis"}).json()[
        "job_id"
    ]
    failed = poll(base, job_id)
    assert failed["state"] == "failed" and failed["error"]["kind"] == "FileNotFoundError"
    # and the service still answers
    assert requests.get(f"{base}/status/nope").status_code == 404
