"""013r: Gate B protocol v3, judge side (one judge, waived qualification, a refusal stops the run).

No network: every provider call goes through `FakeTransport`. The small manifest of gate_b_world.py
supplies the judge budget. v2's behaviour is checked beside v3's where the two differ.
"""

import dataclasses
import hashlib
import json
from pathlib import Path

import pytest
from gate_b_world import freeze_v3, raised_codes
from test_gate_b_judge import (
    ENV,
    GLM,
    OPUS,
    REVIEWER,
    FakeTransport,
    anthropic_body,
    reply_json,
)

from stage1.gate_b_judge import (
    JudgeRefused,
    StoppedCall,
    TransportError,
    _run_calls,
    call_model,
    check_panel,
    check_rubric,
    models_from_env,
    panel_flags,
    parse_support,
    plan_calls,
    prompt_hashes,
    require_qualified,
)

STAGE1 = Path(__file__).resolve().parents[1]
SPEC_V2 = json.loads((STAGE1 / "gate_b" / "protocol_spec.v2.json").read_text(encoding="utf-8"))
SPEC_V3 = json.loads((STAGE1 / "gate_b" / "protocol_spec.v3.json").read_text(encoding="utf-8"))
PINS = {
    "claim_support": "4343e8077ba9897843132e3fc5953aec395618838d856aad74d65e5db6cdcc23",
    "reference_contradiction": "e6bdade90e10c4c6571d924abda714bed2594eddc47fa7c54055c69e9665a5fe",
    "contradiction_review": "11042f395e0c1163a74810917905f96b1ee987afd03bfa0d7851dc742e107166",
}
MODELS = {"judge_1": OPUS, "d2_reviewer": REVIEWER}
V3_ENV = {
    "GATE_B_JUDGE_1": "anthropic:claude-opus-5-5",
    "GATE_B_D2_REVIEWER": "anthropic:claude-opus-5-5",
}


def require(models=MODELS, hashes=PINS, spec=SPEC_V3, records=()) -> None:
    require_qualified(
        models, list(records), prompt_hashes=hashes, spec=spec, first_held_out_judged_at=None
    )


# --- (a) the waiver --------------------------------------------------------------------------


def test_the_waived_judge_is_accepted_without_any_record():
    require()


def test_a_reviewer_outside_the_waiver_is_refused_not_waived():
    other = dataclasses.replace(REVIEWER, api_id="claude-sonnet-5-5")
    assert raised_codes(lambda: require({"judge_1": OPUS, "d2_reviewer": other})) == {"not_waived"}


@pytest.mark.parametrize(
    "judge",
    [
        dataclasses.replace(OPUS, api_id="claude-opus-5-6"),
        dataclasses.replace(OPUS, effort="medium"),
        dataclasses.replace(OPUS, provider="openai", api_id="gpt-5.6-terra", family="gpt"),
    ],
    ids=["other_model", "other_effort", "other_provider"],
)
def test_an_unlisted_judge_is_refused_not_waived(judge):
    assert raised_codes(lambda: require({"judge_1": judge, "d2_reviewer": REVIEWER})) == {
        "not_waived"
    }


# --- (b) the pinned prompts ------------------------------------------------------------------


def test_the_pins_are_the_files_the_spec_names():
    assert prompt_hashes(SPEC_V3) == PINS


def test_a_changed_prompt_is_refused_prompt_hash():
    changed = {**PINS, "claim_support": "0" * 64}
    assert raised_codes(lambda: require(hashes=changed)) == {"prompt_hash"}


def test_an_unlisted_model_is_refused_before_the_prompts_are_compared():
    judge = dataclasses.replace(OPUS, effort="low")
    found = raised_codes(
        lambda: require({"judge_1": judge, "d2_reviewer": REVIEWER}, {**PINS, "claim_support": ""})
    )
    assert found == {"not_waived"}


def test_v2_still_needs_a_qualification_record():
    """Under the v2 spec the same call is `unqualified`: nothing about v2 was loosened."""
    panel = {**MODELS, "judge_2": GLM}
    hashes = prompt_hashes(SPEC_V2)
    assert raised_codes(lambda: require(panel, hashes, SPEC_V2)) == {"unqualified"}


# --- (c) a refusal stops the run -------------------------------------------------------------

REFUSAL = anthropic_body("I can't help with that.", stop_reason="refusal")


def run_one(spec, script, log_path):
    transport = FakeTransport(script)
    items = [{"index": i, "dataset": "d", "control": False} for i in range(len(script))]
    with open(log_path, "x", encoding="utf-8") as log:
        _run_calls(
            spec,
            {"judge_1": OPUS},
            items,
            ["a prompt"] * len(items),
            transport=transport,
            env=ENV,
            sleep=transport.sleeps.append,
            log=log,
        )
    return transport


def logged(path: Path) -> list[dict]:
    return [json.loads(line)["call"] for line in path.read_text(encoding="utf-8").splitlines()]


def test_a_refusal_raises_judge_refused_with_its_message():
    transport = FakeTransport([REFUSAL])
    with pytest.raises(JudgeRefused) as error:
        call_model(
            OPUS, "p", spec=SPEC_V3, transport=transport, env=ENV, sleep=transport.sleeps.append
        )
    assert str(error.value) == "Refused by the judge model"
    assert isinstance(error.value, StoppedCall)
    assert error.value.call["outcome"] == "refused"
    assert error.value.call["text"] == "I can't help with that."
    assert len(transport.calls) == 1  # never retried


def test_the_run_keeps_every_reply_and_the_refused_call_then_stops(tmp_path):
    script = [anthropic_body(reply_json("entailed")), REFUSAL, anthropic_body(reply_json("x"))]
    path = tmp_path / "calls.jsonl"
    with pytest.raises(JudgeRefused):
        run_one(SPEC_V3, script, path)
    calls = logged(path)
    assert [c["outcome"] for c in calls] == ["ok", "refused"]  # the third reply was never asked


def test_a_refusal_on_the_retry_is_carried_with_its_two_attempts():
    transport = FakeTransport([TransportError("timeout"), REFUSAL])
    with pytest.raises(JudgeRefused) as error:
        call_model(
            OPUS, "p", spec=SPEC_V3, transport=transport, env=ENV, sleep=transport.sleeps.append
        )
    assert (error.value.call["attempts"], error.value.call["outcome"]) == (2, "refused")


def test_under_v2_the_same_reply_is_cannot_tell_and_the_run_goes_on(tmp_path):
    script = [REFUSAL, anthropic_body(reply_json("entailed"))]
    path = tmp_path / "calls.jsonl"
    run_one(SPEC_V2, script, path)
    calls = logged(path)
    assert [c["outcome"] for c in calls] == ["refused", "ok"]
    assert parse_support(calls[0]) == ("cannot_tell", "refused")


def test_an_output_cap_or_unparsable_reply_is_still_cannot_tell_under_v3(tmp_path):
    script = [
        anthropic_body("cut off", stop_reason="max_tokens"),
        anthropic_body("not json"),
    ]
    path = tmp_path / "calls.jsonl"
    run_one(SPEC_V3, script, path)
    labels = [parse_support(c) for c in logged(path)]
    assert labels == [("cannot_tell", "output_cap"), ("cannot_tell", "unparsable")]


# --- (d) families ----------------------------------------------------------------------------


def test_a_glm_generator_is_allowed_with_the_claude_judge():
    check_panel(MODELS, generator_provider="glm", spec=SPEC_V3)
    check_panel(MODELS, generator_provider="openai", spec=SPEC_V3)


def test_a_claude_generator_is_refused_judge_family():
    assert raised_codes(
        lambda: check_panel(MODELS, generator_provider="anthropic", spec=SPEC_V3)
    ) == {"judge_family"}


def test_the_v3_roles_are_one_judge_and_the_reviewer():
    models = models_from_env(SPEC_V3, V3_ENV)
    assert set(models) == {"judge_1", "d2_reviewer"}
    assert models["judge_1"] == OPUS
    check_rubric(SPEC_V3)


def test_a_missing_judge_env_is_refused():
    only_reviewer = {"GATE_B_D2_REVIEWER": V3_ENV["GATE_B_D2_REVIEWER"]}
    assert raised_codes(lambda: models_from_env(SPEC_V3, only_reviewer)) == {"judge_config"}


# --- (e) one judge's label -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("label", "flagged"),
    [("entailed", False), ("partly_entailed", True), ("not_entailed", True), ("cannot_tell", True)],
)
def test_the_single_judges_label_decides(label, flagged):
    assert panel_flags([label]) is flagged


def test_a_plan_above_the_line_is_refused_before_any_call():
    manifest, _, _, _ = freeze_v3()
    line = {row["name"]: row["calls"] for row in manifest["judge_budget"]["lines"]}
    plan_calls(manifest, "d1_claims", line["d1_claims"])
    assert raised_codes(lambda: plan_calls(manifest, "d1_claims", line["d1_claims"] + 1)) == {
        "over_budget"
    }
    assert raised_codes(lambda: plan_calls(manifest, "qualification", 1)) == {"schema"}


def test_no_judge_line_is_planned_for_a_second_model():
    assert {line["models"] for line in SPEC_V3["judge_budget"]["lines"]} == {1}


def test_the_waiver_evidence_files_match_their_pinned_hashes():
    root = STAGE1.parents[1]
    for item in SPEC_V3["judges"]["qualification_waiver"]["evidence"]:
        assert hashlib.sha256((root / item["path"]).read_bytes()).hexdigest() == item["sha256"]
