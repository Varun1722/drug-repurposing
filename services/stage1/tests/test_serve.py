"""008s: the stage 1 worker behind contract v1 (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008s).

Written from the contract and the shared interface by an independent author, without reading `serve.py` or
`job_contract.py`. Tokens are minted here from the contract text (`mint`), never with a helper of the code under
test. The app runs on a live 127.0.0.1 port (uvicorn, as `serve.py` is run) with stub runners that count their
calls, so a raw socket can send a lying Content-Length and `requests` a chunked body.

Each rejection asserts its status and exact body, that the runner was never called, and that the key table was
not touched: the same key then submits as new (202, created true) and its job is the runner's first call.
Every test also checks every log record (case 13) in the `worker` fixture's teardown.

The last section runs the real runner on the hand-built world of 003a and 004b and compares the served artifact
with `combine_candidates` called directly. The same comparison on the real pinned data is in
test_serve_dev_cases.py.
"""

import base64
import hashlib
import hmac
import http.client
import json
import logging
import re
import socket
import threading
import time
import uuid
from types import SimpleNamespace

import pytest
import requests
import uvicorn
from test_candidates import (
    world,  # noqa: F401  (a fixture; `sources` below asks for it)
)
from test_txgnn_coverage import UNFROZEN, frozen, sources  # noqa: F401  (fixtures)

from stage1 import serve
from stage1.combine import combine_candidates, to_json
from stage1 import job_contract
from stage1.job_contract import KeyEntry
from stage1.serve import CandidateJobs, CandidateRequest, TreatmentOverlapRequest, create_app

AUD = "heisenberg-stage1-jobs"
KEY = KeyEntry(kid="k1", caller="heisenberg", secret=bytes(range(32)))
KEY2 = KeyEntry(kid="k2", caller="second-caller", secret=bytes(range(64, 112)))
NOW = 1_800_000_000
LOG_RECORD = re.compile(
    r"^stage1 (reject|job) reason=[a-z_]+( kind=[a-z_]+)?( job=[0-9a-f]{32})?"
    r"( exception=[A-Za-z0-9_]{1,64})?$"
)
HEX32 = re.compile(r"^[0-9a-f]{32}$")
VIEW_KEYS = {
    "contract_version",
    "job_id",
    "kind",
    "run_id",
    "idempotency_key",
    "epoch",
    "request_sha256",
    "state",
    "submitted_at",
    "started_at",
    "finished_at",
    "artifact",
    "error",
}
CANDIDATES = {
    "query": "rheumatoid arthritis",
    "variant": "transformed",
    "top_k": 100,
    "matrix_only": False,
}
OVERLAP = {"query": "rheumatoid arthritis", "top_k": 10}
STEP = {"candidates": "stage1_candidates", "treatment_overlap": "stage1_treatment_overlap"}
ARTIFACT_BYTES_MAX = 8 * 1024 * 1024
DROP = object()


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def mint(key: KeyEntry, run: str, iat, lifetime=60, **patch) -> str:
    """A token as the contract defines it; `patch` replaces claims (DROP removes one)."""
    claims = {
        "aud": AUD,
        "iss": key.caller,
        "kid": key.kid,
        "run": run,
        "iat": iat,
        "exp": iat + lifetime,
    }
    for name, value in patch.items():
        if value is DROP:
            claims.pop(name)
        else:
            claims[name] = value
    body = b64url(json.dumps(claims).encode("utf-8"))
    return f"{body}.{b64url(hmac.new(key.secret, body.encode('ascii'), hashlib.sha256).digest())}"


def canonical(result) -> bytes:
    return json.dumps(
        result, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode("utf-8")


def new_run() -> str:
    return str(uuid.uuid4())


class Runner:
    """A stand-in runner. `hold` blocks it until released; `fail` makes it raise; `result` is what it returns."""

    def __init__(self, result=None, fail: BaseException | None = None, hold: bool = False):
        self.result = result
        self.fail = fail
        self.calls: list = []
        self.started = threading.Event()
        self.release = threading.Event()
        if not hold:
            self.release.set()

    def __call__(self, request):
        self.calls.append(request)
        self.started.set()
        if not self.release.wait(10):
            raise RuntimeError("the test never released the runner")
        if self.fail:
            raise self.fail
        if callable(self.result):
            return self.result(request)
        if self.result is not None:
            return self.result
        return {"status": "ok", "query": request.query}


class Worker:
    """The live app plus the test side of the wire: tokens, headers, submits and polls."""

    def __init__(self, base: str, jobs, runner: Runner, overlap: Runner, clock):
        self.base = base
        self.jobs = jobs
        self.runner = runner
        self.overlap = overlap
        self.clock = clock
        self.tokens: list[str] = []

    def runner_calls(self) -> int:
        return sum(len(r.calls) for r in (self.runner, self.overlap) if isinstance(r, Runner))

    def token(self, run: str, key: KeyEntry = KEY, **patch) -> str:
        token = mint(key, run, int(self.clock.now), **patch)
        self.tokens.append(token)
        return token

    def call(self, method, path, run=None, token=None, version="1", headers=None, **kwargs):
        sent = {}
        if token is None and run is not None:
            token = self.token(run)
        if token is not None:
            sent["Authorization"] = f"Bearer {token}"
        if version is not None:
            sent["Stage1-Contract-Version"] = version
        sent.update(headers or {})
        return requests.request(method, self.base + path, headers=sent, timeout=10, **kwargs)

    def epoch(self, run: str) -> str:
        reply = self.call("GET", "/v1/epoch", run)
        assert reply.status_code == 200, reply.text
        return reply.json()["epoch"]

    def body(self, run, kind="candidates", round=1, request=None, epoch=None) -> dict:
        if request is None:
            request = dict(CANDIDATES if kind == "candidates" else OVERLAP)
        return {
            "idempotency_key": f"{run}:{STEP[kind]}:{round}",
            "epoch": epoch if epoch is not None else self.epoch(run),
            "kind": kind,
            "request": request,
        }

    def submit(
        self, run, kind="candidates", round=1, request=None, epoch=None, key=KEY, version="1"
    ):
        body = self.body(run, kind, round, request, epoch)
        return self.call("POST", "/v1/jobs", token=self.token(run, key), version=version, json=body)

    def view(self, run: str, job_id: str):
        return self.call("GET", f"/v1/jobs/{job_id}", run)

    def wait(self, run: str, job_id: str, states=("done", "failed"), timeout: float = 10.0) -> dict:
        deadline = time.monotonic() + timeout
        body = None
        while time.monotonic() < deadline:
            reply = self.view(run, job_id)
            assert reply.status_code == 200, reply.text
            body = reply.json()
            if body["state"] in states:
                return body
            time.sleep(0.02)
        raise AssertionError(f"job {job_id} never reached {states}: {body}")

    def artifact(self, run: str, artifact_id: str):
        return self.call("GET", f"/v1/artifacts/{artifact_id}", run)

    def raw(self, method: str, path: str, headers, body: bytes = b"") -> tuple[int, bytes]:
        """One request on a raw connection: headers exactly as given (a lying Content-Length included);
        a list of pairs may repeat a header."""
        host, port = self.base.removeprefix("http://").split(":")
        conn = http.client.HTTPConnection(host, int(port), timeout=5)
        try:
            conn.putrequest(method, path, skip_accept_encoding=True)
            for name, value in headers.items() if isinstance(headers, dict) else headers:
                conn.putheader(name, value)
            conn.endheaders(body or None)
            reply = conn.getresponse()
            return reply.status, reply.read()
        finally:
            conn.close()


@pytest.fixture
def worker(caplog):
    """`start(...)` runs the app on a live local port and returns a Worker. Teardown checks every log record."""
    yield from workers(caplog)


def workers(caplog):
    """The `worker` fixture's body, shared with test_treatment_overlap_serve.py."""
    caplog.set_level(logging.DEBUG)
    started = []

    def start(
        runner=None, overlap=None, keyring=(KEY, KEY2), supported_versions=None, **jobs_kwargs
    ):
        runner = runner or Runner()
        overlap = overlap or Runner(
            {"schema_version": 1, "source": "treatment_overlap", "status": "ok"}
        )
        jobs = CandidateJobs(runner, overlap, **jobs_kwargs)
        clock = SimpleNamespace(now=float(NOW))
        app_kwargs = {"keyring": keyring, "clock": lambda: clock.now}
        if supported_versions is not None:
            app_kwargs["supported_versions"] = supported_versions
        app = create_app(jobs, **app_kwargs)
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        config = uvicorn.Config(
            app,
            log_level="warning",
            access_log=False,
            limit_concurrency=16,
            timeout_keep_alive=5,
        )
        server = uvicorn.Server(config)
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        while not server.started:
            time.sleep(0.01)
        w = Worker(f"http://127.0.0.1:{sock.getsockname()[1]}", jobs, runner, overlap, clock)
        started.append((server, thread, w))
        return w

    yield start
    for server, thread, w in started:
        for runner in (w.runner, w.overlap):
            if isinstance(runner, Runner):
                runner.release.set()
        server.should_exit = True
        thread.join(5)
        if hasattr(w.jobs, "shutdown"):
            w.jobs.shutdown()
    # The call phase's records: in teardown, caplog.records holds only teardown's own.
    assert_clean_logs(caplog.get_records("call"), [t for _, _, w in started for t in w.tokens])


def assert_clean_logs(records, tokens) -> None:
    """(13) Every stage1 record has the fixed form; no record anywhere carries a token or a secret."""
    secrets = [b64url(k.secret) for k in (KEY, KEY2)] + [k.secret.hex() for k in (KEY, KEY2)]
    for record in records:
        text = record.getMessage()
        if record.name.startswith("stage1"):
            assert LOG_RECORD.match(text), f"log record breaks the form: {text!r}"
        for secret in secrets:
            assert secret not in text
        for token in tokens:
            assert token not in text and token.split(".")[1] not in text


def rejected(reply, status: int, code: str, **extra) -> None:
    assert reply.status_code == status, reply.text
    assert reply.json() == {"contract_version": 1, "error": code, **extra}


def fresh_submit_works(w: Worker, run: str, kind="candidates", round=1) -> dict:
    """The key table was not touched: the same key submits as new, and its job is the runner's next call."""
    before = w.runner_calls()
    reply = w.submit(run, kind, round)
    assert reply.status_code == 202, reply.text
    assert reply.json()["created"] is True
    done = w.wait(run, reply.json()["job_id"])
    assert w.runner_calls() == before + 1
    return done


def assert_view(view: dict, run: str, kind: str, round: int, request: dict) -> None:
    assert set(view) - {"created"} == VIEW_KEYS
    assert view["contract_version"] == 1
    assert HEX32.match(view["job_id"])
    assert view["kind"] == kind
    assert view["run_id"] == run
    assert view["idempotency_key"] == f"{run}:{STEP[kind]}:{round}"
    expected = hashlib.sha256(canonical({"kind": kind, "request": request})).hexdigest()
    assert view["request_sha256"] == expected
    assert view["state"] in ("queued", "running", "done", "failed")


# ---- the request models ------------------------------------------------------------------------


def test_the_request_models_have_no_defaults_and_no_normalisation():
    with pytest.raises(ValueError):
        CandidateRequest(query="ra")
    with pytest.raises(ValueError):
        TreatmentOverlapRequest(query="ra")
    with pytest.raises(ValueError):
        CandidateRequest(query=" ra", variant="raw", top_k=5, matrix_only=False)
    ok = CandidateRequest(query="ra", variant="raw", top_k=5, matrix_only=False)
    assert (ok.query, ok.variant, ok.top_k, ok.matrix_only) == ("ra", "raw", 5, False)


def test_there_is_no_module_level_app_and_the_limits_are_the_contracts():
    assert not hasattr(serve, "app")
    assert (serve.MAX_QUEUED, serve.MAX_KEPT, serve.KEYS_MAX) == (50, 50, 1000)


# ---- (14) fail closed ----------------------------------------------------------------------------


def test_an_empty_keyring_refuses_to_start():
    jobs = CandidateJobs(Runner(), Runner())
    with pytest.raises(ValueError):
        create_app(jobs, keyring=())
    if hasattr(jobs, "shutdown"):
        jobs.shutdown()


def test_the_env_factory_needs_stage1_job_keys(monkeypatch):
    monkeypatch.delenv("STAGE1_JOB_KEYS", raising=False)
    with pytest.raises((ValueError, KeyError)):
        serve.create_app_from_env()
    monkeypatch.setenv("STAGE1_JOB_KEYS", "")
    with pytest.raises(ValueError):
        serve.create_app_from_env()
    monkeypatch.setenv("STAGE1_JOB_KEYS", f"k1:heisenberg:{b64url(bytes(16))}")  # a 16-byte secret
    with pytest.raises(ValueError):
        serve.create_app_from_env()


def test_the_docs_and_the_schema_are_not_served(worker):
    w = worker()
    for path in ("/docs", "/redoc", "/openapi.json"):
        for reply in (w.call("GET", path, new_run()), w.call("GET", path, version=None)):
            assert reply.status_code != 200, path
            assert "openapi" not in reply.text.lower()


# ---- (1)-(3) the credential ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "header", [None, "", "Bearer", "Bearer ", "Bearer   ", "Basic dXNlcjpwYXNz", "bearer x"]
)
def test_a_missing_credential_is_401_credential_missing_on_every_route(worker, header):
    w = worker()
    run = new_run()
    headers = {} if header is None else {"Authorization": header}
    if header == "bearer x":
        expected = {
            "credential_missing",
            "credential_invalid",
        }  # a lower-case scheme: either refusal
    else:
        expected = {"credential_missing"}
    for method, path in [
        ("GET", "/v1/epoch"),
        ("POST", "/v1/jobs"),
        ("GET", f"/v1/jobs/{'0' * 32}"),
        ("GET", f"/v1/artifacts/{'0' * 32}"),
    ]:
        reply = w.call(
            method, path, headers=headers, json=w.body(run, epoch="e") if method == "POST" else None
        )
        assert reply.status_code == 401
        assert set(reply.json()) == {"contract_version", "error"}
        assert reply.json()["error"] in expected
    assert w.runner_calls() == 0
    fresh_submit_works(w, run)


def bad_tokens(run: str):
    good = mint(KEY, run, NOW)
    body, sig = good.split(".")
    stranger = KeyEntry(kid="k1", caller="heisenberg", secret=bytes(32))
    return [
        ("a signature by another secret", mint(stranger, run, NOW)),
        ("a signature over other bytes", f"{body}.{b64url(bytes(32))}"),
        ("a signature cut short", f"{body}.{sig[:-2]}"),
        ("an unknown kid", mint(KEY, run, NOW, kid="k9")),
        (
            "the second key's kid with the first key's secret",
            mint(KEY, run, NOW, kid="k2", iss=KEY2.caller),
        ),
        ("a wrong aud", mint(KEY, run, NOW, aud="heisenberg-stage1")),
        ("a wrong iss", mint(KEY, run, NOW, iss="second-caller")),
        ("an extra claim", mint(KEY, run, NOW, scope="all")),
        ("a missing claim", mint(KEY, run, NOW, aud=DROP)),
        ("a float iat", mint(KEY, run, NOW + 0.5)),
        ("a string exp", mint(KEY, run, NOW, exp=str(NOW + 60))),
        ("a boolean iat", mint(KEY, run, True, exp=NOW + 60)),
        ("an upper-case run", mint(KEY, run.upper(), NOW)),
        ("a run that is not a uuid", mint(KEY, "not-a-run", NOW)),
        ("a run without dashes", mint(KEY, run.replace("-", ""), NOW)),
        ("a lifetime over 60 s", mint(KEY, run, NOW, lifetime=61)),
        ("a lifetime of 0", mint(KEY, run, NOW, lifetime=0)),
        ("a negative lifetime", mint(KEY, run, NOW, lifetime=-10)),
        ("one part", body),
        ("three parts", f"{good}.{sig}"),
        ("padded base64", f"{body}==.{sig}"),
        ("standard base64 characters", f"{body}+/.{sig}"),
        ("claims that are not JSON", f"{b64url(b'not json')}.{sig}"),
        ("claims that are a list", f"{b64url(b'[]')}.{sig}"),
        ("a kid that is a list", mint(KEY, run, NOW, kid=[1])),
        ("a kid that is an object", mint(KEY, run, NOW, kid={})),
    ]


def test_each_bad_token_is_401_credential_invalid_and_starts_nothing(worker):
    w = worker()
    run = new_run()
    epoch = w.epoch(run)
    for what, token in bad_tokens(run):
        reply = w.call("POST", "/v1/jobs", token=token, json=w.body(run, epoch=epoch))
        assert reply.status_code == 401, what
        assert reply.json() == {"contract_version": 1, "error": "credential_invalid"}, what
        rejected(w.call("GET", "/v1/epoch", token=token), 401, "credential_invalid")
    assert w.runner_calls() == 0
    fresh_submit_works(w, run)


def test_the_token_times_and_the_skew(worker):
    w = worker()
    run = new_run()
    cases = [
        ("expired 6 s ago", mint(KEY, run, NOW - 66), "credential_expired"),
        ("expired 5 s ago, inside the skew", mint(KEY, run, NOW - 65), None),
        ("iat 6 s ahead", mint(KEY, run, NOW + 6), "credential_expired"),
        ("iat 5 s ahead, inside the skew", mint(KEY, run, NOW + 5), None),
        ("a lifetime of exactly 60 s", mint(KEY, run, NOW, lifetime=60), None),
        ("a lifetime of 1 s", mint(KEY, run, NOW, lifetime=1), None),
    ]
    for what, token, error in cases:
        reply = w.call("GET", "/v1/epoch", token=token)
        if error is None:
            assert reply.status_code == 200, what
        else:
            assert reply.status_code == 401, what
            assert reply.json() == {"contract_version": 1, "error": error}, what


def test_the_clock_is_the_apps_own(worker):
    w = worker()
    run = new_run()
    token = w.token(run)
    assert w.call("GET", "/v1/epoch", token=token).status_code == 200
    w.clock.now += 66
    rejected(w.call("GET", "/v1/epoch", token=token), 401, "credential_expired")


def test_the_second_keyring_entry_is_accepted_and_bound_to_its_caller(worker):
    w = worker()
    run = new_run()
    assert w.call("GET", "/v1/epoch", token=w.token(run, KEY2)).status_code == 200
    rejected(
        w.call("GET", "/v1/epoch", token=mint(KEY2, run, NOW, iss=KEY.caller)),
        401,
        "credential_invalid",
    )


# ---- (6) the version ----------------------------------------------------------------------------


@pytest.mark.parametrize("version", [None, "2", "1.0", "", "one", "1,1"])
def test_an_unsupported_version_is_400_after_the_credential(worker, version):
    w = worker()
    run = new_run()
    epoch = w.epoch(run)
    for method, path in [
        ("GET", "/v1/epoch"),
        ("POST", "/v1/jobs"),
        ("GET", f"/v1/jobs/{'0' * 32}"),
    ]:
        body = w.body(run, epoch=epoch) if method == "POST" else None
        reply = w.call(method, path, run, version=version, json=body)
        rejected(reply, 400, "unsupported_version", supported=[1])
        no_token = w.call(method, path, version=version, json=body)
        assert no_token.status_code == 401, "the credential is checked first"
    fresh_submit_works(w, run)


def test_a_declared_second_version_is_served(worker):
    w = worker(supported_versions=(1, 2))
    run = new_run()
    reply = w.submit(run, version="2")
    assert reply.status_code == 202, reply.text


# ---- (9) body bytes and the check order ----------------------------------------------------------------


def auth(w: Worker, run: str, version="1") -> dict:
    headers = {"Authorization": f"Bearer {w.token(run)}", "Content-Type": "application/json"}
    if version is not None:
        headers["Stage1-Contract-Version"] = version
    return headers


def test_a_content_length_over_4_kib_is_refused_before_the_body_is_read(worker):
    w = worker()
    run = new_run()
    # Only one byte of the announced megabyte is sent: a worker that waited for the body would time out.
    status, body = w.raw("POST", "/v1/jobs", {**auth(w, run), "Content-Length": "1000000"}, b"{")
    assert status == 413
    assert json.loads(body) == {"contract_version": 1, "error": "request_too_large"}
    assert w.runner_calls() == 0
    fresh_submit_works(w, run)


def test_the_order_is_credential_then_version_then_bytes(worker):
    w = worker()
    run = new_run()
    huge = {"Content-Length": "1000000", "Content-Type": "application/json"}
    status, body = w.raw("POST", "/v1/jobs", {**huge, "Stage1-Contract-Version": "2"}, b"{")
    assert (status, json.loads(body)["error"]) == (401, "credential_missing")
    status, body = w.raw(
        "POST", "/v1/jobs", {**auth(w, run, version="2"), "Content-Length": "1000000"}, b"{"
    )
    assert (status, json.loads(body)) == (
        400,
        {"contract_version": 1, "error": "unsupported_version", "supported": [1]},
    )


def test_the_credential_is_checked_before_any_body_byte_is_awaited(worker):
    # A body announced but never sent: a worker that read it first would wait until raw()'s timeout.
    w = worker()
    headers = {
        "Authorization": "Bearer x.y",
        "Stage1-Contract-Version": "1",
        "Content-Length": "100",
    }
    started = time.monotonic()
    status, body = w.raw("POST", "/v1/jobs", headers)
    assert (status, json.loads(body)["error"]) == (401, "credential_invalid")
    assert time.monotonic() - started < 2


def test_a_repeated_authorization_or_version_header_is_refused(worker):
    w = worker()
    run = new_run()
    token = f"Bearer {w.token(run)}"
    version = ("Stage1-Contract-Version", "1")
    status, body = w.raw(
        "GET", "/v1/epoch", [("Authorization", token), ("Authorization", token), version]
    )
    assert (status, json.loads(body)) == (
        401,
        {"contract_version": 1, "error": "credential_invalid"},
    )
    status, body = w.raw("GET", "/v1/epoch", [("Authorization", token), version, version])
    assert status == 400
    assert json.loads(body)["error"] == "unsupported_version"


def test_bytes_are_checked_before_the_schema_and_the_schema_before_the_run(worker):
    w = worker()
    run = new_run()
    epoch = w.epoch(run)
    oversize_and_invalid = json.dumps({**w.body(run, epoch=epoch), "pad": "x" * 5000})
    rejected(w.call("POST", "/v1/jobs", run, data=oversize_and_invalid), 413, "request_too_large")
    another_run_and_invalid = w.body(new_run(), epoch=epoch, request={**CANDIDATES, "top_k": -1})
    reply = w.call("POST", "/v1/jobs", run, json=another_run_and_invalid)
    assert reply.status_code == 422
    assert reply.json()["error"] == "invalid_request"
    stale_and_conflicting = w.body(run, epoch="stale", request={**CANDIDATES, "top_k": 7})
    assert w.submit(run).status_code == 202
    rejected(w.call("POST", "/v1/jobs", run, json=stale_and_conflicting), 409, "epoch_changed")


def test_a_body_of_exactly_4096_bytes_is_read_and_4097_is_refused(worker):
    w = worker()
    run = new_run()
    text = json.dumps(w.body(run))
    exact = (text + " " * (4096 - len(text.encode("utf-8")))).encode("utf-8")
    assert len(exact) == 4096
    rejected(w.call("POST", "/v1/jobs", run, data=exact + b" "), 413, "request_too_large")
    assert w.runner_calls() == 0
    assert w.call("POST", "/v1/jobs", run, data=exact).status_code == 202


def test_a_chunked_body_is_counted_while_read(worker):
    w = worker()
    run = new_run()
    epoch = w.epoch(run)

    def chunks(text: str, size: int):
        raw = text.encode("utf-8")
        for i in range(0, len(raw), size):
            yield raw[i : i + size]

    big = json.dumps({**w.body(run, epoch=epoch), "pad": "x" * 5000})
    rejected(w.call("POST", "/v1/jobs", run, data=chunks(big, 100)), 413, "request_too_large")
    assert w.runner_calls() == 0
    reply = w.call("POST", "/v1/jobs", run, data=chunks(json.dumps(w.body(run, epoch=epoch)), 50))
    assert reply.status_code == 202, "a small chunked body is fine"


# ---- (15) the schema ----------------------------------------------------------------------------


def patched(body: dict, path: str, value) -> dict:
    out = json.loads(json.dumps(body))
    target = out
    parts = path.split(".")
    for part in parts[:-1]:
        target = target[part]
    if value is DROP:
        target.pop(parts[-1])
    else:
        target[parts[-1]] = value
    return out


INVALID = [
    ("an extra top-level field", "fused", True, "*"),
    ("an extra request field", "request.known_drugs", ["EC:1"], "request.*"),
    ("a missing request field (no defaults)", "request.top_k", DROP, "request.top_k"),
    ("a missing variant (no defaults)", "request.variant", DROP, "request.variant"),
    ("a missing epoch", "epoch", DROP, "epoch"),
    ("a missing key", "idempotency_key", DROP, "idempotency_key"),
    ("an empty query", "request.query", "", "request.query"),
    ("an untrimmed query", "request.query", " rheumatoid arthritis", "request.query"),
    ("a query with a trailing newline", "request.query", "ra\n", "request.query"),
    ("a NUL in the query", "request.query", "a\x00b", "request.query"),
    ("a DEL in the query", "request.query", "a\x7fb", "request.query"),
    ("a query of 201 characters", "request.query", "x" * 201, "request.query"),
    ("a top_k of true", "request.top_k", True, "request.top_k"),
    ("a top_k string", "request.top_k", "5", "request.top_k"),
    ("a top_k float", "request.top_k", 5.5, "request.top_k"),
    ("a top_k of -1", "request.top_k", -1, "request.top_k"),
    ("a top_k of 1001", "request.top_k", 1001, "request.top_k"),
    ("a top_k of null", "request.top_k", None, "request.top_k"),
    ("an unknown variant", "request.variant", "average", "request.variant"),
    ("a matrix_only string", "request.matrix_only", "yes", "request.matrix_only"),
    ("an unknown kind", "kind", "docking", "kind"),
    ("a request that is a list", "request", [], "request"),
    ("a key that is not a key", "idempotency_key", "not-a-key", "idempotency_key"),
    ("a key of round 0", "idempotency_key", "{run}:stage1_candidates:0", "idempotency_key"),
    ("a key of 7 digits", "idempotency_key", "{run}:stage1_candidates:1000000", "idempotency_key"),
    (
        "a key with an upper-case run",
        "idempotency_key",
        "{RUN}:stage1_candidates:1",
        "idempotency_key",
    ),
    (
        "a key of the other kind's step",
        "idempotency_key",
        "{run}:stage1_treatment_overlap:1",
        "idempotency_key",
    ),
    ("an epoch that is a number", "epoch", 1, "epoch"),
]


@pytest.mark.parametrize(("what", "path", "value", "field"), INVALID, ids=[c[0] for c in INVALID])
def test_an_invalid_submit_is_422_with_its_path_and_never_its_value(
    worker, what, path, value, field
):
    w = worker()
    run = new_run()
    if isinstance(value, str) and "{" in value:
        value = value.format(run=run, RUN=run.upper())
    reply = w.call("POST", "/v1/jobs", run, json=patched(w.body(run), path, value))
    assert reply.status_code == 422, what
    body = reply.json()
    assert set(body) == {"contract_version", "error", "fields"}
    assert body["error"] == "invalid_request"
    assert field in body["fields"], body
    assert len(body["fields"]) <= 10
    assert "known_drugs" not in reply.text and "fused" not in reply.text
    assert w.runner_calls() == 0
    fresh_submit_works(w, run)


@pytest.mark.parametrize(
    ("what", "request_", "field"),
    [
        ("a top_k of 101", {"query": "ra", "top_k": 101}, "request.top_k"),
        # The other kind's field name is a contract name, not an input value: either path is allowed.
        (
            "a candidate option",
            {"query": "ra", "top_k": 5, "variant": "raw"},
            ("request.*", "request.variant"),
        ),
        ("no top_k", {"query": "ra"}, "request.top_k"),
        ("an untrimmed query", {"query": "ra ", "top_k": 5}, "request.query"),
    ],
)
def test_an_invalid_overlap_request_is_422(worker, what, request_, field):
    w = worker()
    run = new_run()
    reply = w.call("POST", "/v1/jobs", run, json=w.body(run, "treatment_overlap", request=request_))
    assert reply.status_code == 422, what
    fields = reply.json()["fields"]
    assert any(f in fields for f in (field if isinstance(field, tuple) else (field,))), fields
    assert w.runner_calls() == 0


def test_malformed_json_and_a_non_object_are_422_with_no_paths(worker):
    w = worker()
    run = new_run()
    for data in (b"{not json", b"[1, 2]", b'"text"', b""):
        reply = w.call(
            "POST", "/v1/jobs", run, data=data, headers={"Content-Type": "application/json"}
        )
        rejected(reply, 422, "invalid_request", fields=[])
    fresh_submit_works(w, run)


def test_at_most_ten_paths_and_no_input_value_in_the_reply(worker):
    w = worker()
    run = new_run()
    body = w.body(
        run, request={"query": "SECRET-QUERY\x00", "variant": "x", "top_k": "y", "matrix_only": 3}
    )
    for i in range(15):
        body[f"extra_{i}"] = f"value-{i}"
    reply = w.call("POST", "/v1/jobs", run, json=body)
    assert reply.status_code == 422
    assert len(reply.json()["fields"]) <= 10
    for value in ("SECRET-QUERY", "extra_", "value-"):
        assert value not in reply.text


# ---- (4) the run, (7)-(8) the key table ----------------------------------------------------------------


def test_a_key_of_another_run_is_403_key_run_mismatch(worker):
    w = worker()
    run, other = new_run(), new_run()
    body = w.body(other, epoch=w.epoch(run))
    rejected(w.call("POST", "/v1/jobs", run, json=body), 403, "key_run_mismatch")
    assert w.runner_calls() == 0
    fresh_submit_works(w, other)
    fresh_submit_works(w, run)


def test_a_valid_submit_is_202_created_with_the_full_view(worker):
    w = worker()
    run = new_run()
    reply = w.submit(run)
    assert reply.status_code == 202
    view = reply.json()
    assert view["created"] is True
    assert_view(view, run, "candidates", 1, CANDIDATES)
    assert view["epoch"] == w.epoch(run)
    assert view["artifact"] is None and view["error"] is None
    status = w.view(run, view["job_id"]).json()
    assert set(status) == VIEW_KEYS, "created belongs to submit replies only"


def test_an_identical_replay_returns_the_original_job_and_starts_nothing(worker):
    w = worker()
    run = new_run()
    first = w.submit(run).json()
    done = w.wait(run, first["job_id"])
    replay = w.submit(run)
    assert replay.status_code == 200
    assert replay.json() == {**done, "created": False}
    assert len(w.runner.calls) == 1


def test_two_identical_submits_at_once_make_one_job(worker):
    w = worker(runner=Runner(hold=True))
    run = new_run()
    body = w.body(run)
    barrier = threading.Barrier(2)
    replies = []

    def send():
        token = w.token(run)
        barrier.wait()
        replies.append(w.call("POST", "/v1/jobs", token=token, json=body))

    threads = [threading.Thread(target=send) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert sorted(r.status_code for r in replies) == [200, 202]
    assert len({r.json()["job_id"] for r in replies}) == 1
    assert sorted(r.json()["created"] for r in replies) == [False, True]
    w.runner.release.set()
    w.wait(run, replies[0].json()["job_id"])
    assert len(w.runner.calls) == 1


@pytest.mark.parametrize(
    "what",
    ["another request", "another caller (the second keyring entry)", "another version"],
)
def test_a_key_reused_with_another_binding_is_409_key_conflict_with_nothing_about_the_job(
    worker, what
):
    w = worker(supported_versions=(1, 2))
    run = new_run()
    first = w.submit(run).json()
    if what == "another request":
        reply = w.submit(run, request={**CANDIDATES, "top_k": 5})
    elif what == "another caller (the second keyring entry)":
        reply = w.submit(run, key=KEY2)
    else:
        reply = w.submit(run, version="2")
    rejected(reply, 409, "key_conflict")
    assert first["job_id"] not in reply.text
    w.wait(run, first["job_id"])
    assert len(w.runner.calls) == 1
    assert w.submit(run).status_code == 200, "the original binding still replays"


def test_the_kind_is_bound_through_the_key_step(worker):
    w = worker()
    run = new_run()
    w.submit(run)
    body = w.body(run, "treatment_overlap")
    body["idempotency_key"] = f"{run}:stage1_candidates:1"
    reply = w.call("POST", "/v1/jobs", run, json=body)
    assert reply.status_code == 422, "a candidates key cannot carry another kind"
    assert "idempotency_key" in reply.json()["fields"]


# ---- (10) caps ------------------------------------------------------------------------------------


def test_a_run_holds_at_most_8_keys_per_epoch(worker):
    w = worker()
    run = new_run()
    for round in range(1, 9):
        assert w.submit(run, round=round).status_code == 202, round
    rejected(w.submit(run, round=9), 429, "run_jobs_max")
    rejected(w.submit(run, "treatment_overlap", round=1), 429, "run_jobs_max")
    assert w.submit(run, round=3).status_code == 200, "a replay still answers at the cap"
    assert w.submit(new_run()).status_code == 202, "another run is not capped"


def test_a_full_queue_is_503_queue_full_and_a_replay_still_answers(worker):
    w = worker(runner=Runner(hold=True), max_queued=3)
    runs = [new_run() for _ in range(4)]
    ids = []
    for run in runs[:3]:
        reply = w.submit(run)
        assert reply.status_code == 202
        ids.append(reply.json()["job_id"])
    assert w.runner.started.wait(5)
    rejected(w.submit(runs[3]), 503, "queue_full")
    assert w.submit(runs[0]).status_code == 200
    w.runner.release.set()
    for run, job_id in zip(runs, ids, strict=False):
        w.wait(run, job_id)
    fresh_submit_works(w, runs[3])


# ---- (11) epochs and eviction ----------------------------------------------------------------------


def test_the_epoch_endpoint(worker):
    w = worker()
    reply = w.call("GET", "/v1/epoch", new_run())
    assert reply.status_code == 200
    assert set(reply.json()) == {"contract_version", "epoch"}
    assert isinstance(reply.json()["epoch"], str) and reply.json()["epoch"]


def test_a_full_key_table_draws_a_new_epoch_and_keeps_the_jobs(worker):
    w = worker(keys_max=2)
    run = new_run()
    first_epoch = w.epoch(run)
    a = w.submit(run, round=1, epoch=first_epoch).json()
    w.submit(run, round=2, epoch=first_epoch)
    second_epoch = w.epoch(run)
    assert second_epoch != first_epoch
    rejected(w.submit(run, round=1, epoch=first_epoch), 409, "epoch_changed")
    assert w.view(run, a["job_id"]).status_code == 200, "jobs are kept"
    again = w.submit(run, round=1, epoch=second_epoch)
    assert again.status_code == 202, "one job per key per epoch"
    assert again.json()["epoch"] == second_epoch


def test_a_stale_epoch_is_409_epoch_changed_and_starts_nothing(worker):
    w = worker()
    run = new_run()
    rejected(w.submit(run, epoch="stale"), 409, "epoch_changed")
    assert w.runner_calls() == 0
    fresh_submit_works(w, run)


def unknown_404(w: Worker, run: str, job_id: str) -> bytes:
    reply = w.view(run, job_id)
    assert reply.status_code == 404
    assert reply.json() == {"job_id": job_id, "state": "unknown"}
    return reply.content


def test_finished_jobs_past_max_kept_are_forgotten_with_their_artifacts(worker):
    w = worker(max_kept=1)
    run = new_run()
    a = w.wait(run, w.submit(run, round=1).json()["job_id"])
    b = w.wait(run, w.submit(run, round=2).json()["job_id"])
    w.wait(run, w.submit(run, round=3).json()["job_id"])
    gone = unknown_404(w, run, a["job_id"])
    assert gone == unknown_404(w, run, "f" * 32).replace(b"f" * 32, a["job_id"].encode())
    never = w.artifact(run, "f" * 32)
    evicted = w.artifact(run, a["artifact"]["artifact_id"])
    assert (evicted.status_code, evicted.content) == (404, never.content)
    assert never.json() == {"contract_version": 1, "error": "unknown_artifact"}
    assert b["state"] == "done"


def test_an_identical_replay_after_eviction_returns_the_original_job_not_a_second_one(worker):
    # The key keeps its job after eviction: a replay must never start paid work twice.
    w = worker(max_kept=1)
    run = new_run()
    first = w.wait(run, w.submit(run, round=1).json()["job_id"])
    w.wait(run, w.submit(run, round=2).json()["job_id"])
    w.wait(run, w.submit(run, round=3).json()["job_id"])
    unknown_404(w, run, first["job_id"])
    replay = w.submit(run, round=1)
    assert replay.status_code == 200, replay.text
    assert replay.json()["created"] is False
    assert replay.json()["job_id"] == first["job_id"]
    assert len(w.runner.calls) == 3


def test_finished_artifacts_never_exceed_max_kept_even_without_a_later_submit(worker):
    # Eviction also runs when a job finishes, so a burst cannot leave MAX_KEPT + MAX_QUEUED results held.
    store: dict[str, bytes] = {}
    w = worker(runner=Runner(hold=True), artifacts=store, max_kept=1)
    run = new_run()
    ids = [w.submit(run, round=r).json()["job_id"] for r in (1, 2, 3)]
    w.runner.release.set()
    w.wait(run, ids[-1])
    assert len(store) == 1
    assert [w.view(run, i).status_code for i in ids] == [404, 404, 200]


def test_the_largest_valid_submit_fits_request_bytes_max(worker):
    # tigerstyle §3: the byte cap agrees with the field caps. A query character is at most 12 bytes on
    # the wire (an astral character as two \u escapes); the epoch and round at their own maxima.
    w = worker()
    run = new_run()
    body = w.body(run, round=999_999, request={**CANDIDATES, "query": ""})
    skeleton = len(json.dumps({**body, "epoch": "e" * serve.EPOCH_CHARS_MAX}).encode("utf-8"))
    assert skeleton + 12 * serve.QUERY_CHARS_MAX <= job_contract.REQUEST_BYTES_MAX
    # requests escapes each as two \u escapes: 12 bytes, the widest case.
    widest = "\U0001f600" * serve.QUERY_CHARS_MAX
    reply = w.submit(run, round=999_999, request={**CANDIDATES, "query": widest})
    assert reply.status_code == 202, reply.text


def test_a_queued_job_is_never_forgotten_to_make_room(worker):
    w = worker(runner=Runner(hold=True), max_kept=0)
    run = new_run()
    ids = [w.submit(run, round=r).json()["job_id"] for r in (1, 2, 3)]
    assert all(w.view(run, i).status_code == 200 for i in ids)


# ---- (5) other runs ---------------------------------------------------------------------------------


def test_another_runs_job_and_artifact_are_byte_identical_to_unknown_ones(worker):
    w = worker()
    run, thief = new_run(), new_run()
    done = w.wait(run, w.submit(run).json()["job_id"])
    job_id, artifact_id = done["job_id"], done["artifact"]["artifact_id"]
    foreign = w.view(thief, job_id)
    never = w.view(thief, "f" * 32)
    assert foreign.status_code == never.status_code == 404
    assert foreign.content == never.content.replace(b"f" * 32, job_id.encode())
    assert foreign.headers["content-type"] == never.headers["content-type"]
    for odd in ("not-a-job", "F" * 32, "0" * 33):
        assert unknown_404(w, thief, odd)
    foreign_artifact = w.artifact(thief, artifact_id)
    never_artifact = w.artifact(thief, "f" * 32)
    malformed_artifact = w.artifact(thief, "zz")
    assert (
        foreign_artifact.status_code
        == never_artifact.status_code
        == malformed_artifact.status_code
        == 404
    )
    assert foreign_artifact.content == never_artifact.content == malformed_artifact.content
    assert foreign_artifact.headers.get("Stage1-Artifact-Sha256") is None


# ---- (12), (16), (17) artifacts and both kinds ------------------------------------------------------------


def test_a_done_artifact_is_the_canonical_bytes_with_their_sha256_in_view_and_header(worker):
    result = {
        "status": "ok",
        "query": "x",
        "name": "L\u00e9flunomide \u2013 \u65e5\u672c",
        "score": 0.5,
    }
    w = worker(runner=Runner(result))
    run = new_run()
    done = w.wait(run, w.submit(run).json()["job_id"])
    assert done["state"] == "done" and done["error"] is None
    artifact = done["artifact"]
    assert set(artifact) == {"artifact_id", "result_version", "sha256", "bytes"}
    assert HEX32.match(artifact["artifact_id"])
    assert artifact["result_version"] == 1
    reply = w.artifact(run, artifact["artifact_id"])
    assert reply.status_code == 200
    assert reply.headers["content-type"].startswith("application/json")
    assert reply.content == canonical(result)
    assert artifact["bytes"] == len(reply.content)
    assert artifact["sha256"] == hashlib.sha256(reply.content).hexdigest()
    assert reply.headers["Stage1-Artifact-Sha256"] == artifact["sha256"]
    assert done["finished_at"] and done["started_at"] and done["submitted_at"]


def test_both_kinds_round_trip_and_reach_only_their_own_runner(worker):
    overlap_result = {
        "schema_version": 1,
        "source": "treatment_overlap",
        "status": "ok",
        "rows": [],
    }
    w = worker(runner=Runner({"status": "ok", "candidates": []}), overlap=Runner(overlap_result))
    run = new_run()
    c = w.wait(run, w.submit(run, "candidates").json()["job_id"])
    o_reply = w.submit(run, "treatment_overlap")
    assert o_reply.status_code == 202
    assert_view(o_reply.json(), run, "treatment_overlap", 1, OVERLAP)
    o = w.wait(run, o_reply.json()["job_id"])
    assert (c["kind"], o["kind"]) == ("candidates", "treatment_overlap")
    assert w.artifact(run, c["artifact"]["artifact_id"]).json() == {
        "status": "ok",
        "candidates": [],
    }
    assert w.artifact(run, o["artifact"]["artifact_id"]).json() == overlap_result
    assert o["artifact"]["result_version"] == 1
    assert len(w.runner.calls) == 1 and isinstance(w.runner.calls[0], CandidateRequest)
    assert len(w.overlap.calls) == 1 and isinstance(w.overlap.calls[0], TreatmentOverlapRequest)
    assert (w.overlap.calls[0].query, w.overlap.calls[0].top_k) == ("rheumatoid arthritis", 10)


def test_the_request_reaches_the_runner_as_sent(worker):
    w = worker()
    run = new_run()
    request = {"query": "x" * 200, "variant": "raw", "top_k": 0, "matrix_only": True}
    w.wait(run, w.submit(run, request=request).json()["job_id"])
    got = w.runner.calls[0]
    assert (got.query, got.variant, got.top_k, got.matrix_only) == ("x" * 200, "raw", 0, True)
    assert w.submit(run, round=2, request={**request, "top_k": 1000}).status_code == 202


def test_the_digest_of_a_non_ascii_query_is_the_constant_both_languages_assert(worker):
    from test_job_contract import DIGEST_CANDIDATES, DIGEST_CANDIDATES_REQUEST

    w = worker()
    run = new_run()
    view = w.submit(run, request=dict(DIGEST_CANDIDATES_REQUEST)).json()
    assert view["request_sha256"] == DIGEST_CANDIDATES


def test_jobs_run_one_at_a_time_in_order(worker):
    w = worker(runner=Runner(hold=True))
    run = new_run()
    first = w.submit(run, round=1, request={**CANDIDATES, "query": "first"}).json()["job_id"]
    second = w.submit(run, round=2, request={**CANDIDATES, "query": "second"}).json()["job_id"]
    assert w.runner.started.wait(5)
    assert w.wait(run, first, states=("running",))["started_at"]
    assert w.view(run, second).json()["state"] == "queued"
    assert [c.query for c in w.runner.calls] == ["first"]
    w.runner.release.set()
    w.wait(run, second)
    assert [c.query for c in w.runner.calls] == ["first", "second"]


def test_a_stored_artifact_altered_on_the_worker_is_500_artifact_corrupt(worker):
    store: dict[str, bytes] = {}
    w = worker(artifacts=store)
    run = new_run()
    done = w.wait(run, w.submit(run).json()["job_id"])
    artifact_id = done["artifact"]["artifact_id"]
    assert store[artifact_id] == w.artifact(run, artifact_id).content
    store[artifact_id] = store[artifact_id].replace(b"ok", b"OK")
    rejected(w.artifact(run, artifact_id), 500, "artifact_corrupt")


def test_an_evicted_job_drops_its_stored_bytes(worker):
    store: dict[str, bytes] = {}
    w = worker(artifacts=store, max_kept=1)
    run = new_run()
    a = w.wait(run, w.submit(run, round=1).json()["job_id"])
    w.wait(run, w.submit(run, round=2).json()["job_id"])
    w.wait(run, w.submit(run, round=3).json()["job_id"])
    assert a["artifact"]["artifact_id"] not in store
    assert len(store) <= 2


def test_a_result_over_8_mib_fails_artifact_too_large_and_one_at_the_cap_is_kept(worker):
    def result(request):
        return {"x": "a" * (ARTIFACT_BYTES_MAX - 8 + request.top_k)}

    w = worker(runner=Runner(result))
    run = new_run()
    at_cap = w.wait(
        run, w.submit(run, round=1, request={**CANDIDATES, "top_k": 0}).json()["job_id"]
    )
    assert at_cap["state"] == "done"
    assert at_cap["artifact"]["bytes"] == ARTIFACT_BYTES_MAX
    over = w.wait(run, w.submit(run, round=2, request={**CANDIDATES, "top_k": 1}).json()["job_id"])
    assert over["state"] == "failed"
    assert over["artifact"] is None
    assert over["error"]["code"] == "artifact_too_large"
    assert re.match(r"^[A-Za-z0-9_]{1,64}$", over["error"]["exception"])


# ---- (18) a failed job ------------------------------------------------------------------------------


class LeakyError(Exception):
    pass


def test_a_failed_job_carries_only_code_and_exception_and_the_traceback_stays_in_the_log(
    worker, caplog
):
    path = "/Users/someone/private/matrix.duckdb"
    query = "QUERY-MARKER lupus"
    w = worker(runner=Runner(fail=LeakyError(f"cannot open {path}\x00 for {query}")))
    run = new_run()
    submit = w.submit(run, request={**CANDIDATES, "query": query})
    failed = w.wait(run, submit.json()["job_id"])
    assert failed["state"] == "failed"
    assert failed["artifact"] is None
    assert failed["error"] == {"code": "runner_error", "exception": "LeakyError"}
    reply = w.view(run, failed["job_id"])
    for leak in (path, "/Users/someone", "\\u0000", "\x00", "QUERY-MARKER"):
        assert leak not in reply.text and leak not in submit.text
    records = [r for r in caplog.records if r.name == "stage1.serve"]
    expected = f"stage1 job reason=runner_error job={failed['job_id']} exception=LeakyError"
    failures = [r for r in records if r.getMessage() == expected]
    assert len(failures) == 1, [r.getMessage() for r in records]
    assert failures[0].exc_info and failures[0].exc_info[0] is LeakyError
    assert path in str(failures[0].exc_info[1]), "the full message goes to the worker's own log"
    for record in caplog.records:
        assert "QUERY-MARKER" not in record.getMessage()


def test_an_exception_name_outside_the_charset_is_reported_as_exception(worker):
    odd = type("Fehlerü", (Exception,), {})
    w = worker(runner=Runner(fail=odd("boom")))
    run = new_run()
    failed = w.wait(run, w.submit(run).json()["job_id"])
    assert failed["error"] == {"code": "runner_error", "exception": "Exception"}


def test_even_a_systemexit_from_the_runner_ends_the_job_as_failed(worker):
    w = worker(runner=Runner(fail=SystemExit(3)))
    run = new_run()
    failed = w.wait(run, w.submit(run).json()["job_id"])
    assert failed["error"] == {"code": "runner_error", "exception": "SystemExit"}
    assert w.call("GET", "/v1/epoch", run).status_code == 200, "the service still answers"


# ---- the served table is the local one ------------------------------------------------------------


@pytest.fixture
def real(worker, monkeypatch, sources, frozen):
    """The real runner (`run_local`) pointed at the hand-built world instead of the pinned data."""
    monkeypatch.setattr(serve.LocalSources, "open_local", classmethod(lambda cls: sources))
    monkeypatch.setattr(serve, "load_frozen_scores", lambda: frozen)
    return worker(runner=serve.run_local)


def served(w: Worker, query, variant="transformed", top_k=100, matrix_only=False) -> dict:
    run = new_run()
    request = {"query": query, "variant": variant, "top_k": top_k, "matrix_only": matrix_only}
    done = w.wait(run, w.submit(run, request=request).json()["job_id"], timeout=30)
    assert done["state"] == "done", done
    reply = w.artifact(run, done["artifact"]["artifact_id"])
    assert hashlib.sha256(reply.content).hexdigest() == done["artifact"]["sha256"]
    return reply.json()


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
    assert served(real, query) == local(sources, frozen, query, top_k=100, variant="transformed")


def test_the_options_reach_the_reference_function(real, sources, frozen):
    q = "rheumatoid arthritis"
    assert served(real, q, variant="raw") == local(sources, frozen, q, variant="raw", top_k=100)
    two = served(real, q, top_k=2)
    assert two == local(sources, frozen, q, top_k=2, variant="transformed")
    assert len(two["candidates"]) == 2
    only = served(real, q, matrix_only=True)
    assert only == local(sources, frozen, q, matrix_only=True, top_k=100, variant="transformed")
    assert only["txgnn"]["status"] == "not_run"


def test_a_disease_no_model_scores_is_done_not_failed(real):
    assert served(real, UNFROZEN)["status"] == "not_covered"


def test_a_missing_data_file_is_a_failed_job_not_a_dead_service(worker, monkeypatch):
    def missing():
        raise FileNotFoundError("no matrix.duckdb here")

    monkeypatch.setattr(serve.LocalSources, "open_local", classmethod(lambda cls: missing()))
    monkeypatch.setattr(serve, "load_frozen_scores", lambda: None)
    w = worker(runner=serve.run_local)
    run = new_run()
    failed = w.wait(run, w.submit(run).json()["job_id"])
    assert failed["error"] == {"code": "runner_error", "exception": "FileNotFoundError"}
    assert w.call("GET", "/v1/epoch", run).status_code == 200
