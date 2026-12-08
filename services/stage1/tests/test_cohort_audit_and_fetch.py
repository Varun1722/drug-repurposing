"""005a: the trial snapshot (parse, pin, page), the audit sheet and its precision, the new lookups."""

import csv
import gzip
import json
from datetime import date

import pandas as pd
import pytest
from test_candidates import RA, world  # noqa: F401  (world is a fixture)

from stage1.cohort import Pair
from stage1.cohort_audit import (
    SHEET_COLUMNS,
    draw_sample,
    score_sheet,
    sheet_rows,
    wilson,
    write_sheet,
)
from stage1.matrix_store import KNOWN_FLAGS
from stage1.trials_fetch import (
    Arm,
    Intervention,
    Trial,
    advanced_filter,
    fetch_trials,
    parse_study,
    read_trials,
    sha256_file,
    write_snapshot,
)

STUDY = {
    "protocolSection": {
        "identificationModule": {"nctId": "NCT1", "briefTitle": "A trial"},
        "statusModule": {
            "overallStatus": "RECRUITING",
            "startDateStruct": {"date": "2026-04"},
            "studyFirstSubmitDate": "2026-03-20",
            "studyFirstPostDateStruct": {"date": "2026-03-25"},
        },
        "conditionsModule": {"conditions": ["Asthma"]},
        "designModule": {"studyType": "INTERVENTIONAL", "phases": ["PHASE2", "PHASE3"]},
        "armsInterventionsModule": {
            "armGroups": [
                {"label": "A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: X"]},
                {"label": "B"},
            ],
            "interventions": [
                {"type": "DRUG", "name": "X", "otherNames": ["X-1"]},
                {"type": "DRUG", "name": "Y"},
            ],
        },
    }
}


def test_parse_study_keeps_what_the_cohort_reads():
    t = parse_study(STUDY)
    assert t.nct_id == "NCT1" and t.first_posted == "2026-03-25" and t.start_date == "2026-04"
    assert t.phases == ["PHASE2", "PHASE3"] and t.conditions == ["Asthma"]
    assert t.interventions[0].other_names == ["X-1"] and t.interventions[1].other_names == []
    assert (
        t.arms[0].type == "EXPERIMENTAL"
        and t.arms[1].type is None
        and t.arms[1].intervention_names == []
    )


def test_a_record_with_no_first_posted_date_is_dropped_not_dated():
    broken = json.loads(json.dumps(STUDY))
    del broken["protocolSection"]["statusModule"]["studyFirstPostDateStruct"]
    assert parse_study(broken) is None
    assert parse_study({}) is None


def test_filter_names_the_through_date_and_both_phases():
    f = advanced_filter(date(2026, 12, 2))
    assert "RANGE[MIN,2026-12-02]" in f and "PHASE2 OR PHASE3" in f and "DRUG OR BIOLOGICAL" in f


class FakeSession:
    def __init__(self, pages):
        self.pages = pages
        self.calls = []

    def get(self, url, params, timeout):
        self.calls.append(dict(params))
        body = self.pages[len(self.calls) - 1]

        class Response:
            status_code = 200

            def json(self_inner):
                return body

        return Response()


def _study(n):
    s = json.loads(json.dumps(STUDY))
    s["protocolSection"]["identificationModule"]["nctId"] = f"NCT{n}"
    return s


def test_fetch_follows_page_tokens_and_reports_the_total(monkeypatch):
    monkeypatch.setattr("stage1.trials_fetch.time.sleep", lambda s: None)
    session = FakeSession(
        [
            {"totalCount": 3, "studies": [_study(1), _study(2)], "nextPageToken": "tok"},
            {"studies": [_study(3)]},
        ]
    )
    got = list(fetch_trials(date(2026, 12, 2), session=session))
    assert [t.nct_id for t, _ in got] == ["NCT1", "NCT2", "NCT3"]
    assert {total for _, total in got} == {3}
    assert session.calls[1]["pageToken"] == "tok" and "countTotal" not in session.calls[1]


def _trial(n, posted="2026-04-01"):
    return Trial(
        f"NCT{n}",
        "t",
        "X",
        ["PHASE2"],
        "2026-04",
        None,
        posted,
        ["c"],
        [Intervention("DRUG", "d", ["o"])],
        [Arm("a", "EXPERIMENTAL", ["Drug: d"])],
    )


def test_snapshot_round_trips_and_the_same_trials_give_the_same_bytes(tmp_path):
    trials = [_trial(2), _trial(1)]
    a, b = tmp_path / "a.jsonl.gz", tmp_path / "b.jsonl.gz"
    assert write_snapshot(trials, a) == 2
    write_snapshot(reversed(trials), b)
    assert sha256_file(a) == sha256_file(b)  # order and time do not change the hash
    back = list(read_trials(a))
    assert [t.nct_id for t in back] == ["NCT1", "NCT2"]
    assert back[0].interventions[0].other_names == ["o"] and back[0].arms[0].type == "EXPERIMENTAL"
    with gzip.open(a, "rt") as f:
        assert len(f.readlines()) == 2


def test_a_different_trial_changes_the_hash(tmp_path):
    write_snapshot([_trial(1)], tmp_path / "a.gz")
    write_snapshot([_trial(1, posted="2026-04-02")], tmp_path / "b.gz")
    assert sha256_file(tmp_path / "a.gz") != sha256_file(tmp_path / "b.gz")


# --- the audit -------------------------------------------------------------------------------


def _pair(n):
    from stage1.cohort import TrialRef

    ref = TrialRef(f"NCT{n}", "2026-04-01", True, "Asthma", "Drug", ())
    return Pair(
        ec_id=f"EC:{n}",
        drug_name=f"Drug{n}",
        drugbank_id=None,
        mondo_id=RA,
        disease_name="RA",
        group_id="1",
        group_name="ra",
        merged_node=False,
        group_size=1,
        development_disease=False,
        development_group=False,
        first_public="2026-04-01",
        first_trial=f"NCT{n}",
        n_trials=1,
        n_single_agent_trials=1,
        trials=[ref],
        earlier_trials=[],
        possible_earlier_trials=[],
        possible_first_public=None,
        related_disease_earlier_trials=[],
        retrospective=False,
        status="eligible",
        primary_reason=None,
        reasons=[],
        known_basis=[],
        matrix_trial_basis=[],
        matrix_scored=True,
        txgnn_drug_in_graph=True,
        txgnn_disease_in_graph=True,
    )


def test_sample_is_seeded_capped_and_order_independent():
    pairs = [_pair(n) for n in range(30)]
    a = draw_sample(pairs, 10, seed=1)
    assert [p.ec_id for p in a] == [p.ec_id for p in draw_sample(list(reversed(pairs)), 10, seed=1)]
    assert [p.ec_id for p in a] != [p.ec_id for p in draw_sample(pairs, 10, seed=2)]
    assert len(draw_sample(pairs, 100, seed=1)) == 30 and len({p.ec_id for p in a}) == 10


def test_sheet_carries_the_registry_words_and_blank_verdicts(tmp_path):
    pair = _pair(7)
    trial = Trial(
        "NCT7",
        "Title 7",
        "X",
        ["PHASE2"],
        None,
        None,
        "2026-04-01",
        ["Asthma", "Cough"],
        [Intervention("DRUG", "Drug", [])],
        [Arm("arm", "EXPERIMENTAL", ["Drug: Drug"])],
    )
    rows = sheet_rows([pair], {"NCT7": trial}, "hash-1")
    assert rows[0]["cohort_hash"] == "hash-1"
    assert rows[0]["conditions"] == "Asthma ; Cough" and rows[0]["mapped_drug"] == "EC:7 Drug7"
    assert rows[0]["drug_ok"] == rows[0]["disease_ok"] == rows[0]["tested_ok"] == ""
    write_sheet(rows, tmp_path / "s.csv")
    assert next(csv.reader((tmp_path / "s.csv").open())) == SHEET_COLUMNS


def _filled(tmp_path, verdicts, hashes=None):
    path = tmp_path / "f.csv"
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SHEET_COLUMNS)
        w.writeheader()
        for i, (d, s, t) in enumerate(verdicts, start=1):
            w.writerow(
                {c: "" for c in SHEET_COLUMNS}
                | {
                    "audit_id": i,
                    "cohort_hash": (hashes or ["h"] * len(verdicts))[i - 1],
                    "nct_id": f"NCT{i}",
                    "drug_ok": d,
                    "disease_ok": s,
                    "tested_ok": t,
                    "note": "why" if "n" in (d, s, t) else "",
                }
            )
    return path


def test_precision_counts_a_pair_correct_only_when_all_three_are_yes(tmp_path):
    path = _filled(
        tmp_path,
        [("y", "y", "y")] * 6
        + [("y", "y", "n"), ("n", "y", "y"), ("y", "unsure", "y"), ("y", "y", "unsure")],
    )
    out = score_sheet(path, judge="test")
    assert out["n_audited"] == 10 and out["judge"] == "test"
    assert out["pair_correct"]["y"] == 6 and out["pair_correct"]["precision"] == 0.6
    assert (
        out["drug_ok"]["y"] == 9 and out["disease_ok"]["unsure"] == 1 and out["tested_ok"]["n"] == 1
    )
    assert len(out["failures"]) == 4 and out["failures"][0]["verdicts"]["tested_ok"] == "n"
    low, high = out["pair_correct"]["wilson95"]
    assert low < 0.6 < high


@pytest.mark.parametrize("bad", ["", "yes", "Y", "maybe"])
def test_a_blank_or_unknown_verdict_is_an_error_not_a_pass(tmp_path, bad):
    with pytest.raises(ValueError):
        score_sheet(_filled(tmp_path, [("y", "y", "y"), (bad, "y", "y")]), judge="t")


def test_wilson_interval_known_values():
    low, high = wilson(81, 100)
    assert (round(low, 3), round(high, 3)) == (0.722, 0.875)
    assert wilson(0, 0) == (0.0, 0.0)
    assert wilson(10, 10)[1] == 1.0 and wilson(0, 10)[0] == 0.0


# --- the two small lookups the cohort added --------------------------------------------------


def test_resolve_exact_never_guesses_and_resolve_still_does(world):  # noqa: F811
    lookup = world[0].lookup
    assert lookup.resolve_exact("rheumatoid arthritis").status == "exact"
    assert lookup.resolve_exact("RA").status == "ambiguous"
    assert lookup.resolve_exact("rheumatoid arthritiss").status == "none"
    assert lookup.resolve_exact("   ").status == "none"
    assert lookup.resolve_exact("MONDO:0000001").status == "exact"
    assert lookup.resolve_exact("MONDO:9999999").status == "none"
    assert lookup.resolve("rheumatoid arthritiss").status == "close"  # 003a behaviour unchanged
    assert lookup.resolve("MONDO:9999999").status == "none"


def test_pair_status_reports_score_label_and_flags(world):  # noqa: F811
    store = world[0].store
    pairs = pd.DataFrame(
        [
            ("EC:1", "CHEBI:1", RA),  # scored, indications-list flag
            ("EC:2", "CHEBI:2", RA),  # scored with a trial flag and also a trained label
            ("EC:4", "CHEBI:4", RA),  # scored, nothing set
            ("EC:1", "CHEBI:1", "MONDO:0000004"),  # a label and no score (IPF)
            ("EC:4", "CHEBI:4", "MONDO:0000005"),  # nothing at all
        ],
        columns=["ec_id", "curie", "mondo"],
    )
    got = store.pair_status(pairs, (*KNOWN_FLAGS, "trial_sig_better")).set_index(["ec_id", "mondo"])
    assert got.loc[("EC:1", RA), "scored"] and got.loc[("EC:1", RA), "ec_indications_list"]
    assert (
        got.loc[("EC:2", RA), "label"] == "known_positive"
        and got.loc[("EC:2", RA), "trial_sig_better"]
    )
    assert got.loc[("EC:4", RA), "label"] is None or pd.isna(got.loc[("EC:4", RA), "label"])
    assert not got.loc[("EC:4", RA), "ec_indications_list"]
    ipf = got.loc[("EC:1", "MONDO:0000004")]
    assert not ipf["scored"] and ipf["label"] == "known_positive"
    none = got.loc[("EC:4", "MONDO:0000005")]
    assert not none["scored"] and pd.isna(none["label"]) and not none["ec_indications_list"]
    assert len(got) == 5


def test_a_sheet_must_name_exactly_one_cohort(tmp_path):
    ok = score_sheet(_filled(tmp_path, [("y", "y", "y")] * 2), judge="t")
    assert ok["cohort_hash"] == "h"
    with pytest.raises(ValueError):
        score_sheet(_filled(tmp_path, [("y", "y", "y")] * 2, hashes=["a", "b"]), judge="t")
    with pytest.raises(ValueError):
        score_sheet(_filled(tmp_path, [("y", "y", "y")] * 2, hashes=["", ""]), judge="t")


@pytest.mark.parametrize("text", ["=1+1", "+cmd", "-2", "@SUM(A1)", "\tx", "\rx"])
def test_registry_text_that_looks_like_a_formula_is_neutralised(tmp_path, text):
    from stage1.cohort import csv_safe

    assert csv_safe(text) == "'" + text
    trial = Trial(
        "NCT8",
        text,
        "X",
        ["PHASE2"],
        None,
        None,
        "2026-04-01",
        [text],
        [Intervention("DRUG", text, [])],
        [Arm(text, "EXPERIMENTAL", [])],
    )
    rows = sheet_rows([_pair(8)], {"NCT8": trial}, "h")
    write_sheet(rows, tmp_path / "s.csv")
    with (tmp_path / "s.csv").open(newline="") as f:
        cell = next(csv.DictReader(f))
    assert cell["title"] == "'" + text and cell["conditions"] == "'" + text


def test_ordinary_text_and_non_strings_are_untouched():
    from stage1.cohort import csv_safe

    assert csv_safe("Asthma") == "Asthma" and csv_safe("") == "" and csv_safe(7) == 7
    assert csv_safe(True) is True and csv_safe("a=b") == "a=b"
    assert csv_safe("MONDO:1 -x") == "MONDO:1 -x"
