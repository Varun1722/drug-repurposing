"""Gate B model review (013q, v2 panel; 013r, v3 single judge): prompts, calls, labels, exam.

    uv run --env-file <file> python -m stage1.gate_b_judge pilot --medfact PATH --out PATH
    uv run --env-file <file> python -m stage1.gate_b_judge qualify --medfact PATH --out PATH

Providers are reached only through an injected `Transport`; `http_transport` is the real one and
only the CLI passes it. Every rule value (caps, effort, seed, sizes, thresholds) comes from
`protocol_spec.v2.json`, never from a default here. Violations are `ProtocolError` strings
`"<code>: <detail>"`, as in gate_b_protocol.
"""

import argparse
import copy
import hashlib
import json
import os
import random
import re
import statistics
import sys
import time
from collections import Counter
from collections.abc import Callable, Mapping
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from math import isfinite, sqrt
from pathlib import Path
from statistics import NormalDist

import duckdb
import requests

from stage1.gate_b_protocol import (
    ProtocolError,
    judge_calls,
    load_version,
    paths,
    read_json,
    seeded_order,
)
from stage1.paths import ROOT

REPO_ROOT = ROOT.parents[1]  # spec prompt paths are relative to the repository root

PROVIDER_FAMILIES = {"anthropic": "claude", "zai": "glm", "openai": "gpt"}
# Mirrors of the v2 rubric, for the functions the interface gives no spec; `check_rubric` pairs
# them with the spec before any run.
SUPPORT_LABELS = ("entailed", "partly_entailed", "not_entailed", "cannot_tell")
UNSUPPORTED_LABELS = ("partly_entailed", "not_entailed", "cannot_tell")
LABEL_MAP = {"SUPPORT": "entailed", "NEI": "not_entailed", "CONTRADICT": "not_entailed"}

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

MEDFACT_ROWS_MAX = 20_000  # the pinned file has 14,274 rows
DUCKDB_MEMORY_LIMIT = "1GB"  # the parquet is 14 MB
DUCKDB_THREADS = 2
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
    if "qualification" in spec["judges"]:  # v3 has no MedFact exam, so no label map
        if spec["judges"]["qualification"]["label_map"] != LABEL_MAP:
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
# Outcomes in which the judge gave no answer at all; with http_<status>, the exam's "no reply".
NO_REPLY_OUTCOMES = ("transport_failed", "malformed_response")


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
    """v3 stores a provider refusal, then stops the run; v2 has no `refused` key and keeps going."""
    if "refused" in calls:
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


def panel_flags(labels: list[str]) -> bool:
    """No adjudicator: not entailed when any judge gives anything but entailed."""
    assert labels and all(label in SUPPORT_LABELS for label in labels), labels
    return any(label != "entailed" for label in labels)


def expert_not_entailed(label: str) -> bool:
    if label not in LABEL_MAP:
        _refuse("schema", f"MedFact label {label!r} is not in label_map")
    return LABEL_MAP[label] != "entailed"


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


# --- MedFact-Bench ---------------------------------------------------------------------------


def read_medfact(path: Path) -> list[dict]:
    con = duckdb.connect(config={"memory_limit": DUCKDB_MEMORY_LIMIT, "threads": DUCKDB_THREADS})
    try:
        rows = con.execute(
            "SELECT file_row_number, dataset, claim, source, label "
            "FROM read_parquet(?, file_row_number = true) ORDER BY file_row_number LIMIT ?",
            [str(path), MEDFACT_ROWS_MAX + 1],
        ).fetchall()
    finally:
        con.close()
    if len(rows) > MEDFACT_ROWS_MAX:
        _refuse("schema", f"{path} has over {MEDFACT_ROWS_MAX} rows")
    keys = ("index", "dataset", "claim", "source", "label")
    out = [dict(zip(keys, row, strict=True)) for row in rows]
    broken = [r["index"] for r in out if not all(isinstance(r[k], str) for k in keys[1:])]
    if broken:
        _refuse("schema", f"MedFact rows {broken[:10]} have a missing field")
    return out


def _distinct_pairs(rows: list[dict]) -> tuple[list[dict], int, int]:
    """One row per exact (claim, source), the lowest index; a pair labelled both ways is dropped.

    Returns (kept, rows labelled both ways, rows repeating a kept pair)."""
    groups: dict[tuple[str, str], list[dict]] = {}
    for row in rows:
        groups.setdefault((row["claim"], row["source"]), []).append(row)
    kept, both_ways, repeated = [], 0, 0
    for group in groups.values():
        readings = {expert_not_entailed(row["label"]) for row in group}
        if len(readings) > 1:
            both_ways += len(group)
        else:
            kept.append(min(group, key=lambda row: row["index"]))
            repeated += len(group) - 1
    return kept, both_ways, repeated


# A control sentence, as the spec's judges.qualification.controls.sentence words it (the spec
# states these in text, not as fields).
_SENTENCE_BREAK = re.compile(r"(?<=[.!?])\s+")
CONTROL_WORDS_MIN = 8
CONTROL_WORDS_MAX = 60
CONTROL_ENDS = (".", "!", "?")
# An abbreviation as the last word means the split cut a sentence short ("et al.", "Fig.").
CONTROL_LAST_WORD_NOT = ("al.", "e.g.", "i.e.", "vs.", "Fig.", "cf.", "approx.", "Dr.")
CONTROL_LABEL = "CONTROL"  # not a MedFact label: a control is entailed by construction


def _is_control(sentence: str, chars_max: int) -> bool:
    words = sentence.split()
    if len(words) < CONTROL_WORDS_MIN or len(words) > CONTROL_WORDS_MAX:
        return False
    first = sentence[0]
    if not ((first.isalpha() and first.isupper()) or first in "0123456789"):
        return False
    if not sentence.endswith(CONTROL_ENDS) or words[-1] in CONTROL_LAST_WORD_NOT:
        return False
    return utf16_units(sentence) <= chars_max


def control_sentence(source: str, *, key_prefix: str, spec: dict) -> tuple[int, str] | None:
    """(position, sentence): the candidate first in seeded order of "<key_prefix>:<position>"."""
    chars_max = spec["judges"]["inputs"]["claim_chars_max"]
    candidates = {
        f"{key_prefix}:{position}": (position, sentence)
        for position, sentence in enumerate(_SENTENCE_BREAK.split(source))
        if _is_control(sentence, chars_max)
    }
    if not candidates:
        return None
    return candidates[seeded_order(spec["seed"], list(candidates))[0]]


def _controls(ordered: list[dict], quota: int, spec: dict) -> tuple[list[dict], int]:
    """The first `quota` rows of `ordered` with a control sentence, and the rows skipped."""
    controls, skips = [], 0
    for row in ordered:
        if len(controls) == quota:
            break
        found = control_sentence(row["source"], key_prefix=str(row["index"]), spec=spec)
        if found is None:
            skips += 1
            continue
        controls.append(
            {
                "index": row["index"],
                "dataset": row["dataset"],
                "claim": found[1],  # verbatim from the source; the row's claim is never used
                "source": row["source"],
                "label": CONTROL_LABEL,
                "control": True,
                "sentence_position": found[0],
            }
        )
    if len(controls) < quota:
        _refuse("schema", f"only {len(controls)} of {quota} controls in {len(ordered)} rows")
    return controls, skips


def _eligible(mine: list[dict], inputs: dict) -> tuple[list[dict], dict]:
    within = [
        r
        for r in mine
        if utf16_units(r["claim"]) <= inputs["claim_chars_max"]
        and utf16_units(r["source"]) <= inputs["passage_chars_max"]
    ]
    kept, both_ways, repeated = _distinct_pairs(within)
    assert len(kept) + both_ways + repeated == len(within)
    dropped = {
        "over_cap": len(mine) - len(within),
        "labelled_both_ways": both_ways,
        "repeated_pair": repeated,
    }
    return kept, dropped


def draw_medfact(rows: list[dict], spec: dict) -> dict:
    """Per component, one seeded order of eligible rows: exam, spent pilot, pilot, then controls."""
    rules = spec["judges"]["qualification"]
    components = rules["components"]
    unknown = sorted({r["dataset"] for r in rows} - set(components))
    if unknown:
        _refuse("schema", f"MedFact datasets {unknown} are not qualification components")
    exam_n = rules["items_per_component"]
    spent_end = exam_n + rules["spent_pilot"]["items_per_component"]
    pilot_end = spent_end + rules["pilot_items_per_component"]
    parts = ("qualification", "spent_pilot", "pilot", "controls", "pilot_controls")
    draw = {part: [] for part in parts}
    draw["excluded"] = {"over_cap": {}, "labelled_both_ways": {}, "repeated_pair": {}}
    draw["control_skips"] = {"exam": {}, "pilot": {}}
    for component in components:
        kept, dropped = _eligible(
            [r for r in rows if r["dataset"] == component], spec["judges"]["inputs"]
        )
        for reason, count in dropped.items():
            draw["excluded"][reason][component] = count
        if len(kept) < pilot_end:
            _refuse("schema", f"{component} has {len(kept)} eligible rows, needs {pilot_end}")
        eligible = {str(r["index"]): {**r, "control": False} for r in kept}  # key: the row index
        ordered = [eligible[key] for key in seeded_order(spec["seed"], list(eligible))]
        draw["qualification"] += ordered[:exam_n]
        draw["spent_pilot"] += ordered[exam_n:spent_end]
        pilot = ordered[spent_end:pilot_end]
        draw["pilot"] += pilot
        piloted = {r["index"] for r in ordered[exam_n:pilot_end]}
        exam_pool = [r for r in ordered if r["index"] not in piloted]
        controls, skips = _controls(exam_pool, rules["controls"]["per_component"], spec)
        draw["controls"] += controls
        draw["control_skips"]["exam"][component] = skips
        controls, skips = _controls(pilot, rules["controls"]["pilot_per_component"], spec)
        draw["pilot_controls"] += controls
        draw["control_skips"]["pilot"][component] = skips
    return draw


# --- statistics ------------------------------------------------------------------------------


def wilson(k: int, n: int) -> tuple[float, float]:
    assert 0 <= k <= n, (k, n)
    if n == 0:
        return 0.0, 1.0
    z = NormalDist().inv_cdf(0.975)
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def _share(part: int, whole: int) -> float | None:
    """None, not 0, when nothing could be counted."""
    if whole == 0:
        return None
    return part / whole


def confusion(pairs: list[tuple[bool, bool]]) -> dict:
    """Over (expert_not_entailed, flagged)."""
    counts = Counter(pairs)
    caught, missed = counts[(True, True)], counts[(True, False)]
    false_alarms, correct_passes = counts[(False, True)], counts[(False, False)]
    return {
        "caught": caught,
        "missed": missed,
        "false_alarms": false_alarms,
        "correct_passes": correct_passes,
        "catch": _share(caught, caught + missed),
        "false_alarm": _share(false_alarms, false_alarms + correct_passes),
    }


def kappa(a: list[bool], b: list[bool]) -> float | None:
    """Cohen's kappa; None when both raters give one and the same answer throughout (0/0)."""
    assert a and len(a) == len(b), (len(a), len(b))
    n = len(a)
    observed = sum(x == y for x, y in zip(a, b, strict=True)) / n
    pa, pb = sum(a) / n, sum(b) / n
    expected = pa * pb + (1 - pa) * (1 - pb)
    if expected == 1:
        return None
    return (observed - expected) / (1 - expected)


def no_reply(call: dict) -> bool:
    """The judge gave no answer at all (as distinct from a refused or unparsable one)."""
    outcome = call["outcome"]
    return outcome in NO_REPLY_OUTCOMES or outcome.startswith("http_")


def _verdict(
    catch_counts: tuple[int, int],
    control_counts: tuple[int, int],
    no_reply_rows: dict[str, int],
    rules: dict,
) -> bool:
    """Catch's Wilson lower bound, the controls' flag-rate upper bound, and few no-replies.

    catch_counts = (caught, missed) on expert not-entailed exam rows; control_counts =
    (flagged, replied) on the controls; both are the panel's."""
    if any(rows > rules["no_reply_rows_max"] for rows in no_reply_rows.values()):
        return False
    caught, missed = catch_counts
    flagged, controls_n = control_counts
    catch_low = wilson(caught, caught + missed)[0]
    control_high = wilson(flagged, controls_n)[1]
    return (
        catch_low >= rules["catch_lower_min"]
        and control_high <= rules["controls"]["false_alarm_upper_max"]
    )


# --- qualification ---------------------------------------------------------------------------


def _token_totals(calls: list[dict]) -> dict:
    return {
        "calls": len(calls),
        "attempts": sum(c["attempts"] for c in calls),
        "input_tokens": sum(c["input_tokens"] or 0 for c in calls),
        "output_tokens": sum(c["output_tokens"] or 0 for c in calls),
        "output_cap": sum(c["outcome"] == "output_cap" for c in calls),
        "outcomes": dict(sorted(Counter(c["outcome"] for c in calls).items())),
    }


def _check_calls(models: dict, rows: list[dict], calls_by_role: dict) -> None:
    assert set(calls_by_role) == set(models), (sorted(calls_by_role), sorted(models))
    for role, calls in calls_by_role.items():
        assert len(calls) == len(rows), (role, len(calls), len(rows))
        model = models[role]
        for call in calls:
            assert (call["role"], call["api_id"], call["effort"]) == (
                role,
                model.api_id,
                model.effort,
            ), (role, call["api_id"])


def _flag_count(flags: list[bool]) -> dict:
    return {"flagged": sum(flags), "n": len(flags), "upper": wilson(sum(flags), len(flags))[1]}


def _scores(rows: list[dict], parsed: dict, replied: dict, roles: list[str]) -> dict:
    """Exam matrices (catch, SUPPORT flag rate) and control flags, per judge and for the panel.

    A row without a reply is out of that judge's numbers, and out of the panel's (which needs
    every judge's reply)."""
    exam = [i for i, row in enumerate(rows) if not row["control"]]
    controls = [i for i, row in enumerate(rows) if row["control"]]
    assert all(rows[i]["label"] == CONTROL_LABEL for i in controls)
    expert = {i: expert_not_entailed(rows[i]["label"]) for i in exam}
    flags = {role: [unsupported(label) for label, _ in parsed[role]] for role in roles}
    both = [i for i in range(len(rows)) if all(replied[role][i] for role in roles)]
    panel = {i: panel_flags([parsed[role][i][0] for role in roles]) for i in both}
    matrices = {"panel": confusion([(expert[i], panel[i]) for i in exam if i in panel])}
    control_flags = {"panel": _flag_count([panel[i] for i in controls if i in panel])}
    for role in roles:
        mine = [(expert[i], flags[role][i]) for i in exam if replied[role][i]]
        matrices[role] = confusion(mine)
        control_flags[role] = _flag_count([flags[role][i] for i in controls if replied[role][i]])
    agreement, kappas = {}, {}
    for a, b in [(a, b) for n, a in enumerate(roles) for b in roles[n + 1 :]]:
        fa, fb = [flags[a][i] for i in both], [flags[b][i] for i in both]
        agreement[f"{a}|{b}"] = _share(sum(x == y for x, y in zip(fa, fb, strict=True)), len(both))
        kappas[f"{a}|{b}"] = kappa(fa, fb) if both else None
    return {
        "matrices": matrices,
        "control_flags": control_flags,
        "agreement": agreement,
        "kappa": kappas,
    }


def qualification_record(
    spec: dict,
    models: dict[str, ModelConfig],
    items: dict,
    calls_by_role: dict[str, list[dict]],
    *,
    prompt_hashes: dict[str, str],
    started_at: str,
    finished_at: str,
) -> dict:
    """`items` holds "qualification" (exam rows), "controls", "excluded" and "control_skips";
    calls_by_role[role][i] is the call for item i of qualification + controls, in that order."""
    rules = spec["judges"]["qualification"]
    rows = items["qualification"] + items["controls"]
    _check_calls(models, rows, calls_by_role)
    roles = sorted(models)
    parsed = {role: [parse_support(call) for call in calls_by_role[role]] for role in roles}
    replied = {role: [not no_reply(call) for call in calls_by_role[role]] for role in roles}
    scores = _scores(rows, parsed, replied, roles)
    matrices, control_flags = scores["matrices"], scores["control_flags"]
    missing = {
        role: dict(
            sorted(Counter(c["outcome"] for c in calls_by_role[role] if no_reply(c)).items())
        )
        for role in roles
    }
    panel = matrices["panel"]
    qualified = _verdict(
        (panel["caught"], panel["missed"]),
        (control_flags["panel"]["flagged"], control_flags["panel"]["n"]),
        {role: sum(got.values()) for role, got in missing.items()},
        rules,
    )
    item_keys = ("index", "dataset", "label", "control")
    return {
        "protocol_id": spec["protocol_id"],
        "protocol_version": spec["protocol_version"],
        "dataset": next(i for i in spec["inputs"] if i["name"] == rules["dataset"]),
        "started_at": started_at,
        "finished_at": finished_at,
        "models": {role: asdict(models[role]) for role in roles},
        "prompt_hashes": dict(prompt_hashes),
        "items": [
            {**{k: row[k] for k in item_keys}, "sentence_position": row.get("sentence_position")}
            for row in rows
        ],
        "excluded": copy.deepcopy(items["excluded"]),
        "control_skips": copy.deepcopy(items["control_skips"]),
        "calls": {role: calls_by_role[role] for role in roles},
        "labels": {role: [list(p) for p in parsed[role]] for role in roles},
        "per_judge": {role: matrices[role] for role in roles},
        "panel": panel,
        "catch_interval": {
            name: list(wilson(m["caught"], m["caught"] + m["missed"]))
            for name, m in matrices.items()
        },
        "support_flag_rate": {name: m["false_alarm"] for name, m in matrices.items()},
        "control_flags": control_flags,
        "no_reply": missing,
        "agreement": scores["agreement"],
        "kappa": scores["kappa"],
        "qualified": qualified,
        "refused_items": [
            {
                "index": rows[i]["index"],
                "dataset": rows[i]["dataset"],
                "control": rows[i]["control"],
                "role": role,
                "reason": why,
            }
            for role in roles
            for i, (_, why) in enumerate(parsed[role])
            if why != "ok"
        ],
        "token_totals": {role: _token_totals(calls_by_role[role]) for role in roles},
    }


def write_record(record: dict, path: Path) -> str:
    data = (json.dumps(record, indent=2, sort_keys=True) + "\n").encode()
    try:
        with open(path, "xb") as handle:  # once: an existing record is never replaced
            handle.write(data)
    except FileExistsError as error:
        raise ProtocolError([f"already_frozen: {path} exists"]) from error
    return _sha256(data)


def _when(stamp) -> datetime:
    """An ISO 8601 time with its UTC offset; a naive time cannot be ordered against another."""
    try:
        when = datetime.fromisoformat(stamp)
    except (TypeError, ValueError):
        when = None
    if when is None or when.utcoffset() is None:
        _refuse("schema", f"{stamp!r} is not an ISO 8601 time with a UTC offset")
    return when


def _judge_roles(spec: dict) -> list[str]:
    users = next(f for f in spec["judges"]["prompts"]["files"] if f["role"] == "claim_support")
    return list(users["used_by"])


def _is_count(value) -> bool:
    return type(value) is int and value >= 0


def _stored_counts(record: dict) -> tuple[tuple[int, int], tuple[int, int]] | None:
    """(caught, missed) and the panel's (flagged, n) on controls; None when not our shape."""
    panel, controls = record.get("panel"), record.get("control_flags")
    if not (isinstance(panel, dict) and isinstance(controls, dict)):
        return None
    control = controls.get("panel")
    if not isinstance(control, dict):
        return None
    counts = (panel.get("caught"), panel.get("missed"), control.get("flagged"), control.get("n"))
    if not all(_is_count(n) for n in counts) or counts[2] > counts[3]:
        return None
    return (counts[0], counts[1]), (counts[2], counts[3])


def _no_reply_rows(stored, roles) -> dict[str, int] | None:
    """Per judge, rows without a reply, from a stored record; None when the shape is not ours."""
    if not (isinstance(stored, dict) and set(stored) == set(roles)):
        return None
    out = {}
    for role, counts in stored.items():
        if not isinstance(counts, dict):
            return None
        if not all(_is_count(n) for n in counts.values()):
            return None
        out[role] = sum(counts.values())
    return out


def _passing(record: dict, wanted: dict, spec: dict) -> bool:
    """A full, non-pilot exam of exactly this panel whose stored verdict recomputes to qualified."""
    rules = spec["judges"]["qualification"]
    per_component = rules["items_per_component"] + rules["controls"]["per_component"]
    size = per_component * len(rules["components"])
    named = {role: (m["api_id"], m["effort"]) for role, m in record["models"].items()}
    if named != wanted or record.get("pilot") is True or len(record["items"]) != size:
        return False
    counts = _stored_counts(record)
    missing = _no_reply_rows(record.get("no_reply"), wanted)
    if record["qualified"] is not True or counts is None or missing is None:
        return False
    return _verdict(counts[0], counts[1], missing, rules)


def _require_waived(models: dict[str, ModelConfig], prompt_hashes: dict[str, str], spec: dict):
    judges = spec["judges"]
    waived = {
        (m["role"], m["api_id"], m["effort"]) for m in judges["qualification_waiver"]["models"]
    }
    for role in (r["role"] for r in spec["annotators"]["roles"] if r["state"] == "model"):
        assert role in models, sorted(models)
        asked = (role, models[role].api_id, models[role].effort)
        if asked not in waived:
            _refuse("not_waived", f"{asked} is not in the qualification waiver {sorted(waived)}")
    pinned = {f["role"]: f["sha256"] for f in judges["prompts"]["files"]}
    if prompt_hashes != pinned:
        _refuse("prompt_hash", f"the prompts {prompt_hashes} are not the pinned {pinned}")


def require_qualified(
    models: dict[str, ModelConfig],
    records: list[dict],
    *,
    prompt_hashes: dict[str, str],
    spec: dict,
    first_held_out_judged_at: str | None,
) -> None:
    """v2: the run's judges (not the d2_reviewer) need one passing record, current and on time.

    v3: they need a waiver entry for their model and effort, and the pinned prompts."""
    assert set(prompt_hashes) == set(prompt_paths(spec)), sorted(prompt_hashes)
    if "qualification_waiver" in spec["judges"]:
        _require_waived(models, prompt_hashes, spec)
        return
    roles = _judge_roles(spec)
    assert all(role in models for role in roles), sorted(models)
    wanted = {role: (models[role].api_id, models[role].effort) for role in roles}
    first = None
    if first_held_out_judged_at is not None:
        first = _when(first_held_out_judged_at)
    passing = [r for r in records if _passing(r, wanted, spec)]
    if not passing:
        _refuse("unqualified", f"no passing qualification record for the panel {wanted}")
    current = [r for r in passing if r["prompt_hashes"] == prompt_hashes]
    if not current:
        _refuse("prompt_hash", f"no passing record for the panel {wanted} with these prompts")
    finished = [_when(r["finished_at"]) for r in current]
    if first is not None and all(when > first for when in finished):
        _refuse("qualification_late", f"the panel {wanted} qualified after {first.isoformat()}")


# --- judged error gates and outcome ----------------------------------------------------------


def _strict_rate(cases: list[list[bool]]) -> float:
    items = sum(len(case) for case in cases)
    if items == 0:
        _refuse("no_items", "no judged item in the cases")
    return sum(sum(case) for case in cases) / items


def strict_interval(cases: list[list[bool]], *, spec: dict) -> tuple[float, float, float]:
    """(point, 2.5th, 97.5th) of the panel's strict rate; one seeded bootstrap over whole cases.

    Each case is its items' panel flags (True = unsupported); no correction is applied."""
    rules = spec["thresholds"]["judged_error_gates"]
    if not cases:
        _refuse("no_items", "no case")
    point = _strict_rate(cases)
    assert rules["resamples"] >= 2, rules["resamples"]
    rng = random.Random(rules["seed"])
    values = [_strict_rate(rng.choices(cases, k=len(cases))) for _ in range(rules["resamples"])]
    cuts = statistics.quantiles(values, n=40, method="inclusive")  # 2.5% steps
    return point, cuts[0], cuts[-1]


def gate_outcome(
    *,
    low: float,
    high: float,
    audited: int,
    minimum: int,
    limit: float,
    panel_qualified: bool | None,
) -> str:
    """The spec's outcome_order; panel_qualified is None for a gate the panel does not judge."""
    assert 0 <= low <= high <= 1, (low, high)
    if low > limit:
        return "reject"
    if audited < minimum or panel_qualified is False:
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


# --- the command -----------------------------------------------------------------------------


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _require_pinned(path: Path, spec: dict) -> None:
    pin = next(i for i in spec["inputs"] if i["name"] == spec["judges"]["qualification"]["dataset"])
    with open(path, "rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    if digest != pin["pin"]["value"]:
        _refuse("input_pin", f"{path} sha256 {digest} is not the pinned {pin['pin']['value']}")


def _budget_manifest(spec: dict) -> dict:
    manifest_path = paths(2)[0]
    if manifest_path.exists():
        return load_version(2).manifest
    # Before the v2 freeze only the MedFact lines can be planned; they count no manifest case.
    return {"rules": spec, "cases": [], "transfer_audit_case_ids": []}


def _judges(spec: dict, env: Mapping[str, str]) -> dict[str, ModelConfig]:
    roles = [r for r in spec["annotators"]["roles"] if r["role"] in _judge_roles(spec)]
    return models_from_env({**spec, "annotators": {**spec["annotators"], "roles": roles}}, env)


def calls_log(out: Path) -> Path:
    return Path(f"{out}.calls.jsonl")


def _open_log(path: Path):
    try:
        return open(path, "x", encoding="utf-8")
    except FileExistsError as error:
        raise ProtocolError([f"already_frozen: {path} exists"]) from error
    except OSError as error:
        raise ProtocolError([f"schema: cannot create {path}: {error}"]) from error


def _item_key(item: dict) -> str:
    """An exam row and the control drawn from the same row share an index, never a key."""
    if item["control"]:
        return f"control:{item['index']}"
    return str(item["index"])


def _append(log, item: dict, call: dict) -> None:
    """One paid reply, on disk before the next call starts."""
    entry = {
        "index": item["index"],
        "dataset": item["dataset"],
        "control": item["control"],
        "call": call,
    }
    log.write(json.dumps(entry, sort_keys=True) + "\n")
    log.flush()
    os.fsync(log.fileno())


def _run_calls(spec, models, items, prompts, *, transport, env, sleep, log) -> None:
    """Sequential, in one seeded order over the items, each item to every judge.

    A model whose calls end transport_failed so many times in a row is down: the run stops."""
    position = {_item_key(item): i for i, item in enumerate(items)}
    assert len(position) == len(items) == len(prompts)
    down_after = spec["judges"]["calls"]["consecutive_transport_failures_max"]
    failures = dict.fromkeys(models, 0)
    for key in seeded_order(spec["seed"], list(position)):
        i = position[key]
        for role, model in sorted(models.items()):
            try:
                call = call_model(
                    model, prompts[i], spec=spec, transport=transport, env=env, sleep=sleep
                )
            except StoppedCall as error:
                _append(log, items[i], error.call)
                raise
            _append(log, items[i], call)
            if call["outcome"] == "transport_failed":
                failures[role] += 1
            else:
                failures[role] = 0
            if failures[role] >= down_after:
                _refuse(
                    "provider_down", f"{role} {model.api_id}: {down_after} calls in a row failed"
                )


def _read_log(path: Path, models: dict, items: list[dict]) -> dict[str, list[dict]]:
    """The record is built from the stored replies, so it holds exactly what is on disk."""
    position = {(item["index"], item["control"]): i for i, item in enumerate(items)}
    calls: dict[str, list] = {role: [None] * len(items) for role in models}
    with open(path, encoding="utf-8") as handle:
        for line in handle:  # one line per logical call, bounded by plan_calls
            entry = json.loads(line)
            role, i = entry["call"]["role"], position[(entry["index"], entry["control"])]
            assert calls[role][i] is None, (role, entry["index"], entry["control"])
            calls[role][i] = entry["call"]
    assert all(call is not None for got in calls.values() for call in got), path
    return calls


def _print_judge(role: str, calls: list[dict]) -> None:
    totals = _token_totals(calls)
    n = max(totals["calls"], 1)
    print(
        f"{role}: {totals['calls']} calls, {totals['attempts']} attempts, outcomes {totals['outcomes']}; "
        f"input tokens {totals['input_tokens']} ({totals['input_tokens'] / n:.0f}/call), "
        f"output tokens {totals['output_tokens']} ({totals['output_tokens'] / n:.0f}/call); "
        f"output cap hit {totals['output_cap']} ({totals['output_cap'] / n:.1%})"
    )


def _print_record(record: dict, roles: list[str]) -> None:
    for name in (*roles, "panel"):
        matrix = record["panel"] if name == "panel" else record["per_judge"][name]
        print(
            f"{name}: exam {matrix}; catch Wilson {record['catch_interval'][name]}; "
            f"SUPPORT flag rate {record['support_flag_rate'][name]} (reported only); "
            f"controls {record['control_flags'][name]}"
        )
    print(
        f"no reply {record['no_reply']}; kappa {record['kappa']}; agreement {record['agreement']}"
    )


# command -> (draw part, its controls, judge_budget line)
RUNS = {
    "qualify": ("qualification", "controls", "qualification"),
    "pilot": ("pilot", "pilot_controls", "prompt_pilot_medfact"),
}


def _prepare(command: str, medfact: Path, out: Path, env: Mapping[str, str]):
    """Every check a run needs, before any call: nothing here is paid."""
    if command not in RUNS:
        _refuse("schema", f"unknown command {command!r}")
    spec = read_json(paths(2)[2])
    check_rubric(spec)
    for path in (out, calls_log(out)):
        if path.exists():
            _refuse("already_frozen", f"{path} exists")
    _require_pinned(medfact, spec)
    models = _judges(spec, env)
    for model in models.values():
        _api_key(model.provider, env)
    template = read_prompt(prompt_paths(spec)["claim_support"]).decode()
    draw = draw_medfact(read_medfact(medfact), spec)
    part, controls, line = RUNS[command]
    items = {
        "qualification": draw[part],
        "controls": draw[controls],
        "excluded": draw["excluded"],
        "control_skips": draw["control_skips"],
    }
    rows = items["qualification"] + items["controls"]
    plan_calls(_budget_manifest(spec), line, len(rows) * len(models))
    prompts = [
        render_claim_support(
            template, {"claim": row["claim"], "passages": [row["source"]]}, spec=spec, forbidden=[]
        )
        for row in rows
    ]
    return spec, models, items, rows, prompts


def _run(
    command: str,
    medfact: Path,
    out: Path,
    *,
    transport: Transport,
    env: Mapping[str, str],
    sleep: Callable[[float], None],
) -> int:
    spec, models, items, rows, prompts = _prepare(command, medfact, out, env)
    hashes = prompt_hashes(spec)
    for reason, counts in items["excluded"].items():
        print(f"excluded, {reason}: {counts} (total {sum(counts.values())})")
    print(f"control skips: {items['control_skips']}")
    started_at = _now()
    log_path = calls_log(out)
    with _open_log(log_path) as log:
        _run_calls(spec, models, rows, prompts, transport=transport, env=env, sleep=sleep, log=log)
    calls = _read_log(log_path, models, rows)
    record = qualification_record(
        spec,
        models,
        items,
        calls,
        prompt_hashes=hashes,
        started_at=started_at,
        finished_at=_now(),
    )
    if command == "pilot":  # the pilot's numbers only guide the prompt; they qualify nothing
        record.update(qualified=False, pilot=True)
    for role in sorted(models):
        _print_judge(role, calls[role])
    _print_record(record, sorted(models))
    print(f"qualified: {record['qualified']}; record sha256 {write_record(record, out)}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Gate B model review panel (013q).")
    sub = parser.add_subparsers(dest="command", required=True)
    for name, help_text in (
        ("pilot", "the 100-row MedFact prompt pilot (200 paid calls)"),
        ("qualify", "the 1,000-row MedFact qualification (2,000 paid calls)"),
    ):
        command = sub.add_parser(name, help=help_text)
        command.add_argument("--medfact", required=True, type=Path, help="the pinned parquet")
        command.add_argument("--out", required=True, type=Path, help="the record to write, once")
    args = parser.parse_args(argv)
    try:
        return _run(
            args.command,
            args.medfact,
            args.out,
            transport=http_transport,
            env=os.environ,
            sleep=time.sleep,
        )
    except ProtocolError as error:
        for line in error.violations:
            print(f"VIOLATION {line}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
