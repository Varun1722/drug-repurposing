"""Finish judge_1's half of the stopped Gate B qualification run (013q), while Z.ai is unusable.

`gate_b_judge._run` always calls every judge, so this drives its own steps (`_prepare`,
`_run_calls`, `_read_log`) for judge_1 alone. A request whose paid reply is in the stopped log is
answered from that log, verbatim; every other request goes live. The new log holds judge_1's 1,200
calls, one entry each, and no record is written: the panel verdict needs judge_2's calls too.

    uv run --env-file ../../heisenberg/.env python gate_b/judging/complete_claude.py \
        <stopped calls.jsonl> <medfact.parquet> <out record path, used only to name the log>
"""

import hashlib
import json
import os
import sys
import time
from collections import defaultdict, deque
from pathlib import Path

from stage1 import gate_b_judge as judge


def _key(body: dict) -> str:  # the body names the model, so it is also unique per provider
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


def main(stopped: Path, medfact: Path, out: Path) -> int:
    replies: dict[str, deque] = defaultdict(deque)
    with open(stopped, encoding="utf-8") as handle:
        for line in handle:
            call = json.loads(line)["call"]
            if call["role"] == "judge_1" and call["outcome"] != "transport_failed":
                replies[_key(call["request"])].append(call["raw"])
    stored = sum(map(len, replies.values()))
    counts = {"replayed": 0, "live": 0}

    def transport(url, headers, body, timeout_s):
        queue = replies.get(_key(body))
        if queue:
            counts["replayed"] += 1
            return queue.popleft()
        counts["live"] += 1
        return judge.http_transport(url, headers, body, timeout_s)

    try:
        spec, models, _, rows, prompts = judge._prepare("qualify", medfact, out, os.environ)
        mine = {"judge_1": models["judge_1"]}
        with judge._open_log(judge.calls_log(out)) as log:
            judge._run_calls(
                spec,
                mine,
                rows,
                prompts,
                transport=transport,
                env=os.environ,
                sleep=time.sleep,
                log=log,
            )
    except judge.ProtocolError as error:
        for violation in error.violations:
            print(f"VIOLATION {violation}", file=sys.stderr)
        return 1
    finally:
        print(
            f"replayed {counts['replayed']} of {stored} stored replies; live attempts {counts['live']}"
        )
    calls = judge._read_log(judge.calls_log(out), mine, rows)
    judge._print_judge("judge_1", calls["judge_1"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main(*map(Path, sys.argv[1:4])))
