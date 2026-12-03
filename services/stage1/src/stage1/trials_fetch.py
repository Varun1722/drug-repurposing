"""005a: download the ClinicalTrials.gov records the reference cohort is built from, once, and pin them.

One pass fetches every phase 2 or 3 interventional trial of a drug or biological that was first
posted up to `--through`, whatever its start date. The cohort needs the old trials as well as the
new: a pair is only "new" if no earlier trial already disclosed it (prior disclosure).

Only the fields the cohort reads are kept, so the snapshot is about 25 MB compressed. The manifest
records the exact query, the API's own data timestamp, the counts and the file's SHA-256, so the
cohort names the data it was built from. Nothing here maps or judges a trial.
"""

import argparse
import gzip
import hashlib
import json
import time
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime
from pathlib import Path

import requests

from stage1.paths import RAW

CTGOV_DIR = RAW / "ctgov"
SNAPSHOT = CTGOV_DIR / "trials.jsonl.gz"
MANIFEST = CTGOV_DIR / "ctgov_manifest.json"
API = "https://clinicaltrials.gov/api/v2"
PAGE_SIZE = 1000
# What `fields` asks the API for. Nothing about outcomes, sponsors or results is needed.
FIELDS = (
    "NCTId|BriefTitle|OverallStatus|StartDate|StudyFirstSubmitDate|StudyFirstPostDate|Phase|"
    "StudyType|Condition|InterventionType|InterventionName|InterventionOtherName|"
    "ArmGroupLabel|ArmGroupType|ArmGroupInterventionName"
)


@dataclass(frozen=True)
class Intervention:
    type: str
    name: str
    other_names: list[str]


@dataclass(frozen=True)
class Arm:
    label: str
    type: str | None
    intervention_names: list[str]  # as the registry writes them: "Drug: Aspirin"


@dataclass(frozen=True)
class Trial:
    nct_id: str
    title: str
    status: str | None
    phases: list[str]
    start_date: str | None  # as the registry gives it: YYYY-MM or YYYY-MM-DD
    first_submitted: str | None
    first_posted: str  # the first public availability of the record
    conditions: list[str]
    interventions: list[Intervention]
    arms: list[Arm]


def advanced_filter(through: date) -> str:
    return (
        "AREA[StudyType]INTERVENTIONAL AND AREA[Phase](PHASE2 OR PHASE3) "
        "AND AREA[InterventionType](DRUG OR BIOLOGICAL) "
        f"AND AREA[StudyFirstPostDate]RANGE[MIN,{through.isoformat()}]"
    )


def parse_study(raw: dict) -> Trial | None:
    """One API record to a Trial; None when it has no first-posted date (nothing to date it by)."""
    protocol = raw.get("protocolSection", {})
    ident = protocol.get("identificationModule", {})
    status = protocol.get("statusModule", {})
    first_posted = status.get("studyFirstPostDateStruct", {}).get("date")
    if not ident.get("nctId") or not first_posted:
        return None
    arms_module = protocol.get("armsInterventionsModule", {})
    return Trial(
        nct_id=ident["nctId"],
        title=ident.get("briefTitle", ""),
        status=status.get("overallStatus"),
        phases=list(protocol.get("designModule", {}).get("phases", [])),
        start_date=status.get("startDateStruct", {}).get("date"),
        first_submitted=status.get("studyFirstSubmitDate"),
        first_posted=first_posted,
        conditions=list(protocol.get("conditionsModule", {}).get("conditions", [])),
        interventions=[
            Intervention(i.get("type", ""), i.get("name", ""), list(i.get("otherNames", [])))
            for i in arms_module.get("interventions", [])
        ],
        arms=[
            Arm(a.get("label", ""), a.get("type"), list(a.get("interventionNames", [])))
            for a in arms_module.get("armGroups", [])
        ],
    )


def _get(session: requests.Session, url: str, params: dict, tries: int = 6) -> dict:
    for attempt in range(tries):
        response = session.get(url, params=params, timeout=60)
        if response.status_code == 200:
            return response.json()
        if response.status_code in (429, 500, 502, 503, 504) and attempt < tries - 1:
            time.sleep(2**attempt)
            continue
        response.raise_for_status()
    raise RuntimeError("unreachable")


def fetch_trials(through: date, *, session: requests.Session | None = None):
    """Yield (Trial, total_count) for every matching study, following the API's page tokens."""
    session = session or requests.Session()
    params = {
        "filter.advanced": advanced_filter(through),
        "fields": FIELDS,
        "pageSize": PAGE_SIZE,
        "countTotal": "true",
        "format": "json",
    }
    total = None
    while True:
        page = _get(session, f"{API}/studies", params)
        total = page.get("totalCount", total)
        for study in page.get("studies", []):
            trial = parse_study(study)
            if trial is not None:
                yield trial, total
        token = page.get("nextPageToken")
        if not token:
            return
        params = {**params, "pageToken": token}
        params.pop("countTotal", None)
        time.sleep(0.3)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def read_trials(path: Path = SNAPSHOT):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            raw = json.loads(line)
            yield Trial(
                **{
                    **raw,
                    "interventions": [Intervention(**i) for i in raw["interventions"]],
                    "arms": [Arm(**a) for a in raw["arms"]],
                }
            )


def write_snapshot(trials, path: Path) -> int:
    """Write one JSON line per trial, sorted by NCT id so the same trials give the same bytes."""
    ordered = sorted(trials, key=lambda t: t.nct_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    # No file name and mtime 0 keep the gzip header the same on every run, so the hash follows the
    # content.
    with (
        open(tmp, "wb") as raw_file,
        gzip.GzipFile(filename="", fileobj=raw_file, mode="wb", mtime=0) as gz,
    ):
        for trial in ordered:
            gz.write((json.dumps(asdict(trial), sort_keys=True) + "\n").encode("utf-8"))
    tmp.replace(path)
    return len(ordered)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Pin the ClinicalTrials.gov snapshot (005a).")
    parser.add_argument(
        "--through",
        type=date.fromisoformat,
        help="newest first-posted date to include (default: the day before today)",
    )
    args = parser.parse_args(argv)

    session = requests.Session()
    version = _get(session, f"{API}/version", {})
    data_timestamp = version["dataTimestamp"]
    through = args.through or date.fromisoformat(data_timestamp[:10])

    trials: dict[str, Trial] = {}
    total = None
    for trial, total in fetch_trials(through, session=session):
        trials[trial.nct_id] = trial
        if len(trials) % 10_000 == 0:
            print(f"  {len(trials)} of {total}")
    if total is not None and len(trials) != total:
        raise SystemExit(f"fetched {len(trials)} trials but the API reported {total}")

    n = write_snapshot(trials.values(), SNAPSHOT)
    manifest = {
        "source": "ClinicalTrials.gov API v2",
        "api_version": version.get("apiVersion"),
        "data_timestamp": data_timestamp,
        "fetched_at": datetime.now(UTC).isoformat(),
        "filter": advanced_filter(through),
        "first_posted_through": through.isoformat(),
        "fields": FIELDS,
        "n_trials": n,
        "api_total_count": total,
        "file": SNAPSHOT.name,
        "sha256": sha256_file(SNAPSHOT),
        "licence": "ClinicalTrials.gov data is public domain in the US; its terms are not "
        "yet recorded for redistribution here, so the snapshot stays git-ignored",
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2))
    print(f"wrote {SNAPSHOT} ({n} trials, sha256 {manifest['sha256'][:12]})")


if __name__ == "__main__":
    main()
