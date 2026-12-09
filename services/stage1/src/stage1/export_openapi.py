"""Write the contract v1 OpenAPI document that heisenberg/lib/stage1-api.d.ts is generated from.

    uv run python -m stage1.export_openapi   # writes openapi/stage1-jobs.v1.json

The app serves no schema route (`openapi_url` is off); this file is the published contract, and
tests/test_openapi_contract.py fails when it differs from the app's.
"""

import json
import secrets
from pathlib import Path

from stage1.job_contract import SECRET_BYTES_MIN, KeyEntry
from stage1.serve import CandidateJobs, create_app

OPENAPI_PATH = Path(__file__).resolve().parents[2] / "openapi" / "stage1-jobs.v1.json"


def schema() -> dict:
    """The app's OpenAPI document, built with a throwaway key that never leaves this call."""
    jobs = CandidateJobs()
    try:
        key = KeyEntry(
            kid="openapi", caller="openapi", secret=secrets.token_bytes(SECRET_BYTES_MIN)
        )
        return create_app(jobs, keyring=[key]).openapi()
    finally:
        jobs.shutdown()


def render(document: dict) -> str:
    return json.dumps(document, indent=2, sort_keys=True) + "\n"


if __name__ == "__main__":
    OPENAPI_PATH.write_text(render(schema()), encoding="utf-8")
