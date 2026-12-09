"""Serve stage 1 jobs over contract v1 (008s; the contract is in `stage1/job_contract.py`).

    GET  /v1/epoch                   ->  200 {contract_version, epoch}
    POST /v1/jobs                    {idempotency_key, epoch, kind, request}
                                     ->  202 job view + created: true, or 200 + created: false (replay)
    GET  /v1/jobs/{job_id}           ->  200 job view, or 404 {job_id, state: "unknown"}
    GET  /v1/artifacts/{artifact_id} ->  200 the result's exact bytes, header Stage1-Artifact-Sha256

Every call carries `Authorization: Bearer <token>` (a run-scoped HMAC token, `job_contract`) and
`Stage1-Contract-Version: 1`. Checks run in this order, each before the next and before any job, key
or artifact is touched: credential (401), version (400), body bytes (413), schema (422), the run
(403 for a key of another run; another run's job or artifact is the same 404 as an unknown one).

`kind` says which job it is: `candidates` (the table `combine_candidates` makes, 003b) or
`treatment_overlap` (007d). Both share one worker thread and one queue. A finished job's result is
an artifact: `json.dumps(result, sort_keys=True, separators=(",", ":"), ensure_ascii=False)` as UTF-8,
hashed when the job finishes and again before it is sent.

Two words are kept apart on purpose:
  - `state` is the job's: queued | running | done | failed.
  - the result's `status` is the science's: ok | choose | unresolved | not_covered.
A job is `failed` only when the call itself raised (`runner_error`) or its result is over
ARTIFACT_BYTES_MAX (`artifact_too_large`). The reply names the exception's class only; the message
(it may hold a local path or the query) goes with the traceback to this process's stderr.

The key table binds idempotency key -> (caller, contract version, request digest, job) for one epoch.
Jobs, keys and artifacts live in memory: a restart forgets them and draws a new epoch.

Run (loopback only; the key comes from `pnpm stage1:dev-key` in heisenberg/):
    uv run --env-file .env.local uvicorn stage1.serve:create_app_from_env --factory \\
        --host 127.0.0.1 --port 8001 --limit-concurrency 16 --timeout-keep-alive 5 --no-access-log
"""

import hashlib
import json
import logging
import os
import re
import threading
import time
import uuid
from collections import Counter, OrderedDict
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import FastAPI, Request
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse, Response
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    RootModel,
    StringConstraints,
    ValidationError,
)
from pydantic.json_schema import models_json_schema

from stage1.candidates import LocalSources
from stage1.combine import combine_candidates, to_json
from stage1.crosswalk import DEFAULT_NODES
from stage1.job_contract import (
    ARTIFACT_BYTES_MAX,
    CONTRACT_VERSION,
    HEX32,
    INVALID_FIELDS_MAX,
    KIND_STEPS,
    REQUEST_BYTES_MAX,
    RESULT_VERSIONS,
    RUN_JOBS_MAX,
    SUPPORTED_CONTRACT_VERSIONS,
    Claims,
    EpochReply,
    InvalidRequest,
    InvariantError,
    JobView,
    KeyEntry,
    Rejection,
    SubmittedJob,
    UnknownJob,
    UnsupportedVersion,
    canonical_json_bytes,
    check_keyring,
    check_token,
    load_keyring,
    request_digest,
)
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

MAX_TOP_K = 1000  # the table is about 160 KB at top_k 100 and grows with this
MAX_QUEUED = 50  # queued and running jobs; past this a submit is refused, not buffered
MAX_KEPT = 50  # finished jobs kept for polling (a top_k=1000 artifact is ~4 MB in memory)
KEYS_MAX = 1000  # keys per epoch; at this size the table rotates (new epoch, jobs kept)
WORKER_THREADS = 1  # each job opens DuckDB and the score files: one at a time bounds memory
EPOCH_CHARS_MAX = 64  # an epoch is 32 hex characters; anything longer is not one of ours
QUERY_CHARS_MAX = 200  # a disease name, synonym or MONDO id
EXCEPTION_NAME = re.compile(r"[A-Za-z0-9_]{1,64}")
VERSION_HEADER = "stage1-contract-version"
SHA256_HEADER = "Stage1-Artifact-Sha256"


def _trimmed(value: str) -> str:
    # No normalisation: both sides hash the request as sent, so an untrimmed query is refused.
    if value != value.strip():
        raise ValueError("not trimmed")
    return value


# No blank query and no control characters (NUL, newlines): a disease name has none.
Query = Annotated[
    str,
    StringConstraints(min_length=1, max_length=QUERY_CHARS_MAX, pattern=r"^[^\x00-\x1f\x7f]+$"),
    AfterValidator(_trimmed),
]


class CandidateRequest(BaseModel):
    """What a client may ask for: every field required (no defaults, so both sides hash the same
    bytes), unknown fields refused, types strict (`true` is not a `top_k`, `"5"` is not a number)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    query: Query
    variant: Literal["transformed", "raw"]
    top_k: Annotated[int, Field(ge=0, le=MAX_TOP_K)]
    matrix_only: bool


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


def _key_pattern(step: str) -> str:
    uuid_hex = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    return rf"^{uuid_hex}:{step}:[1-9][0-9]{{0,5}}$"


Epoch = Annotated[str, StringConstraints(min_length=1, max_length=EPOCH_CHARS_MAX)]


class CandidatesSubmit(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    idempotency_key: Annotated[str, StringConstraints(pattern=_key_pattern("stage1_candidates"))]
    epoch: Epoch
    kind: Literal["candidates"]
    request: CandidateRequest


class TreatmentOverlapSubmit(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    idempotency_key: Annotated[
        str, StringConstraints(pattern=_key_pattern("stage1_treatment_overlap"))
    ]
    epoch: Epoch
    kind: Literal["treatment_overlap"]
    request: TreatmentOverlapRequest


class SubmitBody(
    RootModel[Annotated[CandidatesSubmit | TreatmentOverlapSubmit, Field(discriminator="kind")]]
):
    """`POST /v1/jobs`: the request's shape follows `kind`, and the key's step must be the kind's."""


# Field names a 422 may show; any other path segment is input (an unknown key) and is shown as `*`.
_FIELD_NAMES = frozenset(
    name
    for model in (
        CandidatesSubmit,
        TreatmentOverlapSubmit,
        CandidateRequest,
        TreatmentOverlapRequest,
    )
    for name in model.model_fields
)


def field_paths(errors: list[Any]) -> list[str]:
    """Dotted paths of the fields that failed, never an input value, at most INVALID_FIELDS_MAX."""
    paths: list[str] = []
    for error in errors:
        if error["type"] in ("union_tag_invalid", "union_tag_not_found"):
            path = "kind"
        else:
            loc = list(error["loc"])
            if loc and loc[0] in KIND_STEPS:  # the union's tag, not a field
                loc = loc[1:]
            path = ".".join(p if p in _FIELD_NAMES else "*" for p in map(str, loc))
        if path and path not in paths:
            paths.append(path)
    return paths[:INVALID_FIELDS_MAX]


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _exception_name(exc: BaseException) -> str:
    name = type(exc).__name__
    return name if EXCEPTION_NAME.fullmatch(name) else "Exception"


class ArtifactTooLarge(Exception):
    """A finished result over ARTIFACT_BYTES_MAX: the job fails instead of keeping it."""


@dataclass
class Job:
    job_id: str
    kind: Literal["candidates", "treatment_overlap"]
    run_id: str
    idempotency_key: str
    epoch: str
    request_sha256: str
    request: CandidateRequest | TreatmentOverlapRequest
    state: str = "queued"
    submitted_at: str = field(default_factory=_now)
    started_at: str | None = None
    finished_at: str | None = None
    artifact_id: str | None = None
    artifact_sha256: str | None = None
    artifact_size: int | None = None
    error: dict | None = None

    def view(self) -> dict:
        artifact = None
        if self.state == "done":
            if (
                self.artifact_id is None
                or self.artifact_sha256 is None
                or self.artifact_size is None
            ):
                raise InvariantError(f"job {self.job_id} is done without an artifact")
            artifact = {
                "artifact_id": self.artifact_id,
                "result_version": RESULT_VERSIONS[self.kind],
                "sha256": self.artifact_sha256,
                "bytes": self.artifact_size,
            }
        if (self.state == "failed") != (self.error is not None):
            raise InvariantError(f"job {self.job_id}: failed iff error")
        return {
            "contract_version": CONTRACT_VERSION,
            "job_id": self.job_id,
            "kind": self.kind,
            "run_id": self.run_id,
            "idempotency_key": self.idempotency_key,
            "epoch": self.epoch,
            "request_sha256": self.request_sha256,
            "state": self.state,
            "submitted_at": self.submitted_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "artifact": artifact,
            "error": self.error,
        }


@dataclass(frozen=True)
class Binding:
    """What a key answers to in its epoch: only the same caller, version and digest get its job."""

    caller: str
    version: int
    digest: str
    job: Job  # kept even after eviction, so a replay still gets its own job id, never a second job


SubmitCode = Literal[
    "created", "replayed", "epoch_changed", "key_conflict", "run_jobs_max", "queue_full"
]


class CandidateJobs:
    """One worker thread runs the jobs; jobs, keys and run counts change only under one lock."""

    def __init__(
        self,
        runner: Callable[[CandidateRequest], dict] = run_local,
        overlap_runner: Callable[[TreatmentOverlapRequest], dict] = run_overlap_local,
        *,
        max_queued: int = MAX_QUEUED,
        max_kept: int = MAX_KEPT,
        keys_max: int = KEYS_MAX,
        run_jobs_max: int = RUN_JOBS_MAX,
        artifacts: dict[str, bytes] | None = None,
    ) -> None:
        self._runners: dict[str, Callable[[Any], dict]] = {
            "candidates": runner,
            "treatment_overlap": overlap_runner,
        }
        self._max_queued = max_queued
        self._max_kept = max_kept
        self._keys_max = keys_max
        self._run_jobs_max = run_jobs_max
        self._pool = ThreadPoolExecutor(max_workers=WORKER_THREADS, thread_name_prefix="stage1-job")
        self._lock = threading.Lock()
        self._jobs: OrderedDict[str, Job] = OrderedDict()  # insertion order = submit order
        # artifact id -> its bytes; the sha256 recorded at finish stays on the job, so a changed entry
        # is caught when it is served. An entry leaves with its job.
        self._artifacts: dict[str, bytes] = {} if artifacts is None else artifacts
        self._keys: dict[str, Binding] = {}
        self._run_keys: Counter[str] = Counter()  # keys per run in this epoch
        self._epoch = uuid.uuid4().hex

    @property
    def epoch(self) -> str:
        with self._lock:
            return self._epoch

    def submit(
        self, *, caller: str, version: int, body: CandidatesSubmit | TreatmentOverlapSubmit
    ) -> tuple[SubmitCode, dict | None]:
        """The submit decision and, for `created` or `replayed`, the job view."""
        digest = request_digest(body.kind, body.request.model_dump())
        key = body.idempotency_key
        run_id = key.split(":", 1)[0]
        with self._lock:
            if body.epoch != self._epoch:
                return "epoch_changed", None
            binding = self._keys.get(key)
            if binding is not None:
                if (binding.caller, binding.version, binding.digest) == (caller, version, digest):
                    return "replayed", binding.job.view()
                return "key_conflict", None
            if self._run_keys[run_id] >= self._run_jobs_max:
                return "run_jobs_max", None
            if (
                sum(j.state in ("queued", "running") for j in self._jobs.values())
                >= self._max_queued
            ):
                return "queue_full", None
            job = Job(
                job_id=uuid.uuid4().hex,
                kind=body.kind,
                run_id=run_id,
                idempotency_key=key,
                epoch=self._epoch,
                request_sha256=digest,
                request=body.request,
            )
            # Before any state changes: a shut-down pool raises here and leaves nothing behind.
            self._pool.submit(self._run, job)
            self._jobs[job.job_id] = job
            self._keys[key] = Binding(caller=caller, version=version, digest=digest, job=job)
            self._run_keys[run_id] += 1
            self._forget_old()
            if len(self._keys) >= self._keys_max:
                self._epoch = uuid.uuid4().hex  # the key table is full: new epoch, jobs kept
                self._keys.clear()
                self._run_keys.clear()
            return "created", job.view()

    def get(self, job_id: str, run_id: str) -> dict | None:
        """The job's view, or None when unknown, evicted or another run's (the caller cannot tell)."""
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None or job.run_id != run_id:
                return None
            return job.view()

    def artifact(self, artifact_id: str, run_id: str) -> tuple[bytes, str] | None:
        """The artifact's bytes and the sha256 recorded when its job finished, or None as `get`."""
        with self._lock:
            # At most MAX_KEPT + MAX_QUEUED jobs: a scan, so no second index can outlive an eviction.
            job = next((j for j in self._jobs.values() if j.artifact_id == artifact_id), None)
            data = self._artifacts.get(artifact_id)
            if job is None or data is None or job.run_id != run_id:
                return None
            if job.artifact_sha256 is None:
                raise InvariantError(f"job {job.job_id}: a kept artifact without its sha256")
            return data, job.artifact_sha256

    def _forget_old(self) -> None:
        finished = [j for j in self._jobs.values() if j.state in ("done", "failed")]
        for job in finished[: max(0, len(finished) - self._max_kept)]:
            del self._jobs[job.job_id]
            if job.artifact_id is not None:
                self._artifacts.pop(job.artifact_id, None)

    def _run(self, job: Job) -> None:
        with self._lock:
            job.state, job.started_at = "running", _now()
        try:
            data = canonical_json_bytes(self._runners[job.kind](job.request))
            if len(data) > ARTIFACT_BYTES_MAX:
                raise ArtifactTooLarge
        except ArtifactTooLarge as exc:
            log.error("stage1 job reason=artifact_too_large job=%s", job.job_id)
            outcome: dict = {
                "state": "failed",
                "error": {"code": "artifact_too_large", "exception": _exception_name(exc)},
            }
        except BaseException as exc:  # even a SystemExit from a library: never a job stuck running
            # The full traceback, message included, stays in this process's stderr under the job id.
            log.exception(
                "stage1 job reason=runner_error job=%s exception=%s",
                job.job_id,
                _exception_name(exc),
            )
            outcome = {
                "state": "failed",
                "error": {"code": "runner_error", "exception": _exception_name(exc)},
            }
        else:
            outcome = {
                "state": "done",
                "artifact_id": uuid.uuid4().hex,
                "artifact_sha256": hashlib.sha256(data).hexdigest(),
                "artifact_size": len(data),
            }
            log.info("stage1 job reason=done kind=%s job=%s", job.kind, job.job_id)
        with self._lock:
            for name, value in outcome.items():
                setattr(job, name, value)
            job.finished_at = _now()
            if job.artifact_id is not None:
                self._artifacts[job.artifact_id] = data
            # Here as well as at submit: finished artifacts never exceed MAX_KEPT between submits.
            self._forget_old()

    def shutdown(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)


def _reject(status: int, code: str, **extra: object) -> JSONResponse:
    log.warning("stage1 reject reason=%s", code)
    return JSONResponse(
        status_code=status, content={"contract_version": CONTRACT_VERSION, "error": code, **extra}
    )


async def _read_body(request: Request) -> bytes | None:
    """The body, or None past REQUEST_BYTES_MAX: by Content-Length before reading, else while counting."""
    length = request.headers.get("content-length")
    if length is not None and (not length.isdigit() or int(length) > REQUEST_BYTES_MAX):
        return None
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > REQUEST_BYTES_MAX:
            return None
    return bytes(body)


@dataclass(frozen=True)
class Caller:
    claims: Claims
    version: int


_AUTH_PARAMETERS = [
    {"name": "Authorization", "in": "header", "required": True, "schema": {"type": "string"}},
    {
        "name": "Stage1-Contract-Version",
        "in": "header",
        "required": True,
        "schema": {"type": "string"},
    },
]
_GUARD_RESPONSES: dict[int | str, dict[str, Any]] = {
    400: {"model": UnsupportedVersion, "description": "unsupported_version"},
    401: {
        "model": Rejection,
        "description": "credential_missing | credential_invalid | credential_expired",
    },
}
_SUBMIT_STATUSES = {
    "epoch_changed": 409,
    "key_conflict": 409,
    "run_jobs_max": 429,
    "queue_full": 503,
}


def _path_parameter(name: str) -> dict:
    return {"name": name, "in": "path", "required": True, "schema": {"type": "string"}}


class _Routes:
    """The four handlers. Each takes the raw request, so the credential, version and size checks
    run before any body is read or parsed."""

    def __init__(
        self,
        jobs: CandidateJobs,
        keys: dict[str, KeyEntry],
        clock: Callable[[], float],
        supported_versions: tuple[int, ...],
    ) -> None:
        self._jobs = jobs
        self._keys = keys
        self._clock = clock
        self._supported = supported_versions
        self._versions = {str(v): v for v in supported_versions}

    def _admit(self, request: Request) -> Caller | JSONResponse:
        claims = check_token(request.headers.getlist("authorization"), self._keys, self._clock())
        if isinstance(claims, str):
            return _reject(401, claims)
        given = request.headers.getlist(VERSION_HEADER)
        if len(given) != 1 or given[0] not in self._versions:
            return _reject(400, "unsupported_version", supported=list(self._supported))
        return Caller(claims=claims, version=self._versions[given[0]])

    async def epoch(self, request: Request) -> Response:
        caller = self._admit(request)
        if isinstance(caller, Response):
            return caller
        return JSONResponse({"contract_version": CONTRACT_VERSION, "epoch": self._jobs.epoch})

    async def submit(self, request: Request) -> Response:
        caller = self._admit(request)
        if isinstance(caller, Response):
            return caller
        raw = await _read_body(request)
        if raw is None:
            return _reject(413, "request_too_large")
        try:
            body = SubmitBody.model_validate_json(raw).root
        except ValidationError as err:
            return _reject(422, "invalid_request", fields=field_paths(err.errors()))
        if body.idempotency_key.split(":", 1)[0] != caller.claims.run:
            return _reject(403, "key_run_mismatch")
        code, view = self._jobs.submit(
            caller=caller.claims.caller, version=caller.version, body=body
        )
        if code in _SUBMIT_STATUSES:
            return _reject(_SUBMIT_STATUSES[code], code)
        if view is None:
            raise InvariantError(f"submit {code} without a job view")
        log.info("stage1 job reason=%s kind=%s job=%s", code, body.kind, view["job_id"])
        created = code == "created"
        return JSONResponse(
            status_code=202 if created else 200, content={**view, "created": created}
        )

    async def job(self, request: Request) -> Response:
        caller = self._admit(request)
        if isinstance(caller, Response):
            return caller
        job_id = request.path_params["job_id"]
        view = self._jobs.get(job_id, caller.claims.run) if HEX32.fullmatch(job_id) else None
        if view is None:
            log.warning("stage1 reject reason=unknown_job")
            return JSONResponse(status_code=404, content={"job_id": job_id, "state": "unknown"})
        return JSONResponse(view)

    async def artifact(self, request: Request) -> Response:
        caller = self._admit(request)
        if isinstance(caller, Response):
            return caller
        artifact_id = request.path_params["artifact_id"]
        found = None
        if HEX32.fullmatch(artifact_id):
            found = self._jobs.artifact(artifact_id, caller.claims.run)
        if found is None:
            return _reject(404, "unknown_artifact")
        data, sha256 = found
        if hashlib.sha256(data).hexdigest() != sha256:
            return _reject(500, "artifact_corrupt")
        return Response(
            content=data, media_type="application/json", headers={SHA256_HEADER: sha256}
        )


def _add_routes(app: FastAPI, routes: _Routes) -> None:
    app.add_api_route(
        "/v1/epoch",
        routes.epoch,
        methods=["GET"],
        responses={200: {"model": EpochReply}, **_GUARD_RESPONSES},
        openapi_extra={"parameters": _AUTH_PARAMETERS},
    )
    app.add_api_route(
        "/v1/jobs",
        routes.submit,
        methods=["POST"],
        status_code=202,
        responses={
            200: {"model": SubmittedJob, "description": "replay: the key's own job, created false"},
            202: {"model": SubmittedJob, "description": "a new job, created true"},
            **_GUARD_RESPONSES,
            403: {"model": Rejection, "description": "key_run_mismatch"},
            409: {"model": Rejection, "description": "epoch_changed | key_conflict"},
            413: {"model": Rejection, "description": "request_too_large"},
            422: {"model": InvalidRequest, "description": "invalid_request"},
            429: {"model": Rejection, "description": "run_jobs_max"},
            503: {"model": Rejection, "description": "queue_full"},
        },
        openapi_extra={
            "parameters": _AUTH_PARAMETERS,
            "requestBody": {
                "required": True,
                "content": {
                    "application/json": {"schema": {"$ref": "#/components/schemas/SubmitBody"}}
                },
            },
        },
    )
    app.add_api_route(
        "/v1/jobs/{job_id}",
        routes.job,
        methods=["GET"],
        responses={
            200: {"model": JobView},
            **_GUARD_RESPONSES,
            404: {"model": UnknownJob, "description": "unknown, evicted, or another run's job"},
        },
        openapi_extra={"parameters": [*_AUTH_PARAMETERS, _path_parameter("job_id")]},
    )
    app.add_api_route(
        "/v1/artifacts/{artifact_id}",
        routes.artifact,
        methods=["GET"],
        responses={
            200: {
                "description": "the result's exact bytes",
                "content": {"application/json": {"schema": {}}},
                "headers": {SHA256_HEADER: {"schema": {"type": "string"}}},
            },
            **_GUARD_RESPONSES,
            404: {"model": Rejection, "description": "unknown_artifact"},
            500: {"model": Rejection, "description": "artifact_corrupt"},
        },
        openapi_extra={"parameters": [*_AUTH_PARAMETERS, _path_parameter("artifact_id")]},
    )


def _install_openapi(app: FastAPI) -> None:
    """The handlers read the raw request, so the submit body's schema is published here, next to
    the reply models FastAPI already lists."""

    def build() -> dict[str, Any]:
        if app.openapi_schema is None:
            doc = get_openapi(title=app.title, version=app.version, routes=app.routes)
            _, defs = models_json_schema(
                [(SubmitBody, "validation")], ref_template="#/components/schemas/{model}"
            )
            doc.setdefault("components", {}).setdefault("schemas", {}).update(defs["$defs"])
            app.openapi_schema = doc
        return app.openapi_schema

    app.openapi = build  # type: ignore[method-assign]


def create_app(
    jobs: CandidateJobs | None = None,
    *,
    keyring: Sequence[KeyEntry],
    clock: Callable[[], float] = time.time,
    supported_versions: tuple[int, ...] = SUPPORTED_CONTRACT_VERSIONS,
) -> FastAPI:
    keys = check_keyring(keyring)  # raises on an empty keyring: never an open service
    app = FastAPI(
        title="Heisenberg stage 1 jobs",
        version=str(CONTRACT_VERSION),
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    _add_routes(app, _Routes(jobs or CandidateJobs(), keys, clock, supported_versions))
    _install_openapi(app)
    return app


def create_app_from_env() -> FastAPI:
    """uvicorn's factory: the keyring from STAGE1_JOB_KEYS; refuses to start without one."""
    value = os.environ.get("STAGE1_JOB_KEYS", "")
    if not value:
        raise ValueError("STAGE1_JOB_KEYS is not set: run `pnpm stage1:dev-key` in heisenberg/")
    return create_app(keyring=load_keyring(value))
