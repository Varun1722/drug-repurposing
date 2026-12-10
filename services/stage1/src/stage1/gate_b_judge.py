"""Gate B judge (013r, protocol v3): prompts, calls, labels and the judged error gates.

One judge (Claude Opus 5.5) and the d2 reviewer, qualification waived; the spec is
`protocol_spec.v3.json` and there is no command line. Providers are reached only through an
injected `Transport`; `http_transport` is the real one. Every rule value (caps, effort, seed,
sizes, thresholds) comes from the spec, never from a default here. Violations are
`ProtocolError` strings `"<code>: <detail>"`, as in gate_b_protocol.
"""

import hashlib
import json
import random
import re
import statistics
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import datetime
from math import isfinite
from pathlib import Path

import requests

from stage1.gate_b_protocol import ProtocolError, judge_calls
from stage1.paths import ROOT

REPO_ROOT = ROOT.parents[1]  # spec prompt paths are relative to the repository root

PROVIDER_FAMILIES = {"anthropic": "claude", "zai": "glm", "openai": "gpt"}
# Mirrors of the v3 rubric, for the functions the interface gives no spec; `check_rubric` pairs
# them with the spec before any run.
SUPPORT_LABELS = ("entailed", "partly_entailed", "not_entailed", "cannot_tell")
UNSUPPORTED_LABELS = ("partly_entailed", "not_entailed", "cannot_tell")

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
ZAI_URL = "https://api.z.ai/api/paas/v4/chat/completions"
API_KEY_ENV = {"anthropic": "ANTHROPIC_API_KEY", "zai": "GLM_API_KEY"}
# stop or finish reason -> outcome; any other reason is stored as "stop_<reason>"
ANTHROPIC_STOPS = {
    "end_turn": "ok",
    "stop_sequence": "ok",
    "max_tokens": "output_cap",
    "refusal": "refused",
}
ZAI_STOPS = {"stop": "ok", "length": "output_cap", "sensitive": "refused"}

PROMPT_BYTES_MAX = 20_000  # a prompt file is under 2 kB; a larger one is not ours
_PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")
_HEADER = re.compile(r"\A<!--.*?-->\s*", re.DOTALL)  # the placeholder notes, never sent


def _refuse(code: str, detail: str):
    raise ProtocolError([f"{code}: {detail}"])


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def utf16_units(text: str) -> int:
    """Length as 007b counts it: UTF-16 code units."""
    return len(text.encode("utf-16-le")) // 2


def check_rubric(spec: dict) -> None:
    """The module's label constants equal the spec's: a pair check before any run."""
    rubric = spec["annotators"]["rubric"]
    stored = (list(rubric["support_labels"]), list(rubric["counts_as_unsupported"]))
    if stored != (list(SUPPORT_LABELS), list(UNSUPPORTED_LABELS)):
        _refuse("schema", "the spec's rubric labels differ from gate_b_judge's")


# --- the panel -------------------------------------------------------------------------------


@dataclass(frozen=True)
class ModelConfig:
    role: str
    provider: str
    api_id: str
    family: str
    effort: str


def generator_family(llm_provider: str, spec: dict) -> str:
    families = spec["annotators"]["generator_families"]
    if llm_provider not in families:
        _refuse("judge_family", f"generator provider {llm_provider!r} has no known family")
    return families[llm_provider]


def models_from_env(spec: dict, env: Mapping[str, str]) -> dict[str, ModelConfig]:
    check_rubric(spec)
    problems, models = [], {}
    for role in spec["annotators"]["roles"]:
        value = env.get(role["env"], "")
        provider, _, api_id = value.partition(":")
        if provider in PROVIDER_FAMILIES and api_id.strip() == api_id and api_id:
            models[role["role"]] = ModelConfig(
                role=role["role"],
                provider=provider,
                api_id=api_id,
                family=PROVIDER_FAMILIES[provider],
                effort=spec["judges"]["effort"],
            )
        else:
            problems.append(f"judge_config: {role['env']}={value!r} is not <provider>:<api_id>")
    if problems:
        raise ProtocolError(problems)
    return models


def check_panel(models: dict[str, ModelConfig], *, generator_provider: str, spec: dict) -> None:
    family = generator_family(generator_provider, spec)
    clashes = [
        f"judge_family: {role} ({model.api_id}) is in the generator's family {family!r}"
        for role, model in models.items()
        if model.family == family
    ]
    if clashes:
        raise ProtocolError(clashes)


# --- transport -------------------------------------------------------------------------------


class TransportError(RuntimeError):
    """A request error, timeout, HTTP 429 or 5xx, or Z.ai `network_error`: the only retried ones.

    `retry_after` is the provider's retry-after header in seconds, when it sent a number."""

    def __init__(self, message: str, retry_after: float | None = None):
        self.retry_after = retry_after
        super().__init__(message)


class HttpError(RuntimeError):
    """Any other HTTP error status: never retried; stored as outcome `http_<status>`."""

    def __init__(self, status: int, body):
        self.status = status
        self.body = body
        super().__init__(f"HTTP {status}")


class StoppedCall(ProtocolError):
    """A call whose reply stops the run; `.call` is its record, stored before the run ends."""

    def __init__(self, call: dict, violation: str):
        self.call = call
        super().__init__([violation])


class ProviderRefused(StoppedCall):
    """HTTP 401, 402, 403 or 404 (key, billing, access or model id): the run stops."""

    def __init__(self, call: dict):
        detail = f"{call['role']} {call['api_id']} {call['outcome']}"
        super().__init__(call, f"provider_refused: {detail}")


class JudgeDrift(StoppedCall):
    """The provider answered with another model than the configured one: the run stops."""

    def __init__(self, call: dict):
        detail = f"{call['role']} asked {call['api_id']}, got {call['returned_model']}"
        super().__init__(call, f"judge_drift: {detail}")


class JudgeRefused(StoppedCall):
    """The provider refused to answer (v3's `calls.refused`: raise): the run stops."""

    def __init__(self, call: dict):
        super().__init__(call, "Refused by the judge model")


Transport = Callable[[str, dict, dict, float], dict]
# Every later call would fail the same way, so these stop the run instead of being stored only.
PROVIDER_REFUSED_STATUSES = (401, 402, 403, 404)
ZAI_NETWORK_ERROR = "network_error"  # Z.ai's finish_reason for a failed transfer: retried


def http_transport(url: str, headers: dict, body: dict, timeout_s: float) -> dict:
    try:
        response = requests.post(url, headers=headers, json=body, timeout=timeout_s)
    except requests.RequestException as error:
        raise TransportError(str(error)) from error
    if response.status_code == 429 or response.status_code >= 500:
        retry_after = _retry_after(response.headers.get("retry-after"))
        raise TransportError(f"HTTP {response.status_code}", retry_after=retry_after)
    try:
        parsed = response.json()
    except ValueError as error:
        if response.ok:  # a 2xx that is not JSON is a broken transfer, so it is retried
            raise TransportError(f"HTTP {response.status_code} body is not JSON") from error
        raise HttpError(response.status_code, response.text) from error
    if not response.ok:
        raise HttpError(response.status_code, parsed)
    return parsed


def _retry_after(value) -> float | None:
    """Seconds from a numeric retry-after header; an HTTP date or anything else is None."""
    if value is None:
        return None
    try:
        seconds = float(value)
    except ValueError:
        return None
    if not isfinite(seconds) or seconds < 0:
        return None
    return seconds


def _retry_wait(retry_after: float | None, calls: dict) -> float:
    if retry_after is None:
        return calls["retry_wait_seconds"]
    return min(retry_after, calls["retry_after_max_seconds"])


def _api_key(provider: str, env: Mapping[str, str]) -> str:
    if provider not in API_KEY_ENV:
        _refuse("judge_config", f"no transport for provider {provider!r}")
    key = env.get(API_KEY_ENV[provider], "")
    if not key:
        _refuse("judge_config", f"{API_KEY_ENV[provider]} is not set")
    return key


def _request(model: ModelConfig, prompt: str, spec: dict, env: Mapping[str, str]):
    key = _api_key(model.provider, env)
    messages = [{"role": "user", "content": prompt}]
    tokens_max = spec["judges"]["calls"]["output_tokens_max"]
    if model.provider == "anthropic":
        # Opus 5.5 thinks adaptively and always; sent explicitly so the stored request shows it.
        headers = {"x-api-key": key, "anthropic-version": ANTHROPIC_VERSION}
        body = {
            "model": model.api_id,
            "max_tokens": tokens_max,
            "thinking": {"type": "adaptive"},
            "output_config": {"effort": model.effort},
            "messages": messages,
        }
        return ANTHROPIC_URL, headers, body
    # temperature, top_p and do_sample are deliberately not sent: the provider's defaults apply,
    # and the request stored with every call shows that none was set.
    headers = {"Authorization": f"Bearer {key}"}
    body = {
        "model": model.api_id,
        "max_tokens": tokens_max,
        "thinking": {"type": "enabled"},
        "reasoning_effort": model.effort,
        "messages": messages,
    }
    return ZAI_URL, headers, body


def _token_count(value) -> int | None:
    """A whole number, given as int or as a whole float; anything else is not a count."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def _reply(provider: str, body) -> dict | None:
    """Text, stop reason, model and tokens from a provider body; None if it lacks one of them."""
    try:
        if provider == "anthropic":
            text = "".join(b["text"] for b in body["content"] if b["type"] == "text")
            stop, stops = body["stop_reason"], ANTHROPIC_STOPS
            tokens = body["usage"]["input_tokens"], body["usage"]["output_tokens"]
        else:
            choice = body["choices"][0]
            text, stop, stops = choice["message"]["content"], choice["finish_reason"], ZAI_STOPS
            tokens = body["usage"]["prompt_tokens"], body["usage"]["completion_tokens"]
        model = body["model"]
    except (KeyError, IndexError, TypeError):
        return None
    if not (isinstance(text, str) and isinstance(model, str) and isinstance(stop, str)):
        return None
    counts = [_token_count(t) for t in tokens]
    if None in counts:
        return None
    outcome = stops.get(stop, f"stop_{stop}")
    return {"text": text, "outcome": outcome, "returned_model": model, "tokens": counts}


def _zai_network_error(provider: str, body) -> bool:
    if provider != "zai" or not isinstance(body, dict):
        return False
    choices = body.get("choices")
    if not (isinstance(choices, list) and choices and isinstance(choices[0], dict)):
        return False
    return choices[0].get("finish_reason") == ZAI_NETWORK_ERROR


def _stop_if_refused(record: dict, calls: dict) -> None:
    """A provider refusal is stored, then stops the run."""
    assert calls["refused"] == "raise", calls["refused"]
    if record["outcome"] == "refused":
        raise JudgeRefused(record)


def call_model(
    model: ModelConfig,
    prompt: str,
    *,
    spec: dict,
    transport: Transport,
    env: Mapping[str, str],
    sleep: Callable[[float], None],
) -> dict:
    """One logical call: at most 1 + transport_retries_max attempts, retried on transport only."""
    calls = spec["judges"]["calls"]
    url, headers, body = _request(model, prompt, spec, env)
    record = {
        "role": model.role,
        "provider": model.provider,
        "api_id": model.api_id,
        "effort": model.effort,
        "prompt_sha256": _sha256(prompt.encode()),
        "request": body,  # the headers, which hold the key, are never stored
        "attempts": 0,
        "outcome": "transport_failed",
        "text": None,
        "returned_model": None,
        "input_tokens": None,
        "output_tokens": None,
        "raw": None,
    }
    attempts_max = 1 + calls["transport_retries_max"]
    for attempt in range(1, attempts_max + 1):
        record["attempts"] = attempt
        try:
            raw = transport(url, headers, body, calls["timeout_seconds"])
        except TransportError as error:
            record["raw"] = None
            if attempt < attempts_max:
                sleep(_retry_wait(error.retry_after, calls))
            continue
        except HttpError as error:
            record.update(outcome=f"http_{error.status}", raw=error.body)
            if error.status in PROVIDER_REFUSED_STATUSES:
                raise ProviderRefused(record) from error
            return record
        record["raw"] = raw
        if _zai_network_error(model.provider, raw):  # a transport failure inside a 200: kept
            if attempt < attempts_max:
                sleep(_retry_wait(None, calls))
            continue
        reply = _reply(model.provider, raw)
        if reply is None:  # outside data in an unexpected shape: kept verbatim with its reason
            record["outcome"] = "malformed_response"
            return record
        if reply["returned_model"] != model.api_id:  # a paid reply too: kept on the error
            record.update(
                outcome="judge_drift",
                text=reply["text"],
                returned_model=reply["returned_model"],
                input_tokens=reply["tokens"][0],
                output_tokens=reply["tokens"][1],
            )
            raise JudgeDrift(record)
        record.update(
            outcome=reply["outcome"],
            text=reply["text"],
            returned_model=reply["returned_model"],
            input_tokens=reply["tokens"][0],
            output_tokens=reply["tokens"][1],
        )
        _stop_if_refused(record, calls)
        return record
    return record


# --- labels ----------------------------------------------------------------------------------


def parse_support(call: dict) -> tuple[str, str]:
    """(label, reason): the reply's label and "ok", or cannot_tell with why."""
    if call["outcome"] != "ok":
        return "cannot_tell", call["outcome"]
    try:
        reply = json.loads(call["text"].strip())
    except ValueError:
        return "cannot_tell", "unparsable"
    if (
        isinstance(reply, dict)
        and set(reply) == {"label", "reason"}
        and reply["label"] in SUPPORT_LABELS
        and isinstance(reply["reason"], str)
    ):
        return reply["label"], "ok"
    return "cannot_tell", "unparsable"


def unsupported(label: str) -> bool:
    assert label in SUPPORT_LABELS, label
    return label in UNSUPPORTED_LABELS


# --- prompts ---------------------------------------------------------------------------------


def prompt_paths(spec: dict) -> dict[str, Path]:
    return {f["role"]: REPO_ROOT / f["path"] for f in spec["judges"]["prompts"]["files"]}


def read_prompt(path: Path) -> bytes:
    data = path.read_bytes()
    assert len(data) <= PROMPT_BYTES_MAX, path
    return data


def prompt_hashes(spec: dict) -> dict[str, str]:
    return {role: _sha256(read_prompt(path)) for role, path in prompt_paths(spec).items()}


def render(template: str, values: dict[str, str]) -> str:
    """One pass, so a value that itself looks like a placeholder is never expanded."""
    body = _HEADER.sub("", template, count=1)
    named = _PLACEHOLDER.findall(body)
    assert sorted(named) == sorted(values), (named, sorted(values))
    return _PLACEHOLDER.sub(lambda match: values[match.group(1)], body)


def _item_violations(item: dict, inputs: dict) -> list[str]:
    out = []
    if utf16_units(item["claim"]) > inputs["claim_chars_max"]:
        out.append(
            f"item_refused: claim is {utf16_units(item['claim'])} characters, "
            f"over claim_chars_max {inputs['claim_chars_max']}"
        )
    count = len(item["passages"])
    if count == 0 or count > inputs["passages_per_claim_max"]:
        out.append(f"item_refused: {count} passages, not 1 to {inputs['passages_per_claim_max']}")
    for number, passage in enumerate(item["passages"], start=1):
        if utf16_units(passage) > inputs["passage_chars_max"]:
            out.append(
                f"item_refused: passage {number} is {utf16_units(passage)} characters, "
                f"over passage_chars_max {inputs['passage_chars_max']}"
            )
    return out


def render_claim_support(template: str, item: dict, *, spec: dict, forbidden: list[str]) -> str:
    """The claim and all its passages in one prompt, never truncated; refused over a cap."""
    if set(item) != {"claim", "passages"}:
        _refuse("blinding", f"an item carries keys other than claim and passages: {sorted(item)}")
    passages = item["passages"]
    if not (isinstance(item["claim"], str) and isinstance(passages, list)):
        _refuse("schema", "claim must be a string and passages a list")
    if not all(isinstance(p, str) for p in passages):
        _refuse("schema", "every passage must be a string")
    refusals = _item_violations(item, spec["judges"]["inputs"])
    if refusals:
        raise ProtocolError(refusals)
    numbered = "\n\n".join(f"[{n}] {p}" for n, p in enumerate(passages, start=1))
    prompt = render(template, {"claim": item["claim"], "passages": numbered})
    assert all(needle for needle in forbidden), "an empty needle matches every prompt"
    lowered = prompt.lower()
    found = sorted({needle for needle in forbidden if needle.lower() in lowered})
    if found:
        _refuse("blinding", f"the prompt names {found}")
    return prompt


def _when(stamp) -> datetime:
    """An ISO 8601 time with its UTC offset; a naive time cannot be ordered against another."""
    try:
        when = datetime.fromisoformat(stamp)
    except (TypeError, ValueError):
        when = None
    if when is None or when.utcoffset() is None:
        _refuse("schema", f"{stamp!r} is not an ISO 8601 time with a UTC offset")
    return when


def require_waived(
    models: dict[str, ModelConfig], *, prompt_hashes: dict[str, str], spec: dict
) -> None:
    """Every model role needs a waiver entry for its provider, api id and effort; the prompts
    must be the pinned ones."""
    assert set(prompt_hashes) == set(prompt_paths(spec)), sorted(prompt_hashes)
    judges = spec["judges"]
    waived = {
        (m["role"], m["provider"], m["api_id"], m["effort"])
        for m in judges["qualification_waiver"]["models"]
    }
    for role in (r["role"] for r in spec["annotators"]["roles"] if r["state"] == "model"):
        assert role in models, sorted(models)
        model = models[role]
        asked = (role, model.provider, model.api_id, model.effort)
        if asked not in waived:
            _refuse("not_waived", f"{asked} is not in the qualification waiver {sorted(waived)}")
    pinned = {f["role"]: f["sha256"] for f in judges["prompts"]["files"]}
    if prompt_hashes != pinned:
        _refuse("prompt_hash", f"the prompts {prompt_hashes} are not the pinned {pinned}")


# --- judged error gates and outcome ----------------------------------------------------------


def _strict_rate(cases: list[list[bool]]) -> float:
    items = sum(len(case) for case in cases)
    if items == 0:
        _refuse("no_items", "no judged item in the cases")
    return sum(sum(case) for case in cases) / items


def strict_interval(cases: list[list[bool]], *, spec: dict) -> tuple[float, float, float]:
    """(point, 2.5th, 97.5th) of the strict rate; one seeded bootstrap over whole cases.

    Each case is its items' unsupported flags (True = unsupported); no correction is applied."""
    rules = spec["thresholds"]["judged_error_gates"]
    if not cases:
        _refuse("no_items", "no case")
    point = _strict_rate(cases)
    assert rules["resamples"] >= 2, rules["resamples"]
    rng = random.Random(rules["seed"])
    values = [_strict_rate(rng.choices(cases, k=len(cases))) for _ in range(rules["resamples"])]
    cuts = statistics.quantiles(values, n=40, method="inclusive")  # 2.5% steps
    return point, cuts[0], cuts[-1]


def gate_outcome(*, low: float, high: float, audited: int, minimum: int, limit: float) -> str:
    """The spec's outcome_order."""
    assert 0 <= low <= high <= 1, (low, high)
    if low > limit:
        return "reject"
    if audited < minimum:
        return "insufficient_evidence"
    if high > limit:
        return "reject"
    return "pass"


def plan_calls(manifest: dict, line_name: str, planned: int) -> None:
    lines = {line["name"]: line for line in judge_calls(manifest)["lines"]}
    if line_name not in lines:
        _refuse("schema", f"judge_budget has no line {line_name!r}")
    if planned > lines[line_name]["calls"]:
        _refuse("over_budget", f"{line_name}: {planned} calls over {lines[line_name]['calls']}")


def standing(runs: list[dict], run: dict) -> str:
    """The first completed held-out run on a manifest decides; any later one is reported."""
    assert run["completed_at"] is not None, run["run_id"]
    same = [
        r
        for r in [*runs, run]
        if r["manifest_hash"] == run["manifest_hash"] and r["completed_at"] is not None
    ]
    first = min(same, key=lambda r: (_when(r["completed_at"]), r["run_id"]))
    if first["run_id"] == run["run_id"]:
        return "deciding"
    return "reported"
