"""008s: the contract's pure parts (`stage1.job_contract`, `stage1.export_openapi`), written from the contract by
an independent author: the limits it names, the keyring parser, the request digest (case 17, against constants
computed outside any code under test) and the committed OpenAPI file.
"""

import base64
import hashlib
import json
import os

import pytest

from stage1 import job_contract
from stage1.job_contract import KeyEntry, load_keyring, request_digest

# Case 17. The canonical JSON written out by hand and hashed with Python's hashlib, Node's crypto and
# `shasum -a 256` (all three agree); heisenberg/tests/_stage1-double.ts holds the same two constants and
# heisenberg/tests/candidate-service.test.ts asserts the TypeScript digest against them.
DIGEST_QUERY = "Sj\u00f6gren\u2019s syndrome \u2013 \u65e5\u672c"
DIGEST_CANDIDATES_REQUEST = {
    "query": DIGEST_QUERY,
    "variant": "raw",
    "top_k": 25,
    "matrix_only": False,
}
DIGEST_CANDIDATES = "a40b0c56f7b4db87226e990ae08b806df5d0707f488a2259d61055bbe6a9aa54"
DIGEST_OVERLAP_REQUEST = {"query": "Beh\u00e7et disease \u2713", "top_k": 10}
DIGEST_OVERLAP = "d16342f07fb39609d110bc28741106e3c96ab25c1f484694f22c2fe586fa9119"

OPENAPI = os.path.join(os.path.dirname(__file__), "..", "openapi", "stage1-jobs.v1.json")


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


SECRET = b64url(bytes(range(32)))


def test_the_limits_are_the_contracts():
    assert job_contract.SUPPORTED_CONTRACT_VERSIONS == (1,)
    assert job_contract.RESULT_VERSIONS == {"candidates": 1, "treatment_overlap": 1}
    assert job_contract.TOKEN_AUDIENCE == "heisenberg-stage1-jobs"
    assert job_contract.TOKEN_LIFETIME_S_MAX == 60
    assert job_contract.CLOCK_SKEW_S == 5
    assert job_contract.REQUEST_BYTES_MAX == 4096
    assert job_contract.ARTIFACT_BYTES_MAX == 8 * 1024 * 1024
    assert job_contract.RUN_JOBS_MAX == 8
    assert issubclass(job_contract.InvariantError, Exception)


def test_the_digest_equals_the_constants_both_languages_assert():
    assert request_digest("candidates", DIGEST_CANDIDATES_REQUEST) == DIGEST_CANDIDATES
    assert request_digest("treatment_overlap", DIGEST_OVERLAP_REQUEST) == DIGEST_OVERLAP


def test_the_digest_ignores_key_order_and_covers_the_kind():
    reordered = dict(reversed(list(DIGEST_CANDIDATES_REQUEST.items())))
    assert request_digest("candidates", reordered) == DIGEST_CANDIDATES
    assert request_digest("treatment_overlap", DIGEST_CANDIDATES_REQUEST) != DIGEST_CANDIDATES


def test_the_digest_is_of_the_canonical_bytes_written_by_hand():
    text = (
        '{"kind":"candidates","request":{"matrix_only":false,"query":"'
        + DIGEST_QUERY
        + '","top_k":25,"variant":"raw"}}'
    )
    assert hashlib.sha256(text.encode("utf-8")).hexdigest() == DIGEST_CANDIDATES


def test_a_keyring_of_one_to_three_entries_is_parsed():
    one = load_keyring(f"k1:heisenberg:{SECRET}")
    assert one == (KeyEntry(kid="k1", caller="heisenberg", secret=bytes(range(32))),)
    other = b64url(bytes(range(100, 148)))
    three = load_keyring(f"k1:heisenberg:{SECRET},k2:other:{other},a.B_-9:x:{SECRET}")
    assert [k.kid for k in three] == ["k1", "k2", "a.B_-9"]
    assert three[1].secret == bytes(range(100, 148))
    assert isinstance(three[0].secret, bytes)
    longest = load_keyring(f"{'k' * 64}:{'c' * 64}:{SECRET}")
    assert longest[0].kid == "k" * 64


@pytest.mark.parametrize(
    "value",
    [
        "",
        " ",
        "k1:heisenberg",  # no secret
        f"k1:heisenberg:{SECRET}:extra",
        f":heisenberg:{SECRET}",
        f"k1::{SECRET}",
        "k1:heisenberg:",
        f"k 1:heisenberg:{SECRET}",
        f"k1:heisen/berg:{SECRET}",
        f"{'k' * 65}:heisenberg:{SECRET}",
        f"k1:{'c' * 65}:{SECRET}",
        f"k1:heisenberg:{b64url(bytes(31))}",  # 31 bytes: under the 32-byte minimum
        f"k1:heisenberg:{SECRET[:20]}*{SECRET[21:]}",  # not base64url
        # Standard base64 in a secret long enough without it: Python would drop the "+" and "/" and
        # decode other bytes than the TypeScript signer, so it must be refused, not read.
        f"k1:heisenberg:{b64url(bytes(range(48)))[:-2]}+/",
        f"k1:heisenberg:{SECRET},k1:other:{SECRET}",  # duplicate kid
        ",".join(f"k{i}:heisenberg:{SECRET}" for i in range(4)),  # more than 3
        f"k1:heisenberg:{SECRET},,k2:heisenberg:{SECRET}",  # an empty entry
    ],
)
def test_a_malformed_keyring_is_refused(value):
    with pytest.raises(ValueError):
        load_keyring(value)


def test_the_keyring_error_never_carries_the_secret():
    short = b64url(b"s3cr3t-value-that-is-short")
    with pytest.raises(ValueError) as caught:
        load_keyring(f"k1:heisenberg:{short}")
    assert short not in str(caught.value)


def test_the_committed_openapi_file_is_the_apps():
    from stage1.export_openapi import schema

    with open(OPENAPI, encoding="utf-8") as f:
        committed = f.read()
    expected = json.dumps(schema(), indent=2, sort_keys=True) + "\n"
    assert committed == expected, "run `uv run python -m stage1.export_openapi` and commit the file"


def test_the_openapi_document_names_the_v1_routes():
    from stage1.export_openapi import schema

    paths = schema()["paths"]
    assert {"/v1/epoch", "/v1/jobs", "/v1/jobs/{job_id}", "/v1/artifacts/{artifact_id}"} <= set(
        paths
    )
