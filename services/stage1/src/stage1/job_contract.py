"""Contract v1 between the TypeScript server and the stage 1 worker (008s).

Limits, the keyring, the run-scoped token check, the request digest and the reply models. `serve.py`
speaks the contract; the TypeScript side (`heisenberg/lib/candidate-service.ts`) is its one client.

Token: `<b64url(claims)>.<b64url(HMAC-SHA256(secret, first part))>`, base64url without padding, with
exactly the claims `aud, iss, kid, run, iat, exp`. Stdlib only.
"""

import base64
import binascii
import hashlib
import hmac
import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, ConfigDict

CONTRACT_VERSION = 1  # the version this code speaks; every reply body names it
SUPPORTED_CONTRACT_VERSIONS = (1,)  # both sides parse strictly, so any schema change bumps this
RESULT_VERSIONS = {"candidates": 1, "treatment_overlap": 1}  # the artifact's own format per kind
TOKEN_AUDIENCE = "heisenberg-stage1-jobs"
TOKEN_LIFETIME_S_MAX = 60  # a token is minted per call, so a short life bounds a leaked one
CLOCK_SKEW_S = 5  # two clocks on one machine (later one network) never agree exactly
TOKEN_BYTES_MAX = 1024  # a real token is about 330 bytes; refuse anything bigger before decoding
REQUEST_BYTES_MAX = 4096  # the largest valid submit is about 2.6 KB: 200 query characters at 12 bytes each (an escaped astral character), the key and the epoch
ARTIFACT_BYTES_MAX = 8 * 1024 * 1024  # candidates at top_k 1,000 are about 4 MB
RUN_JOBS_MAX = 8  # keys per run per epoch: 2 kinds x rounds; the workflow uses 2
KEYRING_ENTRIES_MAX = 3  # rotation needs at most old + new (+ one spare)
SECRET_BYTES_MIN = 32  # HMAC-SHA256's block of entropy
INVALID_FIELDS_MAX = 10  # a 422 names at most this many field paths

JobKind = Literal["candidates", "treatment_overlap"]
KIND_STEPS: dict[str, str] = {
    "candidates": "stage1_candidates",
    "treatment_overlap": "stage1_treatment_overlap",
}
RUN_ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
HEX32 = re.compile(r"[0-9a-f]{32}")
_NAME = re.compile(r"[A-Za-z0-9_.-]{1,64}")
_B64URL = re.compile(r"[A-Za-z0-9_-]+")
_TOKEN = re.compile(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+")
_CLAIMS = frozenset({"aud", "iss", "kid", "run", "iat", "exp"})


class InvariantError(Exception):
    """Our own data broke a rule only a bug can break (raised explicitly: services may run with -O)."""


@dataclass(frozen=True)
class KeyEntry:
    kid: str
    caller: str
    secret: bytes = field(repr=False)  # never printed


@dataclass(frozen=True)
class Claims:
    caller: str
    run: str


def _b64decode(value: str) -> bytes:
    if not _B64URL.fullmatch(value):
        raise ValueError("not base64url")
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def check_keyring(entries: Sequence[KeyEntry]) -> dict[str, KeyEntry]:
    """The keyring by kid; raises ValueError (never naming a secret) on any broken rule."""
    if not 1 <= len(entries) <= KEYRING_ENTRIES_MAX:
        raise ValueError(f"stage 1 keyring: needs 1 to {KEYRING_ENTRIES_MAX} keys")
    keys: dict[str, KeyEntry] = {}
    for n, entry in enumerate(entries, start=1):
        if not _NAME.fullmatch(entry.kid) or not _NAME.fullmatch(entry.caller):
            raise ValueError(f"stage 1 keyring: entry {n} has an invalid kid or caller")
        if len(entry.secret) < SECRET_BYTES_MIN:
            raise ValueError(
                f"stage 1 keyring: entry {n} has a secret under {SECRET_BYTES_MIN} bytes"
            )
        if entry.kid in keys:
            raise ValueError(f"stage 1 keyring: entry {n} repeats a kid")
        keys[entry.kid] = entry
    return keys


def load_keyring(value: str) -> tuple[KeyEntry, ...]:
    """`kid:caller:secret_b64url` entries, comma-separated (STAGE1_JOB_KEYS)."""
    if not value:
        raise ValueError("stage 1 keyring: empty")
    entries = []
    for n, raw in enumerate(value.split(","), start=1):
        parts = raw.split(":")
        if len(parts) != 3:
            raise ValueError(f"stage 1 keyring: entry {n} is not kid:caller:secret")
        try:
            secret = _b64decode(parts[2])
        except (ValueError, binascii.Error) as err:
            raise ValueError(f"stage 1 keyring: entry {n} secret is not base64url") from err
        entries.append(KeyEntry(kid=parts[0], caller=parts[1], secret=secret))
    check_keyring(entries)
    return tuple(entries)


def _decode(token: str) -> tuple[dict, bytes] | None:
    first, second = token.split(".")
    try:
        claims = json.loads(_b64decode(first).decode("utf-8"))
        signature = _b64decode(second)
    except (ValueError, binascii.Error, RecursionError):
        return None
    if not isinstance(claims, dict) or set(claims) != _CLAIMS:
        return None
    return claims, signature


def _bearer(values: Sequence[str]) -> str:
    """The token from the `Authorization` header values, or the rejection code (as `check_token`)."""
    if len(values) == 0:
        return "credential_missing"
    if len(values) > 1:
        return "credential_invalid"
    value = values[0]
    if not value.startswith("Bearer ") or not value[len("Bearer ") :].strip():
        return "credential_missing"
    token = value[len("Bearer ") :]
    if len(token) > TOKEN_BYTES_MAX or not _TOKEN.fullmatch(token):
        return "credential_invalid"
    return token


def _claims_code(claims: dict, entry: KeyEntry, now_s: float) -> str | None:
    """The rejection code for signed claims, or None when they hold."""
    iat, exp, run = claims["iat"], claims["exp"], claims["run"]
    if claims["aud"] != TOKEN_AUDIENCE or claims["iss"] != entry.caller:
        return "credential_invalid"
    if not isinstance(run, str) or not RUN_ID.fullmatch(run):
        return "credential_invalid"
    if type(iat) is not int or type(exp) is not int:  # a bool is an int to isinstance
        return "credential_invalid"
    if not 0 < exp - iat <= TOKEN_LIFETIME_S_MAX:
        return "credential_invalid"
    if now_s > exp + CLOCK_SKEW_S or iat > now_s + CLOCK_SKEW_S:
        return "credential_expired"
    return None


def check_token(values: Sequence[str], keys: Mapping[str, KeyEntry], now_s: float) -> Claims | str:
    """The `Authorization` header values → the token's caller and run, or the rejection code."""
    token = _bearer(values)
    if "." not in token:  # a rejection code: a token always holds a "."
        return token
    decoded = _decode(token)
    if decoded is None:
        return "credential_invalid"
    claims, signature = decoded
    entry = keys.get(claims["kid"]) if isinstance(claims["kid"], str) else None
    if entry is None:
        return "credential_invalid"
    expected = hmac.new(entry.secret, token.split(".")[0].encode("ascii"), hashlib.sha256).digest()
    if not hmac.compare_digest(expected, signature):
        return "credential_invalid"
    code = _claims_code(claims, entry, now_s)
    if code is not None:
        return code
    return Claims(caller=entry.caller, run=claims["run"])


def canonical_json_bytes(value: object) -> bytes:
    """Keys sorted, no whitespace, non-ASCII as itself: the bytes both sides hash."""
    text = json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    )
    return text.encode("utf-8")


def request_digest(kind: str, request: dict) -> str:
    """sha256 of the canonical JSON of `{kind, request}` (TypeScript: `requestDigest`)."""
    return hashlib.sha256(canonical_json_bytes({"kind": kind, "request": request})).hexdigest()


# ---------- reply models (published in the OpenAPI document; the TypeScript types come from it) ----------


class _Reply(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EpochReply(_Reply):
    contract_version: Literal[1]
    epoch: str


class ArtifactRef(_Reply):
    artifact_id: str
    result_version: int
    sha256: str
    bytes: int


class JobError(_Reply):
    code: Literal["runner_error", "artifact_too_large"]
    exception: str


class JobView(_Reply):
    contract_version: Literal[1]
    job_id: str
    kind: JobKind
    run_id: str
    idempotency_key: str
    epoch: str
    request_sha256: str
    state: Literal["queued", "running", "done", "failed"]
    submitted_at: str
    started_at: str | None
    finished_at: str | None
    artifact: ArtifactRef | None
    error: JobError | None


class SubmittedJob(JobView):
    created: bool


class UnknownJob(_Reply):
    job_id: str
    state: Literal["unknown"]


RejectionCode = Literal[
    "credential_missing",
    "credential_invalid",
    "credential_expired",
    "request_too_large",
    "key_run_mismatch",
    "epoch_changed",
    "key_conflict",
    "run_jobs_max",
    "queue_full",
    "unknown_artifact",
    "artifact_corrupt",
]


class Rejection(_Reply):
    contract_version: Literal[1]
    error: RejectionCode


class UnsupportedVersion(_Reply):
    contract_version: Literal[1]
    error: Literal["unsupported_version"]
    supported: list[int]


class InvalidRequest(_Reply):
    contract_version: Literal[1]
    error: Literal["invalid_request"]
    fields: list[str]
