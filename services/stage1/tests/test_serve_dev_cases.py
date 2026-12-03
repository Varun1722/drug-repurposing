"""003c on the real pinned data, over a live HTTP port. Skipped when the data is not on this machine.

For each development case the table the service returns is compared, whole, with the one
`combine_candidates` returns in this process on the same data. That is the slice's contract: the
service adds a queue, not a number.
"""

import json
import socket
import threading
import time

import pytest
import requests
import uvicorn

from stage1.candidates import DRUG_PARQUET, LocalSources
from stage1.combine import combine_candidates, to_json
from stage1.crosswalk import DEFAULT_NODES
from stage1.disease_lookup import DEFAULT_PARQUET
from stage1.paths import DB, RAW, TXGNN_OUT
from stage1.serve import CandidateJobs, create_app
from stage1.txgnn_scores import SMOKE_REPORT, load_frozen_scores

pytestmark = pytest.mark.skipif(
    not all(
        p.exists()
        for p in (
            DB / "matrix.duckdb",
            DRUG_PARQUET,
            DEFAULT_PARQUET,
            DEFAULT_NODES,
            TXGNN_OUT / SMOKE_REPORT,
            RAW / "matrix_manifest.json",
        )
    ),
    reason="MATRIX store, reference data or the saved TxGNN scores are not on this machine",
)


@pytest.fixture(scope="module")
def base():
    jobs = CandidateJobs()
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    server = uvicorn.Server(uvicorn.Config(create_app(jobs), log_level="warning"))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.01)
    yield f"http://127.0.0.1:{sock.getsockname()[1]}"
    server.should_exit = True
    thread.join(5)
    jobs.shutdown()


@pytest.fixture(scope="module")
def sources():
    return LocalSources.open_local()


@pytest.fixture(scope="module")
def scores():
    return load_frozen_scores()


def served(base: str, **body) -> dict:
    job_id = requests.post(f"{base}/submit", json=body, timeout=10).json()["job_id"]
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        status = requests.get(f"{base}/status/{job_id}", timeout=10).json()
        if status["state"] in ("done", "failed"):
            assert status["state"] == "done", status
            return status["result"]
        time.sleep(0.2)
    raise AssertionError("the job never finished")


@pytest.mark.parametrize(
    "query",
    [
        "rheumatoid arthritis",  # the walkthrough case: shared, one-model and control rows
        "parkinson disease",  # a merged PrimeKG node
        "idiopathic pulmonary fibrosis",  # inside MATRIX's filter, no scores: not_covered
        "RA",  # ambiguous: choices, no table
        "zzzz",  # unresolved
    ],
)
def test_the_served_table_is_the_local_table(base, sources, scores, query):
    local = json.loads(to_json(combine_candidates(sources, scores, query)))
    assert served(base, query=query) == local


def test_the_walkthrough_table_has_the_numbers_003b_recorded(base):
    result = served(base, query="rheumatoid arthritis")
    assert result["status"] == "ok" and result["disease"]["mondo_id"] == "MONDO:0008383"
    assert result["coverage"]["candidates"]["total"] == 1774
    assert result["coverage"]["known_controls"]["total"] == 62
    assert len(result["candidates"]) == 100 and len(result["known_controls"]) == 62
    assert result["txgnn"]["status"] == "ok"
    assert result["txgnn"]["source"]["checkpoint_status"] == "exploratory"
    assert result["matrix"]["snapshot_id"].startswith("d6b121bf")


def test_matrix_only_and_top_k_reach_the_reference_function(base, sources):
    local = json.loads(
        to_json(combine_candidates(sources, None, "rheumatoid arthritis", top_k=7, variant="raw"))
    )
    result = served(base, query="rheumatoid arthritis", top_k=7, variant="raw", matrix_only=True)
    assert result == local
    assert result["txgnn"]["status"] == "not_run" and len(result["candidates"]) == 7
