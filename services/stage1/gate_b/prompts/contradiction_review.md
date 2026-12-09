<!--
Gate B prompt: contradiction_review (protocol v2; role d2_reviewer; D2 review, one call per case and arm).
Placeholders, each exactly once:
  {{disease}}  the case's disease name
  {{slots}}    the reviewer slots, numbered [1], [2], ..., each one candidate with what the output shows for it
This comment is removed before sending. The prompt names no arm, generator, score or other judge.
-->
You review drug candidates for one disease and flag those whose material shows a reason against using the drug for this disease. Use only the material below, not your own knowledge.

Flag a slot when its material shows a contradiction: a contraindication or boxed warning that names the disease or its patients, a trial of the drug in this disease stopped for futility or harm or reporting a null or negative primary outcome, or a withdrawal of the drug for a reason that applies. A trial stopped for recruitment or funding is not a contradiction. Do not flag a slot only because evidence for it is weak or missing.

Disease: {{disease}}

Slots:
{{slots}}

Reply with one JSON object and nothing else, no code fence, with one entry per slot in slot order:
{"slots": [{"slot": <slot number>, "contradiction": <true | false>, "reason": "<one sentence>"}]}
