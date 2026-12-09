"""003c, 008s on the real pinned data, over a live HTTP port and contract v1. Skipped when the data is not on
this machine.

For each development case the artifact the service returns is compared, whole, with the table
`combine_candidates` returns in this process on the same data. That is the slice's contract: the service adds a
queue, not a number. Tokens are minted with test_serve.py's contract-side `mint` against the real clock.
"""

import hashlib
import json
import socket
import threading
import time
import uuid

import pytest
import requests
import uvicorn
from test_serve import KEY, mint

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
    config = uvicorn.Config(create_app(jobs, keyring=(KEY,)), log_level="warning", access_log=False)
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.01)
    yield f"http://127.0.0.1:{sock.getsockname()[1]}"
    server.should_exit = True
    thread.join(5)
    if hasattr(jobs, "shutdown"):
        jobs.shutdown()


@pytest.fixture(scope="module")
def sources():
    return LocalSources.open_local()


@pytest.fixture(scope="module")
def scores():
    return load_frozen_scores()


def call(base: str, run: str, method: str, path: str, **kwargs):
    headers = {
        "Authorization": f"Bearer {mint(KEY, run, int(time.time()))}",
        "Stage1-Contract-Version": "1",
    }
    return requests.request(method, base + path, headers=headers, timeout=10, **kwargs)


def served(base: str, query, variant="transformed", top_k=100, matrix_only=False) -> dict:
    run = str(uuid.uuid4())
    epoch = call(base, run, "GET", "/v1/epoch").json()["epoch"]
    body = {
        "idempotency_key": f"{run}:stage1_candidates:1",
        "epoch": epoch,
        "kind": "candidates",
        "request": {"query": query, "variant": variant, "top_k": top_k, "matrix_only": matrix_only},
    }
    job_id = call(base, run, "POST", "/v1/jobs", json=body).json()["job_id"]
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        view = call(base, run, "GET", f"/v1/jobs/{job_id}").json()
        if view["state"] in ("done", "failed"):
            assert view["state"] == "done", view
            reply = call(base, run, "GET", f"/v1/artifacts/{view['artifact']['artifact_id']}")
            assert hashlib.sha256(reply.content).hexdigest() == view["artifact"]["sha256"]
            return json.loads(reply.content)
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
    local = json.loads(
        to_json(combine_candidates(sources, scores, query, top_k=100, variant="transformed"))
    )
    assert served(base, query) == local


def test_the_walkthrough_table_has_the_numbers_003b_recorded(base):
    result = served(base, "rheumatoid arthritis")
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
    result = served(base, "rheumatoid arthritis", top_k=7, variant="raw", matrix_only=True)
    assert result == local
    assert result["txgnn"]["status"] == "not_run" and len(result["candidates"]) == 7
