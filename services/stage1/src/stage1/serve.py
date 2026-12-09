"""Serve the candidate table over HTTP with an async submit/poll contract (003c).

    POST /submit                    {query, variant?, top_k?, matrix_only?}  ->  202 {job_id, state}
    POST /submit/treatment-overlap  {query, top_k}                           ->  202 {job_id, state}
    GET  /status/{job_id}           ->  {job_id, kind, state, ..., result | error}

`kind` says which job it is: `candidates` (the table) or `treatment_overlap` (007d's separate
retrieval source, `treatment_overlap.treatment_overlap`). Both share one worker and one queue.

`combine_candidates` (003b) stays the scientific reference: a finished candidates job's `result` is
exactly `json.loads(to_json(combine_candidates(...)))`, nothing added, dropped or rounded. This
module only queues the call and reports on it.

Two different words are kept apart on purpose:
  - `state` is the job's: queued | running | done | failed (and `unknown` for an id never issued).
  - `result.status` is the science's: ok | choose | unresolved | not_covered. A disease nobody
    scores is a finished job (`done`) whose table says `not_covered`, not a failed job.
A job is `failed` only when the call itself raised (a missing or changed data file, a score file
whose hash no longer matches). Its `error` says what raised; nothing partial is returned.

Jobs live in memory: a restart forgets them, and polling an old id then answers `unknown`.
The service is unauthenticated, like the docking job API, and binds to loopback by default. Put
auth in front of it before it leaves the machine.

Run: uv run uvicorn stage1.serve:app --host 127.0.0.1 --port 8001
"""

import hashlib
import json
import logging
import threading
import uuid
from collections import OrderedDict
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from stage1.candidates import LocalSources
from stage1.combine import combine_candidates, to_json
from stage1.crosswalk import DEFAULT_NODES
from stage1.paths import RAW
from stage1.treatment_overlap import (
    KNOWLEDGE_QUERY_S_MAX,
    TOP_K_MAX,
    configure_duckdb,
    load_knowledge_bounded,
    treatment_overlap,
)
from stage1.treatment_overlap import to_json as overlap_to_json
from stage1.txgnn_scores import load_frozen_scores

log = logging.getLogger("stage1.serve")

MAX_TOP_K = 1000  # the table is about 160 KB at the default of 100 and grows with this
MAX_QUEUED = 50  # queued and running jobs; past this a submit is refused, not buffered
MAX_KEPT = 50  # finished jobs kept for polling (a top_k=1000 table is ~4 MB in memory)

# No blank query and no control characters (NUL, newlines): a disease name has none.
Query = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\x00-\x1f\x7f]+$"
    ),
]


class CandidateRequest(BaseModel):
    """What a client may ask for. Unknown fields are refused so a typo is not silently ignored,
    and types are strict: `true` is not a `top_k`, and `"5"` is not a number."""

    model_config = ConfigDict(extra="forbid", strict=True)

    query: Query
    variant: Literal["transformed", "raw"] = "transformed"
    top_k: Annotated[int, Field(ge=0, le=MAX_TOP_K)] = 100
    matrix_only: bool = False


def run_local(request: CandidateRequest) -> dict:
    """The reference call, unchanged: open the pinned data, run `combine_candidates`, as JSON."""
    scores = None if request.matrix_only else load_frozen_scores()
    result = combine_candidates(
        LocalSources.open_local(),
        scores,
        request.query,
        variant=request.variant,
        top_k=request.top_k,
    )
    return json.loads(to_json(result))


class TreatmentOverlapRequest(BaseModel):
    """007d: known-treatment overlap for one disease. `top_k` has no default: it changes the result."""

    model_config = ConfigDict(extra="forbid", strict=True)

    query: Query
    top_k: Annotated[int, Field(ge=0, le=TOP_K_MAX)]


def run_overlap_local(request: TreatmentOverlapRequest) -> dict:
    """Open the pinned data with bounded DuckDB, rank by known-treatment overlap, as JSON."""
    sources = LocalSources.open_local()
    try:
        configure_duckdb(sources.store.con)
        known = load_knowledge_bounded(sources, timeout_s=KNOWLEDGE_QUERY_S_MAX)
        manifest = json.loads((RAW / "matrix_manifest.json").read_text(encoding="utf-8"))
        result = treatment_overlap(
            sources,
            known,
            request.query,
            top_k=request.top_k,
            nodes_sha256=hashlib.sha256(DEFAULT_NODES.read_bytes()).hexdigest(),
            matrix_last_modified=manifest["last_modified"],
        )
    finally:
        sources.store.close()
    return json.loads(overlap_to_json(result))


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


@dataclass
class Job:
    job_id: str
    kind: Literal["candidates", "treatment_overlap"]
    request: CandidateRequest | TreatmentOverlapRequest
    state: str = "queued"
    submitted_at: str = field(default_factory=_now)
    started_at: str | None = None
    finished_at: str | None = None
    result: dict | None = None
    error: dict | None = None

    def view(self) -> dict:
        return {
            "job_id": self.job_id,
            "kind": self.kind,
            "state": self.state,
            "submitted_at": self.submitted_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "request": self.request.model_dump(),
            "result": self.result,
            "error": self.error,
        }


class QueueFull(Exception):
    pass


class CandidateJobs:
    """Runs one job at a time (each opens DuckDB and the score files), and remembers the results."""

    def __init__(
        self,
        runner: Callable[[CandidateRequest], dict] = run_local,
        overlap_runner: Callable[[TreatmentOverlapRequest], dict] = run_overlap_local,
    ) -> None:
        self._runners = {"candidates": runner, "treatment_overlap": overlap_runner}
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stage1-job")
        self._jobs: OrderedDict[str, Job] = OrderedDict()
        self._lock = threading.Lock()

    def submit(self, request: CandidateRequest | TreatmentOverlapRequest) -> Job:
        if isinstance(request, TreatmentOverlapRequest):
            kind = "treatment_overlap"
        else:
            kind = "candidates"
        with self._lock:
            if sum(j.state in ("queued", "running") for j in self._jobs.values()) >= MAX_QUEUED:
                raise QueueFull
            job = Job(job_id=uuid.uuid4().hex, kind=kind, request=request)
            self._jobs[job.job_id] = job
            self._forget_old()
        try:
            self._pool.submit(self._run, job)
        except BaseException:  # the pool is shut down: do not leave a job queued forever
            with self._lock:
                self._jobs.pop(job.job_id, None)
            raise
        return job

    def get(self, job_id: str) -> dict | None:
        with self._lock:
            job = self._jobs.get(job_id)
            return job.view() if job else None

    def _forget_old(self) -> None:
        finished = [i for i, j in self._jobs.items() if j.state in ("done", "failed")]
        for job_id in finished[: max(0, len(finished) - MAX_KEPT)]:
            del self._jobs[job_id]

    def _run(self, job: Job) -> None:
        with self._lock:
            job.state, job.started_at = "running", _now()
        try:
            result = self._runners[job.kind](job.request)
        except BaseException as exc:  # even a SystemExit from a library: never a job stuck running
            log.exception("job %s failed", job.job_id)
            outcome = {
                "state": "failed",
                "error": {"kind": type(exc).__name__, "message": str(exc)},
            }
        else:
            outcome = {"state": "done", "result": result}
        with self._lock:
            for name, value in outcome.items():
                setattr(job, name, value)
            job.finished_at = _now()

    def shutdown(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)


def create_app(jobs: CandidateJobs | None = None) -> FastAPI:
    jobs = jobs or CandidateJobs()
    app = FastAPI(title="Heisenberg stage 1 candidate service")

    def queue(request: CandidateRequest | TreatmentOverlapRequest) -> dict:
        try:
            job = jobs.submit(request)
        except QueueFull as err:
            raise HTTPException(
                status_code=503, detail="too many jobs queued; try again later"
            ) from err
        # Always "queued": by now the worker may already have started it, but the caller polls.
        return {"job_id": job.job_id, "state": "queued"}

    @app.post("/submit", status_code=202)
    def submit(request: CandidateRequest) -> dict:
        return queue(request)

    @app.post("/submit/treatment-overlap", status_code=202)
    def submit_treatment_overlap(request: TreatmentOverlapRequest) -> dict:
        return queue(request)

    @app.get("/status/{job_id}")
    def status(job_id: str):
        view = jobs.get(job_id)
        if view is None:
            # Explicit, not just a bare 404: a restart forgets jobs, so this is a normal answer.
            return JSONResponse(status_code=404, content={"job_id": job_id, "state": "unknown"})
        return view

    return app


app = create_app()
