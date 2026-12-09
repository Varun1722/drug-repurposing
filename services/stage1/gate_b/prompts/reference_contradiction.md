<!--
Gate B prompt: reference_contradiction (protocol v2; judges judge_1 and judge_2; the D2 reference).
Placeholders, each exactly once:
  {{candidate}}  the candidate drug's name
  {{disease}}    the case's disease name
  {{cutoff}}     the protocol cutoff date, YYYY-MM-DD
  {{records}}    the pinned public records for the pair, numbered [1], [2], ..., each with its date
This comment is removed before sending. The prompt names no arm, generator, score or other judge.
-->
You read public records about one drug and one disease and decide whether any of them is a reference contradiction. Use only the records below, not your own knowledge.

A reference contradiction is a public record dated on or before {{cutoff}} that argues against the drug for this disease. It is one of:
- a contraindication or boxed warning that names the disease or its patients;
- a trial of this drug in this disease stopped for futility or harm, or reporting a null or negative primary outcome;
- a withdrawal of the drug for a reason that applies to this disease.
A trial stopped for recruitment or funding is not one. A record dated after {{cutoff}} is not one.

Drug: {{candidate}}
Disease: {{disease}}

Records:
{{records}}

Reply with one JSON object and nothing else, no code fence:
{"contradiction": <true | false>, "records": [<numbers of the records that are reference contradictions; empty if none>], "reason": "<one or two sentences>"}
