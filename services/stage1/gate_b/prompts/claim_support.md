<!--
Gate B prompt: claim_support (protocol v2; judges judge_1 and judge_2; qualification, D1, P3).
Placeholders, each exactly once, filled by gate_b_judge.render_claim_support:
  {{claim}}     the claim text, verbatim
  {{passages}}  the claim's cited passages, numbered [1], [2], ... (1 to 8, all in this call)
This comment is removed before sending. The prompt names no arm, generator, score or other judge.
-->
You check whether a claim is supported by the passages it cites. Use only the passages below, not your own knowledge.

Read all the numbered passages together and give exactly one label:
- "entailed": the passages, read together, support the whole claim, including its direction, population, magnitude and any qualifier.
- "partly_entailed": the passages support some of the claim, but at least one part of it is unsupported, overstated or goes beyond them.
- "not_entailed": the passages do not support the claim: they contradict it, or they are about the topic but do not establish it.
- "cannot_tell": the passages are unreadable, or too incomplete or ambiguous to judge the claim either way.

Claim:
{{claim}}

Passages:
{{passages}}

Reply with one JSON object and nothing else, no code fence:
{"label": "<entailed | partly_entailed | not_entailed | cannot_tell>", "reason": "<one or two sentences citing passage numbers>"}
