"""013r: the Gate B judge (gate_b_judge) under protocol v3: one judge, qualification waived, a
provider refusal stops the run.

No network: every provider call goes through `FakeTransport`. The spec is the real
`protocol_spec.v3.json`; the small manifest of gate_b_world.py supplies the judge budget.
"""

import copy
import dataclasses
import hashlib
import json
from pathlib import Path
from statistics import NormalDist

import pytest
import requests
from gate_b_world import freeze_v3, raised_codes

from stage1.gate_b_judge import (
    PROVIDER_FAMILIES,
    HttpError,
    JudgeDrift,
    JudgeRefused,
    ModelConfig,
    ProviderRefused,
    StoppedCall,
    TransportError,
    call_model,
    check_panel,
    check_rubric,
    gate_outcome,
    generator_family,
    http_transport,
    models_from_env,
    parse_support,
    plan_calls,
    prompt_hashes,
    render_claim_support,
    require_waived,
    standing,
    strict_interval,
    unsupported,
)
from stage1.gate_b_protocol import ProtocolError

STAGE1 = Path(__file__).resolve().parents[1]
REPO_ROOT = STAGE1.parents[1]
SPEC = json.loads((STAGE1 / "gate_b" / "protocol_spec.v3.json").read_text(encoding="utf-8"))

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ZAI_URL = "https://api.z.ai/api/paas/v4/chat/completions"
ENV = {"ANTHROPIC_API_KEY": "test-key-anthropic", "GLM_API_KEY": "test-key-glm"}
V3_ENV = {
    "GATE_B_JUDGE_1": "anthropic:claude-opus-5-5",
    "GATE_B_D2_REVIEWER": "anthropic:claude-opus-5-5",
}
OPUS = ModelConfig(
    role="judge_1", provider="anthropic", api_id="claude-opus-5-5", family="claude", effort="high"
)
# Not a v3 judge: kept so the Z.ai transport code, which call_model still carries, stays checked.
GLM = ModelConfig(role="judge_2", provider="zai", api_id="glm-5.3", family="glm", effort="high")
REVIEWER = dataclasses.replace(OPUS, role="d2_reviewer")
MODELS = {"judge_1": OPUS, "d2_reviewer": REVIEWER}
ARMS = ["full_dossier", "candidate_table_alone"]
FORBIDDEN = [*ARMS, "openai", "gpt-5.6-terra"]
TEMPLATE = "Claim:\n{{claim}}\n\nPassages:\n{{passages}}\n"
NON_BMP = "\U0001f600"  # one code point, two UTF-16 units
Z95 = NormalDist().inv_cdf(0.975)
PINS = {
    "claim_support": "4343e8077ba9897843132e3fc5953aec395618838d856aad74d65e5db6cdcc23",
    "reference_contradiction": "e6bdade90e10c4c6571d924abda714bed2594eddc47fa7c54055c69e9665a5fe",
    "contradiction_review": "11042f395e0c1163a74810917905f96b1ee987afd03bfa0d7851dc742e107166",
}


def own_wilson(k: int, n: int) -> tuple[float, float]:
    """The Wilson 95% interval, written here so the tests do not trust the code's own."""
    p = k / n
    denominator = 1 + Z95**2 / n
    centre = (p + Z95**2 / (2 * n)) / denominator
    half = Z95 * (p * (1 - p) / n + Z95**2 / (4 * n * n)) ** 0.5 / denominator
    return centre - half, centre + half


def utf16_units(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def reply_json(label: str) -> str:
    return json.dumps({"label": label, "reason": "because"})


def anthropic_body(
    text: str, *, model: str = "claude-opus-5-5", stop_reason: str = "end_turn"
) -> dict:
    return {
        "id": "msg_test",
        "type": "message",
        "role": "assistant",
        "model": model,
        "content": [
            {"type": "thinking", "thinking": "weighing the passages", "signature": "sig"},
            {"type": "text", "text": text},
        ],
        "stop_reason": stop_reason,
        "usage": {"input_tokens": 120, "output_tokens": 45},
    }


def zai_body(text: str, *, model: str = "glm-5.3", finish_reason: str = "stop") -> dict:
    return {
        "id": "chatcmpl-test",
        "model": model,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": text, "reasoning_content": "hm"},
                "finish_reason": finish_reason,
            }
        ],
        "usage": {"prompt_tokens": 130, "completion_tokens": 55, "total_tokens": 185},
    }


class FakeTransport:
    """Plays back scripted replies: a dict is returned, an exception raised. Records every call."""

    def __init__(self, script: list) -> None:
        self.script = list(script)
        self.calls: list[tuple[str, dict, dict, float]] = []
        self.sleeps: list[float] = []

    def __call__(self, url: str, headers: dict, body: dict, timeout: float) -> dict:
        self.calls.append((url, copy.deepcopy(headers), copy.deepcopy(body), timeout))
        assert self.script, "more attempts than the test scripted"
        step = self.script.pop(0)
        if isinstance(step, BaseException):
            raise step
        return copy.deepcopy(step)


def run_call(
    model: ModelConfig, script: list, prompt: str = "a prompt"
) -> tuple[dict, FakeTransport]:
    transport = FakeTransport(script)
    record = call_model(
        model, prompt, spec=SPEC, transport=transport, env=ENV, sleep=transport.sleeps.append
    )
    return record, transport


# --- Families ----------------------------------------------------------------------------------


def test_provider_families_are_the_interface_map():
    assert PROVIDER_FAMILIES == {"anthropic": "claude", "zai": "glm", "openai": "gpt"}


def test_generator_family_reads_the_spec():
    assert generator_family("openai", SPEC) == "gpt"
    assert generator_family("glm", SPEC) == "glm"
    assert raised_codes(lambda: generator_family("mistral", SPEC)) == {"judge_family"}


def test_a_glm_or_openai_generator_is_allowed_with_the_claude_judge():
    check_panel(MODELS, generator_provider="glm", spec=SPEC)
    check_panel(MODELS, generator_provider="openai", spec=SPEC)


def test_a_claude_generator_is_refused_judge_family():
    assert raised_codes(lambda: check_panel(MODELS, generator_provider="anthropic", spec=SPEC)) == {
        "judge_family"
    }


def test_reviewer_in_the_generator_family_is_refused():
    gpt_reviewer = ModelConfig(
        role="d2_reviewer", provider="openai", api_id="gpt-5.6-terra", family="gpt", effort="high"
    )
    models = {**MODELS, "d2_reviewer": gpt_reviewer}
    assert raised_codes(lambda: check_panel(models, generator_provider="openai", spec=SPEC)) == {
        "judge_family"
    }


def test_unknown_generator_provider_is_refused():
    assert raised_codes(lambda: check_panel(MODELS, generator_provider="mistral", spec=SPEC)) == {
        "judge_family"
    }


# --- Models from env ---------------------------------------------------------------------------


def test_models_from_env_reads_one_judge_and_the_reviewer():
    models = models_from_env(SPEC, V3_ENV)
    assert models == MODELS
    check_rubric(SPEC)


def test_models_effort_comes_from_the_spec():
    spec = copy.deepcopy(SPEC)
    spec["judges"]["effort"] = "max"
    models = models_from_env(spec, V3_ENV)
    assert {model.effort for model in models.values()} == {"max"}


@pytest.mark.parametrize(
    "env",
    [
        {k: v for k, v in V3_ENV.items() if k != "GATE_B_JUDGE_1"},
        {**V3_ENV, "GATE_B_JUDGE_1": "claude-opus-5-5"},
        {**V3_ENV, "GATE_B_JUDGE_1": "anthropic:"},
        {**V3_ENV, "GATE_B_JUDGE_1": ":claude-opus-5-5"},
        {**V3_ENV, "GATE_B_JUDGE_1": "mistral:large"},
        {**V3_ENV, "GATE_B_D2_REVIEWER": ""},
    ],
    ids=["missing", "no_colon", "no_api_id", "no_provider", "unknown_provider", "empty"],
)
def test_missing_or_malformed_env_is_judge_config(env):
    assert raised_codes(lambda: models_from_env(SPEC, env)) == {"judge_config"}


# --- The waiver --------------------------------------------------------------------------------


def require(models=MODELS, hashes=PINS) -> None:
    require_waived(models, prompt_hashes=hashes, spec=SPEC)


def test_the_waived_pair_is_accepted():
    require()


def test_a_reviewer_outside_the_waiver_is_refused_not_waived():
    other = dataclasses.replace(REVIEWER, api_id="claude-sonnet-5-5")
    assert raised_codes(lambda: require({"judge_1": OPUS, "d2_reviewer": other})) == {"not_waived"}


@pytest.mark.parametrize(
    "judge",
    [
        dataclasses.replace(OPUS, api_id="claude-opus-5-6"),
        dataclasses.replace(OPUS, effort="medium"),
        dataclasses.replace(OPUS, provider="zai"),  # the waived api id, under another provider
        dataclasses.replace(OPUS, provider="openai", api_id="gpt-5.6-terra", family="gpt"),
    ],
    ids=["other_model", "other_effort", "same_api_id_other_provider", "other_provider_and_model"],
)
def test_an_unlisted_judge_is_refused_not_waived(judge):
    assert raised_codes(lambda: require({"judge_1": judge, "d2_reviewer": REVIEWER})) == {
        "not_waived"
    }


def test_a_changed_prompt_is_refused_prompt_hash():
    changed = {**PINS, "claim_support": "0" * 64}
    assert raised_codes(lambda: require(hashes=changed)) == {"prompt_hash"}


def test_an_unlisted_model_is_refused_before_the_prompts_are_compared():
    judge = dataclasses.replace(OPUS, effort="low")
    found = raised_codes(
        lambda: require({"judge_1": judge, "d2_reviewer": REVIEWER}, {**PINS, "claim_support": ""})
    )
    assert found == {"not_waived"}


def test_the_pins_are_the_files_the_spec_names():
    assert prompt_hashes(SPEC) == PINS
    files = SPEC["judges"]["prompts"]["files"]
    for entry in files:
        expected = hashlib.sha256((REPO_ROOT / entry["path"]).read_bytes()).hexdigest()
        assert PINS[entry["role"]] == expected


def test_the_waiver_evidence_files_match_their_pinned_hashes():
    for item in SPEC["judges"]["qualification_waiver"]["evidence"]:
        assert hashlib.sha256((REPO_ROOT / item["path"]).read_bytes()).hexdigest() == item["sha256"]


# --- Provider calls: request shape, drift ------------------------------------------------------


def test_anthropic_request_and_ok_reply():
    record, transport = run_call(OPUS, [anthropic_body(reply_json("entailed"))], prompt="P")
    [(url, headers, body, timeout)] = transport.calls
    assert url == ANTHROPIC_URL
    assert headers["x-api-key"] == ENV["ANTHROPIC_API_KEY"]
    assert headers["anthropic-version"] == "2023-06-01"
    assert body["model"] == "claude-opus-5-5"
    assert body["max_tokens"] == SPEC["judges"]["calls"]["output_tokens_max"]
    assert body["thinking"] == {"type": "adaptive"}
    assert body["output_config"] == {"effort": "high"}
    assert body["messages"] == [{"role": "user", "content": "P"}]
    assert timeout == SPEC["judges"]["calls"]["timeout_seconds"]
    assert record["outcome"] == "ok"
    assert record["attempts"] == 1
    assert record["text"] == reply_json("entailed")
    assert record["returned_model"] == "claude-opus-5-5"
    assert (record["input_tokens"], record["output_tokens"]) == (120, 45)
    assert record["prompt_sha256"] == hashlib.sha256(b"P").hexdigest()
    assert record["raw"] == anthropic_body(reply_json("entailed"))
    assert (record["role"], record["provider"], record["api_id"], record["effort"]) == (
        "judge_1",
        "anthropic",
        "claude-opus-5-5",
        "high",
    )
    assert parse_support(record) == ("entailed", "ok")


def test_zai_request_and_ok_reply():
    record, transport = run_call(GLM, [zai_body(reply_json("not_entailed"))], prompt="P")
    [(url, headers, body, timeout)] = transport.calls
    assert url == ZAI_URL
    assert headers["Authorization"] == f"Bearer {ENV['GLM_API_KEY']}"
    assert body["model"] == "glm-5.3"
    assert body["max_tokens"] == SPEC["judges"]["calls"]["output_tokens_max"]
    assert body["thinking"] == {"type": "enabled"}
    assert body["reasoning_effort"] == "high"
    assert body["messages"] == [{"role": "user", "content": "P"}]
    assert timeout == SPEC["judges"]["calls"]["timeout_seconds"]
    assert record["outcome"] == "ok"
    assert record["returned_model"] == "glm-5.3"
    assert (record["input_tokens"], record["output_tokens"]) == (130, 55)
    assert parse_support(record) == ("not_entailed", "ok")


@pytest.mark.parametrize(
    ("model", "body"),
    [
        (OPUS, anthropic_body(reply_json("entailed"), model="claude-opus-5-6")),
        (GLM, zai_body(reply_json("entailed"), model="glm-5.2")),
    ],
    ids=["anthropic", "zai"],
)
def test_returned_model_other_than_api_id_is_judge_drift(model, body):
    assert raised_codes(lambda: run_call(model, [body])) == {"judge_drift"}
    transport = FakeTransport([body])
    with pytest.raises(JudgeDrift) as error:
        call_model(
            model, "P", spec=SPEC, transport=transport, env=ENV, sleep=transport.sleeps.append
        )
    assert isinstance(error.value, ProtocolError)
    call = error.value.call  # the paid reply is kept
    assert call["outcome"] == "judge_drift"
    assert call["returned_model"] == body["model"]
    assert call["raw"] == body
    assert call["text"] == reply_json("entailed")
    assert call["input_tokens"] > 0
    assert call["output_tokens"] > 0


def test_drift_on_the_retry_still_stops_the_run():
    script = [TransportError("timeout"), anthropic_body(reply_json("entailed"), model="other")]
    assert raised_codes(lambda: run_call(OPUS, script)) == {"judge_drift"}


# --- Labels: parsing and failures --------------------------------------------------------------


@pytest.mark.parametrize("label", SPEC["annotators"]["rubric"]["support_labels"])
def test_each_support_label_parses_with_surrounding_whitespace(label):
    record, _ = run_call(OPUS, [anthropic_body("\n  " + reply_json(label) + "\n")])
    assert parse_support(record) == (label, "ok")


@pytest.mark.parametrize(
    "text",
    [
        "entailed",
        "Answer: " + reply_json("entailed"),
        reply_json("entailed") + " I am sure.",
        json.dumps({"label": "supported", "reason": "x"}),
        json.dumps({"label": "entailed"}),
        json.dumps({"label": "entailed", "reason": 3}),
        json.dumps({"label": "entailed", "reason": "r", "confidence": 0.9}),
        json.dumps(["entailed", "x"]),
        reply_json("entailed") + reply_json("entailed"),
        "",
    ],
    ids=[
        "bare_word",
        "prefix",
        "suffix",
        "unknown_label",
        "no_reason",
        "reason_not_str",
        "extra_key",
        "not_object",
        "two_objects",
        "empty",
    ],
)
def test_unparsable_reply_is_cannot_tell(text):
    record, _ = run_call(OPUS, [anthropic_body(text)])
    assert record["outcome"] == "ok"
    label, reason = parse_support(record)
    assert (label, reason) == ("cannot_tell", "unparsable")
    assert unsupported(label)


@pytest.mark.parametrize(
    ("model", "body", "outcome"),
    [
        (OPUS, anthropic_body('{"label": "entail', stop_reason="max_tokens"), "output_cap"),
        (GLM, zai_body('{"label": "entail', finish_reason="length"), "output_cap"),
        (OPUS, anthropic_body(reply_json("entailed"), stop_reason="pause_turn"), "stop_pause_turn"),
        (GLM, zai_body(reply_json("entailed"), finish_reason="tool_calls"), "stop_tool_calls"),
    ],
    ids=["anthropic_max_tokens", "zai_length", "anthropic_pause_turn", "zai_tool_calls"],
)
def test_output_cap_and_unknown_stop_are_cannot_tell_and_never_retried(model, body, outcome):
    record, transport = run_call(model, [body, body])
    assert len(transport.calls) == 1
    assert record["attempts"] == 1
    assert record["outcome"] == outcome
    assert record["raw"] == body
    assert parse_support(record) == ("cannot_tell", outcome)


@pytest.mark.parametrize("label", ["entailed", "partly_entailed", "not_entailed", "cannot_tell"])
def test_the_single_judges_label_decides_unsupported(label):
    assert unsupported(label) is (label != "entailed")


@pytest.mark.parametrize("model", [OPUS, GLM], ids=["anthropic", "zai"])
def test_two_transport_errors_are_transport_failed(model):
    record, transport = run_call(model, [TransportError("timeout"), TransportError("503")])
    assert len(transport.calls) == 1 + SPEC["judges"]["calls"]["transport_retries_max"] == 2
    assert record["attempts"] == 2
    assert record["outcome"] == "transport_failed"
    assert record["raw"] is None
    label, reason = parse_support(record)
    assert (label, reason) == ("cannot_tell", "transport_failed")
    assert unsupported(label)


def test_one_transport_error_then_success_is_ok_with_two_attempts():
    body = zai_body(reply_json("entailed"))
    record, transport = run_call(GLM, [TransportError("connection reset"), body])
    assert len(transport.calls) == 2
    assert transport.calls[0][2] == transport.calls[1][2]
    assert record["attempts"] == 2
    assert record["outcome"] == "ok"
    assert record["raw"] == body
    assert parse_support(record) == ("entailed", "ok")


def test_http_400_is_stored_and_not_retried():
    error_body = {"error": {"type": "invalid_request_error", "message": "bad"}}
    record, transport = run_call(OPUS, [HttpError(400, error_body), anthropic_body("x")])
    assert len(transport.calls) == 1
    assert record["attempts"] == 1
    assert record["outcome"] == "http_400"
    assert parse_support(record) == ("cannot_tell", "http_400")


@pytest.mark.parametrize("status", [401, 402, 403, 404])
def test_auth_or_billing_error_stops_the_run(status):
    error_body = {"error": {"type": "authentication_error", "message": "no"}}
    transport = FakeTransport([HttpError(status, error_body), anthropic_body("x")])
    with pytest.raises(ProviderRefused) as error:
        call_model(
            OPUS, "a prompt", spec=SPEC, transport=transport, env=ENV, sleep=lambda seconds: None
        )
    assert isinstance(error.value, ProtocolError)
    assert {violation.split(":")[0] for violation in error.value.violations} == {"provider_refused"}
    assert len(transport.calls) == 1
    assert error.value.call["outcome"] == f"http_{status}"
    assert error.value.call["raw"] == error_body
    assert error.value.call["attempts"] == 1


def test_zai_network_error_finish_is_retried_once():
    failed = zai_body("", finish_reason="network_error")
    record, transport = run_call(GLM, [failed, zai_body(reply_json("entailed"))])
    assert len(transport.calls) == 2
    assert (record["outcome"], record["attempts"]) == ("ok", 2)
    record, transport = run_call(GLM, [failed, failed, zai_body(reply_json("entailed"))])
    assert len(transport.calls) == 2
    assert (record["outcome"], record["attempts"]) == ("transport_failed", 2)
    assert parse_support(record) == ("cannot_tell", "transport_failed")


def test_whole_float_token_counts_are_accepted():
    body = anthropic_body(reply_json("entailed"))
    body["usage"] = {"input_tokens": 120.0, "output_tokens": 45.0}
    record, _ = run_call(OPUS, [body])
    assert (record["input_tokens"], record["output_tokens"]) == (120, 45)
    body = zai_body(reply_json("entailed"))
    body["usage"] = {"prompt_tokens": 130.0, "completion_tokens": 55.0, "total_tokens": 185.0}
    record, _ = run_call(GLM, [body])
    assert (record["input_tokens"], record["output_tokens"]) == (130, 55)


@pytest.mark.parametrize(
    ("model", "body"),
    [(OPUS, anthropic_body(reply_json("entailed"))), (GLM, zai_body(reply_json("entailed")))],
    ids=["anthropic", "zai"],
)
def test_call_record_stores_the_request_without_the_key(model, body):
    record, transport = run_call(model, [body])
    assert record["request"] == transport.calls[0][2]
    stored_text = json.dumps(record)
    for key in ENV.values():
        assert key not in stored_text
    if model.provider == "zai":
        assert not {"temperature", "top_p", "do_sample"} & set(record["request"])


@pytest.mark.parametrize(
    ("model", "body"),
    [
        (OPUS, {"model": "claude-opus-5-5", "stop_reason": "end_turn"}),
        (GLM, {"model": "glm-5.3", "usage": {"prompt_tokens": 1, "completion_tokens": 1}}),
    ],
    ids=["anthropic_no_content", "zai_no_choices"],
)
def test_malformed_body_is_stored_and_not_retried(model, body):
    record, transport = run_call(model, [body, body])
    assert len(transport.calls) == 1
    assert (record["outcome"], record["attempts"]) == ("malformed_response", 1)
    assert record["raw"] == body
    assert parse_support(record) == ("cannot_tell", "malformed_response")


# --- A refusal stops the run -------------------------------------------------------------------

REFUSAL = anthropic_body("I can't help with that.", stop_reason="refusal")


@pytest.mark.parametrize(
    ("model", "body"),
    [
        (OPUS, REFUSAL),
        (GLM, zai_body("I can't help with that.", finish_reason="sensitive")),
    ],
    ids=["anthropic_refusal", "zai_sensitive"],
)
def test_a_refusal_raises_judge_refused_with_its_message_and_keeps_the_call(model, body):
    transport = FakeTransport([body, body])
    with pytest.raises(JudgeRefused) as error:
        call_model(
            model, "p", spec=SPEC, transport=transport, env=ENV, sleep=transport.sleeps.append
        )
    assert str(error.value) == "Refused by the judge model"
    assert isinstance(error.value, StoppedCall)
    call = error.value.call
    assert call["outcome"] == "refused"
    assert call["text"] == "I can't help with that."
    assert call["raw"] == body
    assert call["attempts"] == 1
    assert len(transport.calls) == 1  # never retried
    assert parse_support(call) == ("cannot_tell", "refused")


def test_a_refusal_with_a_valid_label_still_raises():
    body = anthropic_body(reply_json("entailed"), stop_reason="refusal")
    with pytest.raises(JudgeRefused):
        run_call(OPUS, [body])


def test_a_refusal_on_the_retry_is_carried_with_its_two_attempts():
    transport = FakeTransport([TransportError("timeout"), REFUSAL])
    with pytest.raises(JudgeRefused) as error:
        call_model(
            OPUS, "p", spec=SPEC, transport=transport, env=ENV, sleep=transport.sleeps.append
        )
    assert (error.value.call["attempts"], error.value.call["outcome"]) == (2, "refused")


# --- Rendering and blinding --------------------------------------------------------------------


def render(item: dict, forbidden: list[str] = FORBIDDEN) -> str:
    return render_claim_support(TEMPLATE, item, spec=SPEC, forbidden=forbidden)


def item_of(claim: str = "Drug X lowers serum urate.", passages: list[str] | None = None) -> dict:
    return {
        "claim": claim,
        "passages": ["Drug X lowered urate in a trial."] if passages is None else passages,
    }


@pytest.mark.parametrize("extra", ["arm", "generator", "other_label", "score"])
def test_item_with_an_extra_key_is_blinding(extra):
    item = {**item_of(), extra: "x"}
    assert raised_codes(lambda: render(item)) == {"blinding"}


def test_item_missing_a_key_is_refused():
    with pytest.raises(ProtocolError):
        render({"claim": "c"})


@pytest.mark.parametrize(
    "item",
    [
        item_of(claim="Per the FULL_DOSSIER arm, drug X lowers urate."),
        item_of(passages=["ok passage", "see candidate_table_alone"]),
        item_of(claim="GPT-5.6-Terra says drug X lowers urate."),
        item_of(passages=["Written by OpenAI."]),
    ],
    ids=["arm_in_claim", "arm_in_passage", "model_id_in_claim", "provider_in_passage"],
)
def test_prompt_carrying_arm_or_generator_is_blinding(item):
    assert raised_codes(lambda: render(item)) == {"blinding"}


def test_needle_in_the_template_is_blinding():
    template = "You judge the full_dossier arm.\n" + TEMPLATE
    assert raised_codes(
        lambda: render_claim_support(template, item_of(), spec=SPEC, forbidden=FORBIDDEN)
    ) == {"blinding"}


def test_eight_passages_go_in_one_prompt_numbered():
    passages = [f"passage text number {i}" for i in range(1, 9)]
    prompt = render(item_of(passages=passages))
    assert "Drug X lowers serum urate." in prompt
    positions = [prompt.index(f"[{i}]") for i in range(1, 9)]
    assert positions == sorted(positions)
    for i, passage in enumerate(passages, 1):
        assert passage in prompt
        assert prompt.index(passage) > positions[i - 1]
    assert "[9]" not in prompt
    assert "{{" not in prompt


@pytest.mark.parametrize(
    "item",
    [
        item_of(passages=[f"passage {i}" for i in range(9)]),
        item_of(passages=[]),
        item_of(passages=["short", NON_BMP + "a" * 1999]),
        item_of(claim=NON_BMP + "c" * 999),
    ],
    ids=["nine_passages", "no_passage", "passage_2001_units", "claim_1001_units"],
)
def test_over_a_cap_is_item_refused(item):
    if item["passages"] and len(item["passages"]) == 2:
        long = item["passages"][1]
        assert (len(long), utf16_units(long)) == (2000, 2001)  # code points pass, units do not
    assert raised_codes(lambda: render(item)) == {"item_refused"}


def test_passage_of_2000_units_and_claim_of_1000_units_are_accepted():
    passage = NON_BMP + "a" * 1998
    claim = NON_BMP + "c" * 998
    assert utf16_units(passage) == SPEC["judges"]["inputs"]["passage_chars_max"]
    assert utf16_units(claim) == SPEC["judges"]["inputs"]["claim_chars_max"]
    prompt = render(item_of(claim=claim, passages=[passage]))
    assert passage in prompt  # never truncated
    assert claim in prompt


def test_prompt_header_is_not_sent():
    template = (
        "<!--\nPlaceholders: {{claim}} and {{passages}}. HEADER-ONLY-NOTE\n-->\n\n" + TEMPLATE
    )
    prompt = render_claim_support(template, item_of(), spec=SPEC, forbidden=FORBIDDEN)
    assert "HEADER-ONLY-NOTE" not in prompt
    assert "<!--" not in prompt
    assert prompt.startswith("Claim:\n")


def test_placeholder_in_a_claim_is_not_expanded():
    item = item_of(claim="Drug X {{passages}} lowers urate.", passages=["P one {{claim}} text."])
    prompt = render(item)
    assert "Drug X {{passages}} lowers urate." in prompt
    assert "P one {{claim}} text." in prompt
    assert prompt.count("P one") == 1
    assert prompt.count("Drug X") == 1


# --- Outcome order and the strict interval -----------------------------------------------------


@pytest.mark.parametrize(
    ("errors", "audited", "outcome"),
    [
        (30, 150, "reject"),
        (0, 150, "insufficient_evidence"),
        (11, 200, "pass"),
        (12, 200, "reject"),
    ],
)
def test_outcome_order_on_wilson(errors, audited, outcome):
    low, high = own_wilson(errors, audited)
    assert gate_outcome(low=low, high=high, audited=audited, minimum=200, limit=0.10) == outcome


def test_outcome_bounds_land_where_the_contract_says():
    assert own_wilson(30, 150)[0] > 0.10
    assert own_wilson(11, 200)[1] < 0.10 < own_wilson(12, 200)[1]


@pytest.mark.parametrize(
    ("low", "high"), [(0.2, 0.1), (-0.01, 0.1), (0.05, 1.01)], ids=["crossed", "below_0", "above_1"]
)
def test_gate_outcome_refuses_a_broken_interval(low, high):
    with pytest.raises(AssertionError):
        gate_outcome(low=low, high=high, audited=200, minimum=200, limit=0.10)


def strict(cases: list[list[bool]]) -> tuple[float, float, float]:
    return strict_interval(cases, spec=SPEC)


def test_strict_interval_point_is_the_pooled_rate():
    cases = [[True, False, False], [True], [False] * 4]
    point, low, high = strict(cases)
    assert point == 2 / 8  # pooled over claims, not the mean of case rates (0.444)
    assert 0.0 <= low <= point <= high <= 1.0


def test_strict_interval_is_deterministic_for_the_spec_seed():
    gates = SPEC["thresholds"]["judged_error_gates"]
    assert (gates["resamples"], gates["seed"]) == (10000, 20261209)
    cases = [[True] * (i % 3) + [False] * 5 for i in range(30)]
    assert strict(cases) == strict(copy.deepcopy(cases))


def test_strict_interval_resamples_whole_cases():
    """6 of 40 cases are all flagged (6 claims each), 34 clean (15 claims each): 36 of 546 claims.
    A Wilson interval over the claims ends at 0.090; resampling cases puts the flagged-case count's
    97.5th percentile at 11 of 40 (cdf 0.970 at 10, 0.988 at 11), a rate of 0.132."""
    cases = [[True] * 6] * 6 + [[False] * 15] * 34
    point, _, high = strict(cases)
    assert point == pytest.approx(36 / 546)
    assert own_wilson(36, 546)[1] < 0.10
    assert high > 0.10
    assert high == pytest.approx(66 / (66 + 29 * 15))


def test_strict_interval_ends_are_the_2_5th_and_97_5th():
    """40 one-claim cases, half flagged: each resample's rate is Binomial(40, 0.5)/40. Its 2.5th
    percentile is 14/40 (cdf 1.9% at 13, 4.0% at 14) and its 5th 15/40; the 97.5th is 26/40 and the
    95th 25/40."""
    point, low, high = strict([[True]] * 20 + [[False]] * 20)
    assert point == pytest.approx(0.5)
    assert low == pytest.approx(14 / 40)
    assert high == pytest.approx(26 / 40)


@pytest.mark.parametrize(
    "cases", [[], [[]], [[], []]], ids=["no_case", "empty_case", "empty_cases"]
)
def test_strict_interval_without_items_is_no_items(cases):
    assert raised_codes(lambda: strict(cases)) == {"no_items"}


def test_rubric_matching_the_spec_passes():
    check_rubric(SPEC)


@pytest.mark.parametrize(
    "edit",
    [
        lambda spec: spec["annotators"]["rubric"]["support_labels"].remove("cannot_tell"),
        lambda spec: spec["annotators"]["rubric"]["counts_as_unsupported"].remove(
            "partly_entailed"
        ),
    ],
    ids=["support_labels", "counts_as_unsupported"],
)
def test_rubric_differing_from_the_spec_is_schema(edit):
    spec = copy.deepcopy(SPEC)
    edit(spec)
    assert raised_codes(lambda: check_rubric(spec)) == {"schema"}


# --- Budget ------------------------------------------------------------------------------------


def test_a_plan_above_the_line_is_refused_before_any_call():
    manifest, _, _, _ = freeze_v3()
    line = {row["name"]: row["calls"] for row in manifest["judge_budget"]["lines"]}
    plan_calls(manifest, "d1_claims", line["d1_claims"])
    assert raised_codes(lambda: plan_calls(manifest, "d1_claims", line["d1_claims"] + 1)) == {
        "over_budget"
    }
    assert raised_codes(lambda: plan_calls(manifest, "no_such_line", 1)) == {"schema"}
    assert raised_codes(lambda: plan_calls(manifest, "qualification", 1)) == {"schema"}


# --- Runs --------------------------------------------------------------------------------------


def test_first_completed_held_out_run_decides_regardless_of_order():
    first = {"manifest_hash": "m", "completed_at": "2026-12-20T08:00:00+00:00", "run_id": "r-b"}
    later = {"manifest_hash": "m", "completed_at": "2026-12-21T08:00:00+00:00", "run_id": "r-a"}
    other = {"manifest_hash": "n", "completed_at": "2026-12-01T08:00:00+00:00", "run_id": "r-c"}
    unfinished = {"manifest_hash": "m", "completed_at": None, "run_id": "r-d"}
    runs = [later, other, unfinished, first]
    for order in (runs, list(reversed(runs))):
        assert standing(order, first) == "deciding"
        assert standing(order, later) == "reported"
        assert standing(order, other) == "deciding"


def test_timestamp_without_offset_is_refused_in_standing():
    run = {"manifest_hash": "m", "completed_at": "2026-12-20T08:00:00", "run_id": "r-a"}
    assert raised_codes(lambda: standing([run], run)) == {"schema"}


# --- Retry wait --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("retry_after", "slept"), [(7, 7), (600, 60), (None, 10)], ids=["header", "capped", "default"]
)
def test_retry_waits_retry_after_capped_and_default(retry_after, slept):
    calls = SPEC["judges"]["calls"]
    assert (calls["retry_after_max_seconds"], calls["retry_wait_seconds"]) == (60, 10)
    error = TransportError("429", retry_after=retry_after)
    assert error.retry_after == retry_after
    body = anthropic_body(reply_json("entailed"))
    record, transport = run_call(OPUS, [error, body])
    assert record["outcome"] == "ok"
    assert transport.sleeps == [slept]


def test_no_wait_after_the_last_attempt():
    record, transport = run_call(GLM, [TransportError("a"), TransportError("b")])
    assert record["outcome"] == "transport_failed"
    assert transport.sleeps == [10]
    _, transport = run_call(GLM, [zai_body(reply_json("entailed"))])
    assert transport.sleeps == []


# --- http_transport ----------------------------------------------------------------------------


class FakeResponse:
    def __init__(self, status: int, body: dict) -> None:
        self.status_code = status
        self.ok = status < 400
        self._body = body
        self.text = json.dumps(body)
        self.content = self.text.encode()
        self.headers = {"content-type": "application/json"}

    def json(self) -> dict:
        return self._body

    def raise_for_status(self) -> None:
        if not self.ok:
            raise requests.HTTPError(f"{self.status_code}", response=self)


def patch_post(monkeypatch, outcome) -> None:
    def post(*args, **kwargs):
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome

    monkeypatch.setattr(requests, "post", post)


def transport_once() -> dict:
    return http_transport(ZAI_URL, {"Authorization": "Bearer k"}, {"model": "glm-5.3"}, 300.0)


@pytest.mark.parametrize(
    "outcome",
    [
        requests.exceptions.ChunkedEncodingError("cut"),
        requests.exceptions.Timeout("slow"),
        requests.exceptions.ConnectionError("down"),
        FakeResponse(429, {"error": "rate"}),
        FakeResponse(500, {"error": "server"}),
        FakeResponse(503, {"error": "busy"}),
    ],
    ids=["chunked", "timeout", "connection", "429", "500", "503"],
)
def test_http_transport_maps_request_exceptions(monkeypatch, outcome):
    patch_post(monkeypatch, outcome)
    with pytest.raises(TransportError):
        transport_once()


def test_http_transport_maps_400_to_http_error_and_200_to_the_body(monkeypatch):
    patch_post(monkeypatch, FakeResponse(400, {"error": "bad"}))
    with pytest.raises(HttpError) as error:
        transport_once()
    assert error.value.status == 400
    patch_post(monkeypatch, FakeResponse(200, {"model": "glm-5.3"}))
    assert transport_once() == {"model": "glm-5.3"}


@pytest.mark.parametrize(
    ("headers", "retry_after"),
    [
        ({"retry-after": "7"}, 7.0),
        ({"retry-after": "Wed, 09 Dec 2026 10:00:00 GMT"}, None),
        ({}, None),
    ],
    ids=["seconds", "http_date", "none"],
)
def test_http_transport_reads_retry_after(monkeypatch, headers, retry_after):
    response = FakeResponse(429, {"error": "rate"})
    response.headers = {**response.headers, **headers}
    patch_post(monkeypatch, response)
    with pytest.raises(TransportError) as error:
        transport_once()
    assert error.value.retry_after == retry_after
