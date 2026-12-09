"""013q: the model review panel (gate_b_judge).

Written from the contract, protocol_spec.v2.json and the build interface only, never from the code.
No network: every provider call goes through `FakeTransport`. "Failure case N" is the contract's
numbering.
"""

import copy
import hashlib
import json
import random
from pathlib import Path
from statistics import NormalDist

import duckdb
import pytest
import requests
from gate_b_world import raised_codes

from stage1 import gate_b_judge, gate_b_protocol
from stage1.gate_b_judge import (
    PROVIDER_FAMILIES,
    HttpError,
    JudgeDrift,
    ModelConfig,
    ProviderRefused,
    TransportError,
    _run,
    call_model,
    check_panel,
    check_rubric,
    confusion,
    corrected_interval,
    corrected_rate,
    draw_medfact,
    expert_not_entailed,
    gate_outcome,
    generator_family,
    http_transport,
    kappa,
    models_from_env,
    panel_flags,
    parse_support,
    plan_calls,
    prompt_hashes,
    qualification_record,
    read_medfact,
    render_claim_support,
    require_qualified,
    standing,
    unsupported,
    wilson,
    write_record,
)
from stage1.gate_b_protocol import ProtocolError

REPO_ROOT = Path(__file__).resolve().parents[3]
SPEC_PATH = Path(__file__).resolve().parents[1] / "gate_b" / "protocol_spec.v2.json"
MEDFACT_PATH = Path("/tmp/gateb-q/medfact.parquet")

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ZAI_URL = "https://api.z.ai/api/paas/v4/chat/completions"
ENV = {"ANTHROPIC_API_KEY": "test-key-anthropic", "GLM_API_KEY": "test-key-glm"}
PANEL_ENV = {
    "GATE_B_JUDGE_1": "anthropic:claude-opus-5-5",
    "GATE_B_JUDGE_2": "zai:glm-5.3",
    "GATE_B_D2_REVIEWER": "anthropic:claude-opus-5-5",
}
OPUS = ModelConfig(
    role="judge_1", provider="anthropic", api_id="claude-opus-5-5", family="claude", effort="high"
)
GLM = ModelConfig(role="judge_2", provider="zai", api_id="glm-5.3", family="glm", effort="high")
REVIEWER = ModelConfig(
    role="d2_reviewer",
    provider="anthropic",
    api_id="claude-opus-5-5",
    family="claude",
    effort="high",
)
PANEL = {"judge_1": OPUS, "judge_2": GLM, "d2_reviewer": REVIEWER}
ARMS = ["full_dossier", "candidate_table_alone"]
FORBIDDEN = [*ARMS, "openai", "gpt-5.6-terra"]
TEMPLATE = "Claim:\n{{claim}}\n\nPassages:\n{{passages}}\n"
NON_BMP = "\U0001f600"  # one code point, two UTF-16 units
Z95 = NormalDist().inv_cdf(0.975)


def load_spec() -> dict:
    return json.loads(SPEC_PATH.read_text(encoding="utf-8"))


SPEC = load_spec()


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


# --- Families (failure case 1) -----------------------------------------------------------------


def test_provider_families_are_the_interface_map():
    assert PROVIDER_FAMILIES == {"anthropic": "claude", "zai": "glm", "openai": "gpt"}


def test_generator_family_reads_the_spec():
    assert generator_family("openai", SPEC) == "gpt"
    assert generator_family("glm", SPEC) == "glm"
    assert raised_codes(lambda: generator_family("mistral", SPEC)) == {"judge_family"}


def test_glm_generator_with_glm_judge_is_refused():
    assert raised_codes(lambda: check_panel(PANEL, generator_provider="glm", spec=SPEC)) == {
        "judge_family"
    }


def test_openai_generator_with_the_frozen_panel_is_accepted():
    check_panel(PANEL, generator_provider="openai", spec=SPEC)


def test_reviewer_in_the_generator_family_is_refused():
    gpt_reviewer = ModelConfig(
        role="d2_reviewer", provider="openai", api_id="gpt-5.6-terra", family="gpt", effort="high"
    )
    models = {**PANEL, "d2_reviewer": gpt_reviewer}
    assert raised_codes(lambda: check_panel(models, generator_provider="openai", spec=SPEC)) == {
        "judge_family"
    }


def test_unknown_generator_provider_is_refused():
    assert raised_codes(lambda: check_panel(PANEL, generator_provider="mistral", spec=SPEC)) == {
        "judge_family"
    }


# --- Models from env -------------------------------------------------------------------------


def test_models_from_env_reads_each_role():
    models = models_from_env(SPEC, PANEL_ENV)
    assert models == PANEL


def test_models_effort_comes_from_the_spec():
    spec = copy.deepcopy(SPEC)
    spec["judges"]["effort"] = "max"
    models = models_from_env(spec, PANEL_ENV)
    assert {model.effort for model in models.values()} == {"max"}


@pytest.mark.parametrize(
    "env",
    [
        {k: v for k, v in PANEL_ENV.items() if k != "GATE_B_JUDGE_2"},
        {**PANEL_ENV, "GATE_B_JUDGE_1": "claude-opus-5-5"},
        {**PANEL_ENV, "GATE_B_JUDGE_1": "anthropic:"},
        {**PANEL_ENV, "GATE_B_JUDGE_1": ":claude-opus-5-5"},
        {**PANEL_ENV, "GATE_B_JUDGE_2": "mistral:large"},
        {**PANEL_ENV, "GATE_B_D2_REVIEWER": ""},
    ],
    ids=["missing", "no_colon", "no_api_id", "no_provider", "unknown_provider", "empty"],
)
def test_missing_or_malformed_env_is_judge_config(env):
    assert raised_codes(lambda: models_from_env(SPEC, env)) == {"judge_config"}


# --- Provider calls: request shape, drift (failure case 2) -------------------------------------


def test_anthropic_request_and_ok_reply():
    record, transport = run_call(OPUS, [anthropic_body(reply_json("entailed"))], prompt="P")
    [(url, headers, body, timeout)] = transport.calls
    assert url == ANTHROPIC_URL
    assert headers["x-api-key"] == ENV["ANTHROPIC_API_KEY"]
    assert headers["anthropic-version"] == "2023-06-01"
    assert body["model"] == "claude-opus-5-5"
    assert body["max_tokens"] == SPEC["judges"]["calls"]["output_tokens_max"]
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


# --- Labels: parsing and failures (failure cases 5 and 6) --------------------------------------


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
        (OPUS, anthropic_body("I can't help with that.", stop_reason="refusal"), "refused"),
        (GLM, zai_body("", finish_reason="sensitive"), "refused"),
        (OPUS, anthropic_body('{"label": "entail', stop_reason="max_tokens"), "output_cap"),
        (GLM, zai_body('{"label": "entail', finish_reason="length"), "output_cap"),
    ],
    ids=["anthropic_refusal", "zai_sensitive", "anthropic_max_tokens", "zai_length"],
)
def test_refusal_and_output_cap_are_cannot_tell_and_never_retried(model, body, outcome):
    record, transport = run_call(model, [body, body])
    assert len(transport.calls) == 1
    assert record["attempts"] == 1
    assert record["outcome"] == outcome
    assert record["raw"] == body
    assert parse_support(record) == ("cannot_tell", outcome)


def test_refusal_with_a_valid_label_is_still_refused():
    body = anthropic_body(reply_json("entailed"), stop_reason="refusal")
    record, _ = run_call(OPUS, [body])
    assert parse_support(record) == ("cannot_tell", "refused")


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


def test_drift_on_the_retry_still_stops_the_run():
    script = [TransportError("timeout"), anthropic_body(reply_json("entailed"), model="other")]
    assert raised_codes(lambda: run_call(OPUS, script)) == {"judge_drift"}


@pytest.mark.parametrize(
    ("labels", "flagged"),
    [
        (["entailed", "not_entailed"], True),
        (["not_entailed", "entailed"], True),
        (["entailed", "entailed"], False),
        (["entailed", "partly_entailed"], True),
        (["cannot_tell", "entailed"], True),
        (["not_entailed", "not_entailed"], True),
    ],
)
def test_panel_flags_any_label_other_than_entailed(labels, flagged):
    assert panel_flags(labels) is flagged


@pytest.mark.parametrize(
    ("label", "counts"),
    [("entailed", False), ("partly_entailed", True), ("not_entailed", True), ("cannot_tell", True)],
)
def test_unsupported_follows_the_rubric(label, counts):
    assert unsupported(label) is counts


@pytest.mark.parametrize(
    ("label", "not_entailed"), [("SUPPORT", False), ("NEI", True), ("CONTRADICT", True)]
)
def test_expert_label_map(label, not_entailed):
    assert expert_not_entailed(label) is not_entailed


# --- Rendering and blinding (failure cases 4 and 12) -------------------------------------------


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


# --- Statistics (failure cases 7 and 9) --------------------------------------------------------


@pytest.mark.parametrize(
    ("k", "n", "low", "high"),
    [
        (5, 10, 0.2365931, 0.7634069),
        (0, 10, 0.0, 0.2775328),
        (10, 10, 0.7224672, 1.0),
        (140, 1000, 0.1198686, 0.1628867),
        (30, 150, 0.1438408, 0.2711413),
    ],
)
def test_wilson_hand_values(k, n, low, high):
    got = wilson(k, n)
    assert got == pytest.approx((low, high), abs=1e-6)
    assert got == pytest.approx(own_wilson(k, n), abs=1e-12)


def test_wilson_of_nothing_is_the_whole_range():
    assert wilson(0, 0) == (0.0, 1.0)


def test_confusion_hand_counts():
    pairs = [(True, True)] * 3 + [(True, False)] + [(False, True)] * 2 + [(False, False)] * 4
    result = confusion(pairs)
    assert {k: result[k] for k in ("caught", "missed", "false_alarms", "correct_passes")} == {
        "caught": 3,
        "missed": 1,
        "false_alarms": 2,
        "correct_passes": 4,
    }
    assert result["catch"] == pytest.approx(0.75)
    assert result["false_alarm"] == pytest.approx(1 / 3)


def test_kappa_hand_values():
    assert kappa([True, True, False, False], [True, False, False, False]) == pytest.approx(0.5)
    assert kappa([True, False, True, False], [True, False, True, False]) == pytest.approx(1.0)
    assert kappa([True, False, True, False], [False, True, False, True]) == pytest.approx(-1.0)


def test_corrected_rate_contract_example_and_clipping():
    assert corrected_rate(0.14, 0.90, 0.10) == pytest.approx(0.05)
    assert corrected_rate(0.05, 0.90, 0.10) == 0.0
    assert corrected_rate(0.95, 0.90, 0.10) == 1.0


def correction_inputs() -> tuple[list[tuple[bool, bool]], list[list[bool]]]:
    pairs = (
        [(True, True)] * 90 + [(True, False)] * 10 + [(False, True)] * 10 + [(False, False)] * 90
    )
    flags = [True] * 14 + [False] * 86
    random.Random(7).shuffle(flags)
    gate_cases = [flags[i : i + 10] for i in range(0, 100, 10)]
    return pairs, gate_cases


def test_corrected_interval_is_seeded_and_contains_the_point():
    pairs, gate_cases = correction_inputs()
    first = corrected_interval(pairs, gate_cases, resamples=300, seed=20261209)
    again = corrected_interval(pairs, gate_cases, resamples=300, seed=20261209)
    point, low, high = first
    assert first == again
    assert point == pytest.approx(0.05)
    assert 0.0 <= low <= point <= high <= 1.0
    assert low < high
    other = corrected_interval(pairs, gate_cases, resamples=300, seed=1)
    assert other[0] == point


def test_raw_rate_rejects_where_corrected_passes():
    """Failure case 9, corrected: 140 of 1,000 is reject on Wilson, the corrected rate is 0.05."""
    low, high = wilson(140, 1000)
    assert (
        gate_outcome(
            low=low, high=high, audited=1000, minimum=200, limit=0.10, panel_qualified=True
        )
        == "reject"
    )
    assert corrected_rate(140 / 1000, 0.90, 0.10) == pytest.approx(0.05)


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
    assert (
        gate_outcome(
            low=low, high=high, audited=audited, minimum=200, limit=0.10, panel_qualified=None
        )
        == outcome
    )


def test_outcome_bounds_land_where_the_contract_says():
    assert own_wilson(30, 150)[0] > 0.10
    assert own_wilson(11, 200)[1] < 0.10 < own_wilson(12, 200)[1]


def test_unqualified_panel_is_insufficient_unless_already_reject():
    low, high = own_wilson(11, 200)
    passing = {"low": low, "high": high, "audited": 200, "minimum": 200, "limit": 0.10}
    assert gate_outcome(**passing, panel_qualified=True) == "pass"
    assert gate_outcome(**passing, panel_qualified=False) == "insufficient_evidence"
    low, high = own_wilson(30, 150)
    rejecting = {"low": low, "high": high, "audited": 150, "minimum": 200, "limit": 0.10}
    assert gate_outcome(**rejecting, panel_qualified=False) == "reject"


# --- Budget (failure case 13) ------------------------------------------------------------------


def budget_manifest() -> dict:
    lines = [
        line
        for line in SPEC["judge_budget"]["lines"]
        if line["cases_from"] in {"judges.qualification", "judges.pilot"}
    ]
    rules = {"judges": SPEC["judges"], "judge_budget": {**SPEC["judge_budget"], "lines": lines}}
    return {"protocol_version": 2, "rules": rules, "cases": []}


def test_planned_calls_equal_to_the_line_pass():
    manifest = budget_manifest()
    plan_calls(manifest, "qualification", 2000)
    plan_calls(manifest, "prompt_pilot_medfact", 200)


def test_planned_calls_above_the_line_are_over_budget():
    manifest = budget_manifest()
    assert raised_codes(lambda: plan_calls(manifest, "qualification", 2001)) == {"over_budget"}
    assert raised_codes(lambda: plan_calls(manifest, "prompt_pilot_medfact", 201)) == {
        "over_budget"
    }


# --- MedFact draw ------------------------------------------------------------------------------


def own_order(seed: int, keys: list[str]) -> list[str]:
    return sorted(keys, key=lambda key: (hashlib.sha256(f"{seed}:{key}".encode()).hexdigest(), key))


def small_medfact_spec() -> dict:
    spec = copy.deepcopy(SPEC)
    qualification = spec["judges"]["qualification"]
    qualification["components"] = ["healthver", "scifact"]
    qualification["items_per_component"] = 3
    qualification["pilot_items_per_component"] = 2
    return spec


def medfact_rows() -> list[dict]:
    rows = []
    for dataset, count in (("healthver", 7), ("scifact", 6)):
        for _ in range(count):
            rows.append(
                {
                    "index": len(rows),
                    "dataset": dataset,
                    "claim": f"claim {len(rows)}",
                    "source": f"source {len(rows)}",
                    "label": "SUPPORT",
                }
            )
    rows[1]["source"] = NON_BMP + "s" * 1999  # 2,001 units, 2,000 code points: excluded
    rows[8]["claim"] = "c" * 1001  # excluded
    rows[9]["source"] = "s" * 2000  # at the cap: kept
    return rows


def keys_of(rows: list[dict]) -> list[str]:
    return [f"{row['dataset']}:{row['index']}" for row in rows]


def own_draw(seed: int, rows: list[dict], indexes: list[int]) -> list[str]:
    """The spec's key: the row index alone (unique file-wide), in seeded order within a component."""
    by_index = {row["index"]: row for row in rows}
    ordered = own_order(seed, [str(index) for index in indexes])
    return keys_of([by_index[int(key)] for key in ordered])


def test_draw_medfact_key_is_the_spec_key():
    spec = small_medfact_spec()
    rows = medfact_rows()
    drawn = draw_medfact(rows, spec)
    seed = spec["seed"]
    healthver = own_draw(seed, rows, [i for i in range(7) if i != 1])
    scifact = own_draw(seed, rows, [i for i in range(7, 13) if i != 8])
    assert keys_of(drawn["qualification"]) == healthver[:3] + scifact[:3]
    assert keys_of(drawn["pilot"]) == healthver[3:5] + scifact[3:5]
    assert drawn["excluded"] == {
        "over_cap": {"healthver": 1, "scifact": 1},
        "labelled_both_ways": {"healthver": 0, "scifact": 0},
        "repeated_pair": {"healthver": 0, "scifact": 0},
    }
    assert drawn == draw_medfact(list(reversed(rows)), spec)


def test_draw_medfact_with_too_few_eligible_rows_is_schema():
    spec = small_medfact_spec()
    spec["judges"]["qualification"]["pilot_items_per_component"] = 3  # scifact has 5 eligible
    assert raised_codes(lambda: draw_medfact(medfact_rows(), spec)) == {"schema"}


def test_draw_medfact_refuses_a_row_from_an_unlisted_dataset():
    """The pinned file has exactly the spec's components; any other dataset means they disagree."""
    rows = medfact_rows()
    rows.append(
        {"index": len(rows), "dataset": "medaesqa", "claim": "c", "source": "s", "label": "NEI"}
    )
    assert raised_codes(lambda: draw_medfact(rows, small_medfact_spec())) == {"schema"}


@pytest.mark.skipif(not MEDFACT_PATH.exists(), reason="pinned MedFact-Bench parquet not fetched")
def test_draw_medfact_on_the_pinned_file():
    rows = read_medfact(MEDFACT_PATH)
    assert len(rows) == 14274
    assert [row["index"] for row in rows] == list(range(14274))
    drawn = draw_medfact(rows, SPEC)
    excluded = drawn["excluded"]
    assert set(excluded) == {"over_cap", "labelled_both_ways", "repeated_pair"}
    assert sum(excluded["over_cap"].values()) == 2177
    assert sum(excluded["labelled_both_ways"].values()) == 1461
    assert {k: v for k, v in excluded["labelled_both_ways"].items() if v} == {"medaesqa": 1461}
    assert sum(excluded["repeated_pair"].values()) == 1322
    assert 340 - sum(excluded[reason]["scifact"] for reason in excluded) == 258
    assert 14274 - sum(sum(by.values()) for by in excluded.values()) == 9314
    assert len(drawn["qualification"]) == 1000
    assert len(drawn["pilot"]) == 100
    assert not set(keys_of(drawn["qualification"])) & set(keys_of(drawn["pilot"]))
    for component in SPEC["judges"]["qualification"]["components"]:
        assert sum(row["dataset"] == component for row in drawn["qualification"]) == 200
        assert sum(row["dataset"] == component for row in drawn["pilot"]) == 20
    for row in drawn["qualification"] + drawn["pilot"]:
        assert utf16_units(row["claim"]) <= 1000
        assert utf16_units(row["source"]) <= 2000
    assert draw_medfact(rows, SPEC) == drawn
    eligible = own_eligible(rows, SPEC)
    assert sum(len(indexes) for indexes in eligible.values()) == 9314
    for component in SPEC["judges"]["qualification"]["components"]:
        expected = own_draw(SPEC["seed"], rows, eligible[component])
        got = [
            row for row in drawn["qualification"] + drawn["pilot"] if row["dataset"] == component
        ]
        assert keys_of(got) == expected[:200] + expected[200:220]


# --- Prompts and records -----------------------------------------------------------------------


def test_prompt_hashes_are_the_file_bytes():
    hashes = prompt_hashes(SPEC)
    files = SPEC["judges"]["prompts"]["files"]
    assert set(hashes) == {entry["role"] for entry in files}
    for entry in files:
        expected = hashlib.sha256((REPO_ROOT / entry["path"]).read_bytes()).hexdigest()
        assert hashes[entry["role"]] == expected


def test_write_record_writes_once_and_returns_the_sha256(tmp_path):
    record = {"qualified": True, "b": [1, 2], "a": {"z": 1, "y": "é"}}
    path = tmp_path / "qualification.json"
    digest = write_record(record, path)
    data = path.read_bytes()
    assert data == (json.dumps(record, indent=2, sort_keys=True) + "\n").encode()
    assert digest == hashlib.sha256(data).hexdigest()
    assert raised_codes(lambda: write_record({"other": 1}, path)) == {"already_frozen"}
    assert path.read_bytes() == data


# --- Qualification (failure cases 7 and 8) -----------------------------------------------------

JUDGES = {"judge_1": OPUS, "judge_2": GLM}
HASHES = {
    "claim_support": "a" * 64,
    "reference_contradiction": "b" * 64,
    "contradiction_review": "c" * 64,
}
HALF = 500  # expert not-entailed rows; as many expert-entailed rows


def call_for(model: ModelConfig, label: str) -> dict:
    body = (
        anthropic_body(reply_json(label))
        if model.provider == "anthropic"
        else zai_body(reply_json(label))
    )
    record, _ = run_call(model, [body])
    return record


def qualification_inputs(caught: int, false_alarms: int) -> tuple[dict, dict]:
    """judge_1 catches `caught` not-entailed rows; judge_2 alone flags `false_alarms` entailed rows,
    so the panel's flags are the union of both judges."""
    rows = [
        {"index": i, "dataset": "scifact", "claim": "c", "source": "s", "label": label}
        for i, label in enumerate(["NEI"] * HALF + ["SUPPORT"] * HALF)
    ]
    labels_1 = ["not_entailed"] * caught + ["entailed"] * (2 * HALF - caught)
    labels_2 = ["entailed"] * HALF + ["partly_entailed"] * false_alarms
    labels_2 += ["entailed"] * (HALF - false_alarms)
    cache = {
        (role, label): call_for(JUDGES[role], label)
        for role in JUDGES
        for label in ("entailed", "not_entailed", "partly_entailed")
    }
    calls = {
        "judge_1": [copy.deepcopy(cache["judge_1", label]) for label in labels_1],
        "judge_2": [copy.deepcopy(cache["judge_2", label]) for label in labels_2],
    }
    items = {"qualification": rows, "pilot": [], "excluded": copy.deepcopy(EXCLUDED)}
    return items, calls


def record_of(caught: int, false_alarms: int) -> dict:
    items, calls = qualification_inputs(caught, false_alarms)
    return qualification_record(
        SPEC,
        JUDGES,
        items,
        calls,
        prompt_hashes=HASHES,
        started_at="2026-12-10T09:00:00+00:00",
        finished_at="2026-12-10T10:00:00+00:00",
    )


@pytest.mark.parametrize(
    ("caught", "false_alarms", "qualified"),
    [(413, 82, False), (418, 82, True), (418, 87, False)],
    ids=["catch_lower_0.79", "catch_0.80_false_alarm_0.20", "false_alarm_upper_0.21"],
)
def test_qualification_verdict_at_the_edges(caught, false_alarms, qualified):
    catch_low = own_wilson(caught, HALF)[0]
    false_alarm_high = own_wilson(false_alarms, HALF)[1]
    assert round(catch_low, 2) == (0.79 if caught == 413 else 0.80)
    assert round(false_alarm_high, 2) == (0.21 if false_alarms == 87 else 0.20)
    record = record_of(caught, false_alarms)
    assert record["qualified"] is qualified
    panel = record["panel"]
    assert (panel["caught"], panel["missed"]) == (caught, HALF - caught)
    assert (panel["false_alarms"], panel["correct_passes"]) == (false_alarms, HALF - false_alarms)
    assert record["catch_interval"] == pytest.approx(own_wilson(caught, HALF))
    assert record["false_alarm_interval"] == pytest.approx(own_wilson(false_alarms, HALF))
    assert record["per_judge"]["judge_1"]["false_alarms"] == 0
    assert record["per_judge"]["judge_2"]["caught"] == 0
    assert record["excluded"] == EXCLUDED
    assert record["prompt_hashes"] == HASHES
    assert record["models"]["judge_2"]["api_id"] == "glm-5.3"
    assert record["models"]["judge_1"]["effort"] == "high"
    assert len(record["calls"]["judge_1"]) == len(record["calls"]["judge_2"]) == 2 * HALF


def test_qualification_counts_an_unparsable_reply_as_flagged_and_lists_it():
    items, calls = qualification_inputs(418, 82)
    bad, _ = run_call(OPUS, [anthropic_body("no idea")])
    calls["judge_1"][HALF - 1] = bad  # a not-entailed row judge_1 missed
    record = qualification_record(
        SPEC,
        JUDGES,
        items,
        calls,
        prompt_hashes=HASHES,
        started_at="2026-12-10T09:00:00+00:00",
        finished_at="2026-12-10T10:00:00+00:00",
    )
    assert record["panel"]["caught"] == 419
    assert record["calls"]["judge_1"][HALF - 1] == bad
    assert {"role": "judge_1", "reason": "unparsable", "index": HALF - 1} in [
        {k: entry[k] for k in ("role", "reason", "index")} for entry in record["refused_items"]
    ]


def stored(**changes) -> dict:
    """A hand-written passing qualification record: 418 of 500 caught (Wilson lower 0.801), 82 of
    500 false alarms (upper 0.199), the whole panel named, 1,000 items."""
    record = {
        "models": {
            "judge_1": {"provider": "anthropic", "api_id": "claude-opus-5-5", "effort": "high"},
            "judge_2": {"provider": "zai", "api_id": "glm-5.3", "effort": "high"},
        },
        "prompt_hashes": dict(HASHES),
        "items": [
            {"index": i, "dataset": "scifact", "label": "NEI" if i < HALF else "SUPPORT"}
            for i in range(2 * HALF)
        ],
        "panel": {"caught": 418, "missed": 82, "false_alarms": 82, "correct_passes": 418},
        "no_reply": {"judge_1": {}, "judge_2": {}},
        "qualified": True,
        "started_at": "2026-12-10T09:00:00+00:00",
        "finished_at": "2026-12-10T10:00:00+00:00",
    }
    record.update(changes)
    return record


def require(records: list[dict], first: str | None = "2026-12-11T00:00:00+00:00") -> None:
    require_qualified(
        JUDGES, records, prompt_hashes=HASHES, spec=SPEC, first_held_out_judged_at=first
    )


def test_passing_record_before_held_out_is_accepted():
    require([stored()])
    require([stored()], first=None)


def test_reviewer_needs_no_qualification_record():
    require_qualified(
        PANEL,
        [stored()],
        prompt_hashes=HASHES,
        spec=SPEC,
        first_held_out_judged_at="2026-12-11T00:00:00+00:00",
    )


def test_require_qualified_needs_one_record_naming_the_whole_panel():
    """Two records each naming one judge do not make a panel: one record must hold both."""
    only_1 = stored(models={"judge_1": stored()["models"]["judge_1"]})
    only_2 = stored(models={"judge_2": stored()["models"]["judge_2"]})
    assert raised_codes(lambda: require([only_1, only_2])) == {"unqualified"}
    require([only_1, stored(), only_2])


def test_require_qualified_refuses_a_record_with_an_extra_model():
    extra = {
        **stored()["models"],
        "judge_3": {"provider": "openai", "api_id": "x", "effort": "high"},
    }
    assert raised_codes(lambda: require([stored(models=extra)])) == {"unqualified"}


def test_require_qualified_recomputes_the_verdict():
    failing = {"caught": 413, "missed": 87, "false_alarms": 82, "correct_passes": 418}
    assert raised_codes(lambda: require([stored(panel=failing)])) == {"unqualified"}
    assert raised_codes(lambda: require([stored(qualified=False)])) == {"unqualified"}
    assert raised_codes(lambda: require([stored(panel=failing, qualified=False)])) == {
        "unqualified"
    }


def test_require_qualified_refuses_a_pilot_record():
    assert raised_codes(lambda: require([stored(pilot=True)])) == {"unqualified"}


def test_require_qualified_refuses_a_short_record():
    short = stored()
    short["items"] = short["items"][:-1]
    assert raised_codes(lambda: require([short])) == {"unqualified"}


@pytest.mark.parametrize(
    ("record", "first"),
    [
        (stored(finished_at="2026-12-10T10:00:00"), "2026-12-11T00:00:00+00:00"),
        (stored(), "2026-12-11T00:00:00"),
    ],
    ids=["finished_at", "first_held_out"],
)
def test_timestamp_without_offset_is_refused_in_require_qualified(record, first):
    assert raised_codes(lambda: require([record], first=first)) == {"schema"}


@pytest.mark.parametrize(
    ("records", "code"),
    [
        ([], "unqualified"),
        (
            [
                stored(
                    models={
                        "judge_1": stored()["models"]["judge_1"],
                        "judge_2": {"provider": "zai", "api_id": "glm-5.2", "effort": "high"},
                    }
                )
            ],
            "unqualified",
        ),
        (
            [
                stored(
                    models={
                        "judge_1": stored()["models"]["judge_1"],
                        "judge_2": {"provider": "zai", "api_id": "glm-5.3", "effort": "max"},
                    }
                )
            ],
            "unqualified",
        ),
        ([stored(qualified=False)], "unqualified"),
        ([stored(prompt_hashes={**HASHES, "claim_support": "d" * 64})], "prompt_hash"),
        ([stored(finished_at="2026-12-11T00:00:01+00:00")], "qualification_late"),
    ],
    ids=["no_record", "other_api_id", "other_effort", "unqualified", "prompt_hash", "late"],
)
def test_require_qualified_refusals(records, code):
    assert code in raised_codes(lambda: require(records))


def test_late_record_is_refused_even_when_otherwise_passing():
    assert raised_codes(lambda: require([stored(finished_at="2026-12-12T00:00:00+00:00")])) == {
        "qualification_late"
    }


# --- Runs (failure case 14) --------------------------------------------------------------------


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


# --- Review round 1: provider calls (R8) -------------------------------------------------------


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


def test_anthropic_request_sends_adaptive_thinking():
    _, transport = run_call(OPUS, [anthropic_body(reply_json("entailed"))])
    assert transport.calls[0][2]["thinking"] == {"type": "adaptive"}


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
    ("model", "body", "outcome"),
    [
        (OPUS, anthropic_body(reply_json("entailed"), stop_reason="pause_turn"), "stop_pause_turn"),
        (GLM, zai_body(reply_json("entailed"), finish_reason="tool_calls"), "stop_tool_calls"),
    ],
    ids=["anthropic", "zai"],
)
def test_unknown_stop_reason_is_cannot_tell(model, body, outcome):
    record, transport = run_call(model, [body, body])
    assert len(transport.calls) == 1
    assert record["outcome"] == outcome
    assert parse_support(record) == ("cannot_tell", outcome)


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


def test_reply_with_an_extra_key_is_cannot_tell():
    text = json.dumps({"label": "entailed", "reason": "r", "confidence": 0.9})
    record, _ = run_call(OPUS, [anthropic_body(text)])
    assert parse_support(record) == ("cannot_tell", "unparsable")


# --- Review round 1: http_transport (R6) -------------------------------------------------------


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


# --- Review round 1: runs (R6, R7) -------------------------------------------------------------

RUN_ENV = {**PANEL_ENV, **ENV}
RUN_ITEMS = 2  # per component in the small run spec
RUN_PILOT = 1


class Responder:
    """A transport that answers `entailed` in each provider's shape; `overrides` replaces the
    reply (a body or an exception) for the nth attempt, counted from 1."""

    def __init__(self, overrides: dict | None = None) -> None:
        self.overrides = overrides or {}
        self.calls: list[tuple[str, dict, dict, float]] = []

    def __call__(self, url: str, headers: dict, body: dict, timeout: float) -> dict:
        self.calls.append((url, copy.deepcopy(headers), copy.deepcopy(body), timeout))
        step = self.overrides.get(len(self.calls))
        if isinstance(step, BaseException):
            raise step
        if step is not None:
            return copy.deepcopy(step)
        if url == ANTHROPIC_URL:
            return anthropic_body(reply_json("entailed"), model=body["model"])
        return zai_body(reply_json("entailed"), model=body["model"])


def write_parquet(path: Path, rows: list[dict]) -> None:
    connection = duckdb.connect()
    connection.execute("SET threads = 1")
    connection.execute(
        "CREATE TABLE t (dataset VARCHAR, claim VARCHAR, source VARCHAR, label VARCHAR)"
    )
    connection.executemany(
        "INSERT INTO t VALUES (?, ?, ?, ?)",
        [(row["dataset"], row["claim"], row["source"], row["label"]) for row in rows],
    )
    connection.execute(f"COPY t TO '{path}' (FORMAT parquet)")
    connection.close()


@pytest.fixture
def run_world(tmp_path, monkeypatch) -> dict:
    """A small pinned parquet (4 rows per component) and a spec copy drawing 2 + 1 per component,
    pinned to it, served to the run in place of the v2 spec path."""
    components = SPEC["judges"]["qualification"]["components"]
    rows = [
        {
            "dataset": component,
            "claim": f"Compound {c}{i} lowers serum urate in adults.",
            "source": f"In a trial, compound {c}{i} lowered serum urate.",
            "label": ["SUPPORT", "NEI", "CONTRADICT", "SUPPORT"][i],
        }
        for c, component in enumerate(components)
        for i in range(4)
    ]
    parquet = tmp_path / "medfact.parquet"
    write_parquet(parquet, rows)
    spec = copy.deepcopy(SPEC)
    spec["judges"]["qualification"]["items_per_component"] = RUN_ITEMS
    spec["judges"]["qualification"]["pilot_items_per_component"] = RUN_PILOT
    [entry] = [entry for entry in spec["inputs"] if entry["name"] == "medfact_bench"]
    entry["pin"]["value"] = hashlib.sha256(parquet.read_bytes()).hexdigest()
    spec_path = tmp_path / "protocol_spec.v2.json"
    spec_path.write_text(json.dumps(spec), encoding="utf-8")
    real_paths = gate_b_protocol.paths

    def paths(version: int):
        if version != 2:
            return real_paths(version)
        return tmp_path / "protocol_manifest.v2.json", tmp_path / "answer_key.v2.json", spec_path

    monkeypatch.setattr(gate_b_protocol, "paths", paths)
    monkeypatch.setattr(gate_b_judge, "paths", paths, raising=False)
    out_dir = tmp_path / "out"
    out_dir.mkdir()
    return {"spec": spec, "parquet": parquet, "out": out_dir / "record.json"}


def log_of(out: Path) -> Path:
    return Path(f"{out}.calls.jsonl")


def log_lines(out: Path) -> list[dict]:
    return [json.loads(line) for line in log_of(out).read_text(encoding="utf-8").splitlines()]


def run(world: dict, command: str, transport, env: dict = RUN_ENV, out: Path | None = None) -> int:
    return _run(
        command,
        world["parquet"],
        world["out"] if out is None else out,
        transport=transport,
        env=env,
        sleep=lambda seconds: None,
    )


def test_run_qualify_writes_the_record_from_the_logged_calls(run_world):
    transport = Responder()
    assert run(run_world, "qualify", transport) == 0
    calls = 2 * RUN_ITEMS * 5
    assert len(transport.calls) == calls
    lines = log_lines(run_world["out"])
    assert len(lines) == calls
    record = json.loads(run_world["out"].read_text(encoding="utf-8"))
    assert len(record["items"]) == RUN_ITEMS * 5
    logged = sorted(json.dumps(line["call"], sort_keys=True) for line in lines)
    kept = sorted(
        json.dumps(call, sort_keys=True)
        for role in record["calls"]
        for call in record["calls"][role]
    )
    assert logged == kept


def test_run_keeps_finished_calls_when_a_later_call_stops_the_run(run_world):
    drifted = zai_body(reply_json("entailed"), model="glm-5.4")
    transport = Responder({4: drifted})
    assert raised_codes(lambda: run(run_world, "qualify", transport)) == {"judge_drift"}
    assert len(transport.calls) == 4
    lines = log_lines(run_world["out"])
    assert len(lines) == 4  # the drifted reply is logged too
    assert lines[-1]["call"]["outcome"] == "judge_drift"
    assert lines[-1]["call"]["returned_model"] == "glm-5.4"
    assert all(line["call"]["outcome"] == "ok" for line in lines[:-1])
    assert not run_world["out"].exists()


def test_run_logs_the_provider_refused_call_then_stops(run_world):
    transport = Responder({3: HttpError(402, {"error": "billing"})})
    assert raised_codes(lambda: run(run_world, "qualify", transport)) == {"provider_refused"}
    lines = log_lines(run_world["out"])
    assert len(lines) == 3
    assert lines[-1]["call"]["outcome"] == "http_402"
    assert not run_world["out"].exists()


def test_run_refuses_an_existing_out_or_missing_folder_before_the_first_call(run_world):
    out = run_world["out"]
    out.write_text("{}\n", encoding="utf-8")
    transport = Responder()
    assert raised_codes(lambda: run(run_world, "qualify", transport)) == {"already_frozen"}
    assert not log_of(out).exists()
    out.unlink()
    log_of(out).write_text("", encoding="utf-8")
    assert raised_codes(lambda: run(run_world, "qualify", transport)) == {"already_frozen"}
    assert log_of(out).read_text(encoding="utf-8") == ""
    missing = out.parent / "no-such-folder" / "record.json"
    assert raised_codes(lambda: run(run_world, "qualify", transport, out=missing)) == {"schema"}
    assert transport.calls == []


@pytest.mark.parametrize("key", ["ANTHROPIC_API_KEY", "GLM_API_KEY"])
def test_run_refuses_a_missing_api_key_before_any_call(run_world, key):
    env = {k: v for k, v in RUN_ENV.items() if k != key}
    transport = Responder()
    assert raised_codes(lambda: run(run_world, "pilot", transport, env=env)) == {"judge_config"}
    assert transport.calls == []
    assert not log_of(run_world["out"]).exists()


def test_cli_refuses_an_unpinned_medfact_file(run_world):
    data = run_world["parquet"].read_bytes()
    run_world["parquet"].write_bytes(data + b"\0")
    transport = Responder()
    assert raised_codes(lambda: run(run_world, "pilot", transport)) == {"input_pin"}
    assert transport.calls == []
    assert not log_of(run_world["out"]).exists()


def test_cli_plans_calls_before_the_first_call(run_world, monkeypatch):
    def no_budget(manifest: dict) -> dict:
        lines = [
            {**line, "cases": 0, "calls": 0} for line in run_world["spec"]["judge_budget"]["lines"]
        ]
        return {"lines": lines, "total_calls": 0}

    monkeypatch.setattr(gate_b_judge, "judge_calls", no_budget)
    transport = Responder()
    assert raised_codes(lambda: run(run_world, "pilot", transport)) == {"over_budget"}
    assert transport.calls == []
    assert not log_of(run_world["out"]).exists()


@pytest.mark.skipif(not MEDFACT_PATH.exists(), reason="pinned MedFact-Bench parquet not fetched")
def test_cli_pilot_makes_200_calls_in_seeded_order_and_cannot_qualify(tmp_path):
    rows = read_medfact(MEDFACT_PATH)
    pilot = draw_medfact(rows, SPEC)["pilot"]
    by_index = {row["index"]: row for row in pilot}
    order = [int(key) for key in own_order(SPEC["seed"], [str(index) for index in by_index])]
    out = tmp_path / "pilot.json"
    transport = Responder()
    code = _run(
        "pilot", MEDFACT_PATH, out, transport=transport, env=RUN_ENV, sleep=lambda seconds: None
    )
    assert code == 0
    assert len(transport.calls) == 200
    assert [line["index"] for line in log_lines(out)] == [i for i in order for _ in range(2)]
    assert [url for url, *_ in transport.calls] == [ANTHROPIC_URL, ZAI_URL] * 100
    for (_, _, body, _), index in zip(
        transport.calls, [i for i in order for _ in range(2)], strict=True
    ):
        assert by_index[index]["claim"] in body["messages"][0]["content"]
    record = json.loads(out.read_text(encoding="utf-8"))
    assert record["pilot"] is True
    assert record["qualified"] is False
    hashes = prompt_hashes(SPEC)
    assert raised_codes(
        lambda: require_qualified(
            JUDGES, [record], prompt_hashes=hashes, spec=SPEC, first_held_out_judged_at=None
        )
    ) == {"unqualified"}


# --- Review round 1: correction, kappa, outcome (R10) and deletion survivors -------------------

PERFECT = [(True, True)] * 50 + [(False, False)] * 50


@pytest.mark.parametrize(("catch", "false_alarm"), [(0.2, 0.2), (0.1, 0.2)], ids=["equal", "below"])
def test_correction_with_catch_not_above_false_alarm_is_refused(catch, false_alarm):
    assert raised_codes(lambda: corrected_rate(0.3, catch, false_alarm)) == {"correction_undefined"}


def test_correction_with_catch_not_above_false_alarm_in_a_resample_is_refused():
    pairs = [
        (True, True),
        (True, True),
        (True, False),
        (False, True),
        (False, False),
        (False, False),
    ]
    gate_cases = [[True, False]] * 5
    assert raised_codes(
        lambda: corrected_interval(pairs, gate_cases, resamples=200, seed=20261209)
    ) == {"correction_undefined"}


@pytest.mark.parametrize(
    ("pairs", "gate_cases"),
    [
        (PERFECT, []),
        (PERFECT, [[]]),
        ([(True, True)] * 10, [[True, False]] * 5),
        ([(False, False)] * 10, [[True, False]] * 5),
    ],
    ids=["no_case", "empty_case", "no_expert_entailed", "no_expert_not_entailed"],
)
def test_correction_without_gate_items_is_refused(pairs, gate_cases):
    assert raised_codes(
        lambda: corrected_interval(pairs, gate_cases, resamples=50, seed=20261209)
    ) == {"correction_undefined"}


def test_kappa_of_two_constant_raters_is_none():
    assert kappa([True, True, True], [True, True, True]) is None
    assert kappa([False, False], [False, False]) is None


@pytest.mark.parametrize(
    ("low", "high"), [(0.2, 0.1), (-0.01, 0.1), (0.05, 1.01)], ids=["crossed", "below_0", "above_1"]
)
def test_gate_outcome_refuses_a_broken_interval(low, high):
    with pytest.raises(AssertionError):
        gate_outcome(low=low, high=high, audited=200, minimum=200, limit=0.10, panel_qualified=True)


def test_corrected_interval_widens_when_only_qualification_varies():
    """Every gate case has 7 of 50 flagged, so resampling cases changes nothing: a width above zero
    can only come from resampling the qualification pairs."""
    pairs = (
        [(True, True)] * 90 + [(True, False)] * 10 + [(False, True)] * 10 + [(False, False)] * 90
    )
    gate_cases = [[True] * 7 + [False] * 43 for _ in range(10)]
    point, low, high = corrected_interval(pairs, gate_cases, resamples=500, seed=20261209)
    assert point == pytest.approx(0.05)
    assert low < point - 0.005
    assert high > point + 0.005


def test_corrected_interval_resamples_whole_cases():
    """A perfect panel corrects nothing. Half the cases are all flagged: resampling 10 cases gives an
    upper end near 0.8, resampling 200 claims one near 0.57."""
    gate_cases = [[True] * 20] * 5 + [[False] * 20] * 5
    point, low, high = corrected_interval(PERFECT, gate_cases, resamples=2000, seed=20261209)
    assert point == pytest.approx(0.5)
    assert high >= 0.7
    assert low <= 0.3


def test_corrected_interval_ends_are_the_2_5th_and_97_5th():
    """40 one-claim cases, half flagged, a perfect panel: each resample's rate is Binomial(40, 0.5)/40.
    Its 2.5th percentile is 14/40 (cdf 1.9% at 13, 4.0% at 14) and its 5th 15/40; the 97.5th is
    26/40 and the 95th 25/40."""
    gate_cases = [[True]] * 20 + [[False]] * 20
    point, low, high = corrected_interval(PERFECT, gate_cases, resamples=10000, seed=20261209)
    assert point == pytest.approx(0.5)
    assert low == pytest.approx(14 / 40)
    assert high == pytest.approx(26 / 40)


def test_rubric_matching_the_spec_passes():
    check_rubric(SPEC)


@pytest.mark.parametrize(
    "edit",
    [
        lambda spec: spec["annotators"]["rubric"]["support_labels"].remove("cannot_tell"),
        lambda spec: spec["annotators"]["rubric"]["counts_as_unsupported"].remove(
            "partly_entailed"
        ),
        lambda spec: spec["judges"]["qualification"]["label_map"].update({"NEI": "entailed"}),
    ],
    ids=["support_labels", "counts_as_unsupported", "label_map"],
)
def test_rubric_differing_from_the_spec_is_schema(edit):
    spec = copy.deepcopy(SPEC)
    edit(spec)
    assert raised_codes(lambda: check_rubric(spec)) == {"schema"}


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


def test_planned_calls_on_an_unknown_line_are_refused():
    assert raised_codes(lambda: plan_calls(budget_manifest(), "no_such_line", 1)) == {"schema"}


# --- Review round 2: retry wait and provider_down (R11) ----------------------------------------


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


class FlakyZai(Responder):
    """judge_1 always answers; judge_2's nth logical call fails in transport on every attempt when
    `plan[n]` is True."""

    def __init__(self, plan: list[bool]) -> None:
        super().__init__()
        self.plan = list(plan)
        self.failed_attempts = 0

    def __call__(self, url: str, headers: dict, body: dict, timeout: float) -> dict:
        if url != ZAI_URL or not self.plan[0]:
            if url == ZAI_URL:
                self.plan.pop(0)
            return super().__call__(url, headers, body, timeout)
        self.calls.append((url, copy.deepcopy(headers), copy.deepcopy(body), timeout))
        self.failed_attempts += 1
        if self.failed_attempts == 1 + SPEC["judges"]["calls"]["transport_retries_max"]:
            self.failed_attempts = 0
            self.plan.pop(0)
        raise TransportError("503")


def run_with_sleeps(world: dict, transport) -> tuple[list[float], int]:
    sleeps: list[float] = []
    code = _run(
        "qualify",
        world["parquet"],
        world["out"],
        transport=transport,
        env=RUN_ENV,
        sleep=sleeps.append,
    )
    return sleeps, code


def test_consecutive_transport_failures_stop_the_run(run_world):
    assert SPEC["judges"]["calls"]["consecutive_transport_failures_max"] == 5
    sleeps: list[float] = []

    def go() -> None:
        _run(
            "qualify",
            run_world["parquet"],
            run_world["out"],
            transport=FlakyZai([True] * 10),
            env=RUN_ENV,
            sleep=sleeps.append,
        )

    assert raised_codes(go) == {"provider_down"}
    lines = log_lines(run_world["out"])
    failed = [line for line in lines if line["call"]["outcome"] == "transport_failed"]
    assert len(failed) == 5
    assert {line["call"]["role"] for line in failed} == {"judge_2"}
    assert lines[-1]["call"]["outcome"] == "transport_failed"
    assert len(lines) == 10  # five rows, judge_1 then judge_2
    assert sleeps == [10] * 5
    assert not run_world["out"].exists()


def test_a_reply_resets_the_failure_count(run_world):
    plan = [True] * 4 + [False] + [True] * 4 + [False]
    sleeps, code = run_with_sleeps(run_world, FlakyZai(plan))
    assert code == 0
    record = json.loads(run_world["out"].read_text(encoding="utf-8"))
    assert record["no_reply"]["judge_2"] == {"transport_failed": 8}
    assert record["no_reply"]["judge_1"] == {}
    assert sleeps == [10] * 8


# --- Review round 2: no reply in the exam (R12) ------------------------------------------------

EXCLUDED = {
    reason: dict.fromkeys(SPEC["judges"]["qualification"]["components"], 0)
    for reason in ("over_cap", "labelled_both_ways", "repeated_pair")
}
EXCLUDED["over_cap"]["scifact"] = 81


def no_reply_call(model: ModelConfig, kind: str) -> dict:
    if kind == "transport_failed":
        script = [TransportError("a"), TransportError("b")]
    elif kind == "http_400":
        script = [HttpError(400, {"error": "bad"})]
    else:
        script = [{"model": model.api_id}]
    record, _ = run_call(model, script)
    assert record["outcome"] == kind
    return record


def exam(items: dict, calls: dict) -> dict:
    return qualification_record(
        SPEC,
        JUDGES,
        items,
        calls,
        prompt_hashes=HASHES,
        started_at="2026-12-10T09:00:00+00:00",
        finished_at="2026-12-10T10:00:00+00:00",
    )


def test_exam_rows_without_a_reply_leave_the_matrices():
    items, calls = qualification_inputs(418, 82)
    calls["judge_1"][0] = no_reply_call(OPUS, "transport_failed")  # a row judge_1 caught
    calls["judge_1"][1] = no_reply_call(OPUS, "http_400")  # a row judge_1 caught
    calls["judge_2"][HALF] = no_reply_call(GLM, "malformed_response")  # a judge_2 false alarm
    record = exam(items, calls)
    assert record["no_reply"] == {
        "judge_1": {"transport_failed": 1, "http_400": 1},
        "judge_2": {"malformed_response": 1},
    }
    panel = record["panel"]
    assert (panel["caught"], panel["missed"]) == (416, 82)
    assert (panel["false_alarms"], panel["correct_passes"]) == (81, 418)
    judge_1 = record["per_judge"]["judge_1"]
    assert (judge_1["caught"], judge_1["missed"]) == (416, 82)
    assert (judge_1["false_alarms"], judge_1["correct_passes"]) == (0, 500)
    judge_2 = record["per_judge"]["judge_2"]
    assert (judge_2["caught"], judge_2["missed"]) == (0, 500)
    assert (judge_2["false_alarms"], judge_2["correct_passes"]) == (81, 418)
    assert record["catch_interval"] == pytest.approx(own_wilson(416, 498))
    assert record["false_alarm_interval"] == pytest.approx(own_wilson(81, 499))
    assert record["calls"]["judge_1"][0]["outcome"] == "transport_failed"  # still stored


@pytest.mark.parametrize(("rows", "qualified"), [(10, True), (11, False)])
def test_qualification_with_more_than_ten_no_reply_rows_is_unqualified(rows, qualified):
    assert SPEC["judges"]["qualification"]["no_reply_rows_max"] == 10
    items, calls = qualification_inputs(470, 40)  # far inside both bounds
    failed = no_reply_call(GLM, "transport_failed")
    for i in range(2 * HALF - rows, 2 * HALF):  # entailed rows both judges passed
        calls["judge_2"][i] = copy.deepcopy(failed)
    record = exam(items, calls)
    assert sum(record["no_reply"]["judge_2"].values()) == rows
    assert own_wilson(470, HALF)[0] >= 0.8
    assert own_wilson(40, HALF - rows)[1] <= 0.2
    assert record["qualified"] is qualified


def test_refused_and_unparsable_still_count_as_flags_in_the_exam():
    items, calls = qualification_inputs(418, 82)
    refused, _ = run_call(OPUS, [anthropic_body("no", stop_reason="refusal")])
    unparsable, _ = run_call(OPUS, [anthropic_body("maybe")])
    capped, _ = run_call(OPUS, [anthropic_body('{"label', stop_reason="max_tokens")])
    for offset, call in enumerate([refused, unparsable, capped], 1):
        calls["judge_1"][2 * HALF - offset] = call  # entailed rows both judges passed
    record = exam(items, calls)
    assert record["no_reply"] == {"judge_1": {}, "judge_2": {}}
    assert (record["panel"]["false_alarms"], record["panel"]["correct_passes"]) == (85, 415)
    assert record["per_judge"]["judge_1"]["false_alarms"] == 3


@pytest.mark.parametrize(
    ("no_reply", "passes"),
    [
        ({"judge_1": {"transport_failed": 6, "http_400": 4}, "judge_2": {}}, True),
        ({"judge_1": {}, "judge_2": {"transport_failed": 6, "malformed_response": 5}}, False),
        ({"judge_1": {"transport_failed": 11}, "judge_2": {}}, False),
    ],
    ids=["ten", "eleven_by_two_reasons", "eleven"],
)
def test_require_qualified_recomputes_with_the_no_reply_rule(no_reply, passes):
    record = stored(no_reply=no_reply)
    if passes:
        require([record])
    else:
        assert raised_codes(lambda: require([record])) == {"unqualified"}


def test_require_qualified_refuses_a_record_without_no_reply_counts():
    record = stored()
    del record["no_reply"]
    assert raised_codes(lambda: require([record])) == {"unqualified"}


# --- Review round 2: one row per (claim, source) (R13) -----------------------------------------


def own_eligible(rows: list[dict], spec: dict) -> dict[str, list[int]]:
    """The spec's eligible rows per component, written here: within the caps, one row per distinct
    (claim, source), the lowest index; a pair labelled both entailed and not entailed is dropped."""
    caps = spec["judges"]["inputs"]
    label_map = spec["judges"]["qualification"]["label_map"]
    groups: dict[tuple[str, str, str], list[dict]] = {}
    for row in rows:
        if utf16_units(row["claim"]) > caps["claim_chars_max"]:
            continue
        if utf16_units(row["source"]) > caps["passage_chars_max"]:
            continue
        groups.setdefault((row["dataset"], row["claim"], row["source"]), []).append(row)
    eligible: dict[str, list[int]] = {c: [] for c in spec["judges"]["qualification"]["components"]}
    for (dataset, _, _), members in groups.items():
        if len({label_map[row["label"]] == "entailed" for row in members}) == 1:
            eligible[dataset].append(min(row["index"] for row in members))
    return eligible


def test_draw_medfact_takes_each_claim_and_source_once():
    spec = small_medfact_spec()
    spec["judges"]["qualification"]["items_per_component"] = 2
    spec["judges"]["qualification"]["pilot_items_per_component"] = 1
    pairs = [
        ("healthver", "A", "a", "SUPPORT"),  # 0 kept
        ("healthver", "A", "a", "SUPPORT"),  # 1 repeated_pair
        ("healthver", "B", "b", "SUPPORT"),  # 2 labelled_both_ways
        ("healthver", "B", "b", "NEI"),  # 3 labelled_both_ways
        ("healthver", "C", "c", "NEI"),  # 4 kept
        ("healthver", "C", "c", "CONTRADICT"),  # 5 repeated_pair: both not entailed
        ("healthver", "D", "d", "SUPPORT"),  # 6 kept
        ("healthver", "E", "e" * 2001, "SUPPORT"),  # 7 over_cap
        ("healthver", "A", "a2", "SUPPORT"),  # 8 kept: another source
        ("scifact", "S1", "s1", "NEI"),  # 9 kept
        ("scifact", "S2", "s2", "SUPPORT"),  # 10 kept
        ("scifact", "S3", "s3", "CONTRADICT"),  # 11 kept
        ("scifact", "S2", "s2", "SUPPORT"),  # 12 repeated_pair
    ]
    rows = [
        {"index": i, "dataset": d, "claim": c, "source": s, "label": label}
        for i, (d, c, s, label) in enumerate(pairs)
    ]
    assert own_eligible(rows, spec) == {"healthver": [0, 4, 6, 8], "scifact": [9, 10, 11]}
    seed = spec["seed"]
    healthver = own_draw(seed, rows, [0, 4, 6, 8])
    scifact = own_draw(seed, rows, [9, 10, 11])
    for order in (rows, list(reversed(rows))):
        drawn = draw_medfact(order, spec)
        assert keys_of(drawn["qualification"]) == healthver[:2] + scifact[:2]
        assert keys_of(drawn["pilot"]) == healthver[2:3] + scifact[2:3]
        assert drawn["excluded"] == {
            "over_cap": {"healthver": 1, "scifact": 0},
            "labelled_both_ways": {"healthver": 2, "scifact": 0},
            "repeated_pair": {"healthver": 2, "scifact": 1},
        }
