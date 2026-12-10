---
slice: 013-whole-workflow-evaluation
status: pending
created: 2026-12-01
updated: 2026-12-08
---

# 013. Evaluate the full disease-first workflow and decide whether v1 earns promotion

## Purpose

Answer the second v1 test: can a researcher inspect the shortlist, trace its evidence and see its limits, and does the full path beat the candidate table alone?

## Planned pull requests

Pending outlines, not approved contracts. Use the [delivery table](../project.md#delivery-order) for cross-file order.

### 013p

**Freeze the independent Gate B protocol.** Requires 007b.

**Contract (approved 2026-12-09).** Before anyone tunes the profile matcher (007c) or the dossier (010–012), write Gate B down as a versioned, hashed manifest: which public cases are development, calibration and held-out; what is masked; the first-availability cutoff; the arms, their budgets and reviewer slots; the metrics, the acceptable error and the promotion rule; who annotates and how disagreements are settled; and what the review will cost in reviewer time. Python checks the manifest when it is frozen and again every time it is loaded. Nothing here runs a matcher, a dossier or a review, and no result is read. The signed freeze permits tuning on the development partition only.

**Two tracks, each with its own cases** (v3 §8 asks two questions):
- **Profile track** (007c, 013a): can a masked public profile be recognised, or declined when its family is withheld? Cases: [Phenopacket Store](https://github.com/monarch-initiative/phenopacket-store) 0.1.27 (published 2026-06-09, BSD-3-Clause, `all_phenopackets.zip` sha256 `d0c70005…`): 10,377 phenopackets, 780 OMIM diseases, 700 gene cohorts, 1,733 PMIDs, one diagnosis each. Arms: `profile_matcher` (method) and `phenotype_semantic_similarity` (baseline).
- **Dossier track** (010–012, 013a): does the full dossier beat the candidate table alone for a reviewer? Cases: diseases on the pinned Every Cure disease list. Arms: `full_dossier` (method) and `candidate_table_alone` (baseline).

**Decisions (user, 2026-12-09).**
1. Profile cases: Phenopacket Store 0.1.27. Study = PMID. Family = connected component over gene cohort ∪ OMIM disease id ∪ PMID, so neither a disease, a gene nor a paper crosses partitions (699 components before the PMID links, 681 after; 18 PMIDs span more than one cohort: 16 span two, one three, one four).
2. Dossier cases: development = the 20 Gate A development diseases (`config/test_diseases.csv`), rheumatoid arthritis marked demonstration (it is the 007a/007b fixture). Calibration (5) and held-out (30) = a seeded draw from the list's MATRIX-scored, clinically recognised, official-filter diseases (5,903) **that have at least one known drug** in the pinned MATRIX snapshot (Gate A's knowledge, `baselines.load_knowledge`: a training positive or a known flag on a live Every Cure drug, by PrimeKG group, so the flag can sit on a disease merged with the case; no score is read). A disease with no known drug gives few claims and often no reference contradiction, so D2 could not count it. The Gate B dossier claim is therefore scoped to diseases whose PrimeKG group has a MATRIX known-drug flag (a flag is not a statement that the drug treats the disease), and the manifest says so.
3. Gate A evaluation diseases are in no Gate B partition: 120 diseases in 118 groups, every disease in the four `evaluation_pairs.*.csv` files (excluded rows included) that is not itself a Gate A development disease. Seven development diseases, rheumatoid arthritis among them, appear in those files only as rows Gate A excluded as `development_group`; they were never evaluated, so they stay development material. A disease merged with a development disease stays in the evaluation set.
4. Cutoff: 2026-12-09. Every source, annotation and case an arm reads must be first available on or before it.
5. Custody: held-out answers stay in the repo, in a separate answer-key file hashed into the manifest; the loader hands them out only for the stated purpose `locked_evaluation`. The cases are public, so this keeps answers out of matcher input, prompts and development code; it is not secrecy.
6. Annotators: **not secured.** Every role is recorded `not_secured` with that reason, so protocol v1 can never return `promote` (project.md: no independent reviewer, no independent validation claim). Naming them is protocol v2.
7. Sizes: 30 held-out dossier cases, one review per case and arm (two reviewers alternate arms; no reviewer sees a case in both), 30 minutes per review. The profile transfer audit has 50 cases at 15 minutes per case and arm.
8. Metrics. Dossier: **D1** unsupported-claim rate (claims shown with evidence that adjudication finds not entailed by the cited passage ÷ claims audited; error gate); **D2** contradiction recall, dossier minus candidate table alone, paired by case, against the reference annotation made blind to the arms (promotion). Profile: **P1** tie-aware Recall@10 of the masked diagnosis, matcher minus baseline, averaged within a family first (promotion); **P2** confident-substitution rate when the true family is withheld from the annotation universe (error gate); **P3** unsupported-transfer rate among borrowed drugs (error gate).
9. Acceptable error (D1, P2, P3): the upper end of the Wilson 95% interval ≤ 0.10, with at least 200 audited claims (D1, P3) or 35 families (P2). Under the minimum the outcome is `insufficient_evidence`, never a pass. (35, not 30: at 30 to 34 families a gate with zero errors still fails, 0/30 → 0.113.)
10. Promotion (D2, P1): Gate A's rule. The lower end of the paired 95% bootstrap interval (families resampled, 10,000 draws, seed 20261209) above zero, with at least 30 held-out families; otherwise `insufficient_evidence` and the simpler arm is retained. A failed error gate is `reject` whatever the comparison says.
11. Profile baseline: Resnik best-match average (Phenomizer's symmetric score) over observed HPO terms, information content from the pinned HPO disease annotations (HPO v2026-09-01, published 2026-09-03: `hp.json` sha256 `a7b3a012…`, `phenotype.hpoa` sha256 `e89aa39c…`); excluded findings ignored; ties share a rank span.

**Selection rules (seeded, never hand-picked; seed 20261209; order = ascending `sha256("<seed>:<key>")`).**
- Profile: order the families (key = family id). The first ⌊0.4 F⌋ are held-out, the next ⌊0.2 F⌋ calibration, the rest development. Within a family keep at most 5 cases in seeded order (key = case id). A case leaves, with a reason and a count, when it has no observed finding (`no_observed_feature`), its diagnosis has no phenotype annotation in the pinned `phenotype.hpoa` (`diagnosis_not_in_annotations`: it can be neither recovered nor withheld) or it is over the family cap (`over_family_cap`). Family id = `pps:` + the first 16 hex characters of the sha256 of the component's sorted members, so the manifest names no gene. The transfer audit (P3) takes the first case of the first 50 held-out families: 50 × 5 borrowed-drug slots = 250, above P3's 200-transfer minimum (30 cases would give 150, so P3 could never be reached).
- Dossier: a disease's family ids are its PrimeKG node and every node one `disease_disease` step away (`primekg:<node_id>`), so two diseases that share a parent count as related. Walk the universe (every in-universe disease that is not a development disease) in seeded order (key = MONDO id) and name the first reason that applies: `no_primekg_node` (cannot tell counts against), `gate_a_evaluation_disease`, `related_to_gate_a_evaluation`, `related_to_development`, `family_too_broad` (over 200 family ids), `no_known_drug`, `related_to_selected` (shares a family id with an accepted disease, drawn or not, so the accepted diseases are pairwise unrelated and every drawn case is its own family), else accept: the first 30 accepted are held-out, the next 5 calibration, the rest `not_drawn`. Measured before the freeze, of 5,903: 11 development, 479 without a node, 42 Gate A, 2,478 with no known drug, 275 acceptable before `related_to_selected`; the two related counts are in the manifest's `dropped`. A development disease with no PrimeKG node keeps `mondo:<id>` as its family. The kept cases and the dropped counts sum to the universe (dossier) and to the packets (profile).

**Files (all new; `gate_b/` is not `config/`, which is Gate A's).**
- `services/stage1/gate_b/protocol_spec.v1.json`: the rules above, written by hand and committed before the code and the manifest.
- `services/stage1/gate_b/protocol_manifest.v1.json` and `answer_key.v1.json`: written once by the freeze.
- `services/stage1/gate_b/raw/` (git-ignored): the three downloads. Nothing is written under `services/stage1/data`.
- `services/stage1/src/stage1/gate_b_protocol.py`: checks, loader, guards, mask. No network, no DuckDB.
- `services/stage1/src/stage1/gate_b_freeze.py`: fetch, build, `freeze` and `verify`.
- `services/stage1/tests/test_gate_b_protocol.py`, `test_gate_b_freeze.py`, `test_gate_b_frozen.py`: the independent author's.

**Spec JSON, version 1** (`rules` in the manifest is this file, verbatim):
```
{ protocol_id: "gate-b-protocol", protocol_version: 1, status: <text>,
  cutoff: "2026-12-09", seed: 20261209,
  tracks: {
    profile: { question, arms: [{ name, role: "method" | "baseline", definition }], budget: {…}, metrics: [{ id, kind: "error_gate" | "promotion", definition }],
               selection: { shares: { held_out: 0.4, calibration: 0.2 }, cases_per_family_max: 5, transfer_audit_cases: 50 } },
    dossier: { question, arms, budget, metrics, selection: { held_out_cases: 30, calibration_cases: 5, family_ids_max: 200, known_drug_required: true }, scope: <text> } },
  demonstration_cases: [{ track: "dossier", case_id: "MONDO:0008383", why }],
  masking: { kept: [<phenopacket paths>], withheld: [{ category, reason }] },
  thresholds: { acceptable_error_upper: 0.10, interval: "wilson_95", claims_min: 200, error_gate_families_min: 35,
                promotion: { rule: "paired_lower_bound_above_zero", families_min: 30, resamples: 10000, seed: 20261209 },
                outcomes: { promote, retain, reject, insufficient_evidence: <text each> } },
  annotators: { roles: [{ role, state: "secured" | "not_secured", name | reason }], independence: [<text>], rubric: {…} },
  reviewer_time: { lines: [{ name, cases_from: "dossier.held_out" | "dossier.calibration" | "profile.transfer_audit", arms, reviewers, minutes_per_review }],
                   adjudication: { share: 0.2, of: [<line names>] } },
  inputs: [{ name, version, location (a URL, or a path under services/stage1), pin: { kind: "sha256" | "revision", value }, licence, first_available, first_available_basis }] }
```
A track's `budget` is one object for all its arms, and an arm has only `name`, `role` and `definition`, so unequal budgets or reviewer slots cannot be written down. Dossier budget: 100 candidates and at most 10 dossiers per case, 10 reviewer slots (the top 10 candidates) and 30 review minutes per case and arm, 60 minutes of wall clock and 1,000,000 tokens per run (`MAX_TOKENS_PER_RUN`), paid spend ceiling `not_reported` (008 decides it; 013a records actual spend per arm). Profile budget: the top 10 diseases per case, the one pinned annotation universe, no live lookup and no LLM call in the ranking, 5 borrowed-drug slots and 15 review minutes per case and arm.

**Manifest JSON, version 1:**
```
{ protocol_id, protocol_version, frozen_on, spec_hash, rules: <the spec>,
  inputs: [<the spec's inputs, each with bytes and the sha256 or revision actually read>],
  gate_a: { evaluation_mondo_ids: [...], evaluation_family_ids: [...], development_mondo_ids: [...], files: [{ name, sha256 }] },
  cases: [{ case_id, track: "profile" | "dossier", partition: "development" | "calibration" | "held_out",
            family_ids: [str, …] (sorted, at least one), study_ids: [str, …] (sorted; PMIDs, [] for a disease case),
            demonstration: bool, first_available: "YYYY-MM-DD" }],        // sorted by track, then case_id; no other key
  transfer_audit_case_ids: [...],
  dropped: [{ track, reason, count }],
  counts: { <track>: { <partition>: { cases, families, studies } } },
  contamination: [{ what, count | null, note }],
  reviewer_time: { lines: [{ name, cases, arms, reviewers, minutes_per_review, minutes }], adjudication_minutes, total_minutes },
  promote_permitted: bool,                                               // true only when every annotator role is secured
  answer_key_sha256, manifest_hash }
```
- Hashes follow Gate A, imported from the frozen `benchmark_lock` (not copied, not edited): `spec_hash` = sha256 of `json.dumps(spec, sort_keys=True)`; `manifest_hash` = the same over the manifest without that key; `answer_key_sha256` is over the answer-key file's bytes.
- A profile case's `first_available` is the release date 2026-06-09 and a disease case's is the disease list revision's date 2026-08-03: each an upper bound, as Gate A used MATRIX's upload date.
- Answer key: `{ protocol_id, protocol_version, answers: { <profile case_id>: { diagnosis_id, diagnosis_label, cohort, annotation_cites_case_study: bool } } }`. A disease case has no hidden answer.
- Reviewer time at the chosen sizes, each line cases × arms × reviewers × minutes: dossier arm reviews 30 × 2 × 1 × 30 = 1,800; dossier reference annotation 30 × 1 × 2 × 45 = 2,700; profile transfer audit 50 × 2 × 1 × 15 = 1,500; calibration pilot reviews 5 × 2 × 2 × 30 = 600; calibration pilot reference 5 × 1 × 2 × 45 = 450; adjudication 20% of the first three = 1,200. **Total 8,250 minutes, 137.5 reviewer-hours.**

**Functions.**
```py
# stage1.gate_b_protocol
PARTITIONS = ("development", "calibration", "held_out"); TRACKS = ("profile", "dossier")
PURPOSES = {"development": ("development",), "calibration": ("development", "calibration"),
            "locked_evaluation": ("development", "calibration", "held_out")}
MANIFEST_CASES_MAX = 20_000
class ProtocolError(RuntimeError): ...                       # .violations: list[str]
manifest_hash(manifest) -> str; spec_hash(spec) -> str       # Gate A's, re-exported
check_protocol(manifest: dict, *, answer_key: bytes, spec: dict) -> Report
    # Report.violations: list[str], each "<code>: <detail>"; Report.checked: dict[str, int] (what each rule could have matched)
load_protocol(manifest_path=MANIFEST, answer_key_path=ANSWER_KEY, spec_path=SPEC) -> Protocol   # checks again; raises ProtocolError on any violation
Protocol.manifest: dict
Protocol.cases(track: str, *, purpose: str) -> list[dict]    # only the partitions the purpose may read
Protocol.answers(case_ids: list[str], *, purpose: str) -> dict[str, dict]
Protocol.require_cases(case_ids: list[str], *, purpose: str) -> None
Protocol.require_inputs(records: list[dict]) -> None         # each { name, first_available }; the consumption-side date check
mask_phenopacket(phenopacket: dict, *, protocol_id: str, protocol_version: int) -> dict   # built from the allowlist; never a copy with keys removed
mask_leaks(view: dict, answer: dict, *, case_id: str, study_ids: list[str]) -> list[str]
answer_key_bytes(answer_key: dict) -> bytes                  # the file's bytes: json.dumps(indent=2, sort_keys=True) + "\n", UTF-8
reviewer_minutes(manifest: dict) -> dict                     # the estimate, recomputed from the manifest's own cases

# stage1.gate_b_freeze
@dataclass(frozen=True) class Packet:  case_id: str; cohort: str; disease_id: str; disease_label: str; pmids: tuple[str, ...]; observed_terms: int
@dataclass(frozen=True) class Disease: mondo_id: str; node_id: str | None; neighbour_node_ids: tuple[str, ...]; in_universe: bool; known_drug: bool
@dataclass(frozen=True) class World:   packets: list[Packet]; diseases: list[Disease]; gate_a_evaluation_mondo_ids: frozenset[str]
                                        gate_a_development_mondo_ids: frozenset[str]; gate_a_files: list[dict]; inputs: list[dict]
                                        annotated_disease_ids: frozenset[str]; annotation_pmids_by_disease: dict[str, frozenset[str]]
compute_freeze(spec: dict, world: World, *, frozen_on: str) -> tuple[dict, dict]   # (manifest, answer key); pure; raises ProtocolError if its own output fails check_protocol
write_freeze(manifest, answer_key, manifest_path, answer_key_path) -> None         # refuses when either file exists
load_world(spec) -> World                                                          # reads the pinned files; raises on a size or hash mismatch
# CLI: python -m stage1.gate_b_freeze fetch | freeze | verify --version N [--rebuild]   (--version required since 013q)
```
- Violation codes: `manifest_hash`, `spec_hash` (the manifest's `rules` do not hash to `spec_hash`, or are not the spec file), `answer_key_hash`, `schema` (missing or unknown key, wrong type, unknown track or partition, duplicate `case_id`, empty `family_ids`, more than `MANIFEST_CASES_MAX` cases), `family_overlap`, `study_overlap` (both: two cases of one track in different partitions share an id), `demonstration_not_development`, `gate_a_case` (a dossier case is a Gate A evaluation disease, any partition), `gate_a_related` (a calibration or held-out dossier case shares a family id with one), `post_cutoff`, `first_available_missing` (absent or not a date), `empty_partition`, `floor_unreachable` (fewer held-out families in a track than `promotion.families_min`, or fewer audit slots than `claims_min`: held-out dossier cases × `reviewer_slots_per_case` for D1, transfer-audit cases × `borrowed_drug_slots_per_case` for P3), `threshold_unreachable` (an error gate's minimum too small to pass with zero errors), `arms` (not exactly one method and at least one baseline per track, a duplicate name, or an arm key beyond the three), `reviewer_time` (a line or the total does not recompute, or its cases disagree with the manifest's), `promote_permitted`, `transfer_audit` (an id that is not a held-out profile case), `counts`, `purpose` (guards only), `unknown_case` (guards only).
- `verify` runs `check_protocol` on the stored files and prints the hash, the counts, what was checked and the reviewer time; `--rebuild` also rebuilds from the pinned inputs and names every difference (Gate A's `differences`), and fails if a pinned file is missing.
- Mask: the view holds only `phenotypicFeatures[].{type.id, excluded, onset}`, `subject.{sex, timeAtLastEncounter}` and an opaque `profile_id` (16 hex characters of sha256 over protocol id, version and case id). Withheld, by category: the case and subject ids (they carry the PMID), `diseases` and `interpretations` (diagnosis, gene, variant, causal call), `metaData` (references, curator), term labels and evidence references, `measurements` and any other key. `mask_leaks` is the second code path: it walks every string in a view and reports the diagnosis id or label, the cohort, the case id or a study id found in it.
- **Details fixed before the build** (so the code and the independent tests meet):
  - Paths: `MANIFEST`, `ANSWER_KEY` and `SPEC` in `gate_b_protocol` are the three files under `services/stage1/gate_b/`. The manifest is written as `json.dumps(manifest, indent=2) + "\n"`. `answer_key_sha256` is the sha256 of `answer_key_bytes(answer_key)`.
  - `ProtocolError(violations)` keeps the list on `.violations` and shows it in `str()`. `write_freeze` and the guards raise it too.
  - Further codes: `input_pin` (a manifest input's pin or `first_available` is not the one the rules name). `floor_unreachable` also covers fewer held-out profile families than `error_gate_families_min`. `demonstration_not_development` also covers a case the rules name that is missing or not flagged. `transfer_audit` also covers a count other than `transfer_audit_cases` and two ids from one family.
  - `threshold_unreachable`: with z = `statistics.NormalDist().inv_cdf(0.975)`, z² / (`error_gate_families_min` + z²) > `acceptable_error_upper`, and the same for `claims_min`.
  - The manifest's top-level keys and a case's seven keys are exact; an extra or missing one is `schema`. `rules` is not restricted beyond what the checks read.
  - `Report.checked` keys: `cases`, `family_ids`, `study_ids`, `dated_items`, `gate_a_ids`, `arms`, `annotator_roles`, `reviewer_time_lines`.
  - Profile build: components are found over all packets (members `cohort:<name>`, `disease:<id>`, `study:<pmid>`); the families are ordered and split; then ineligible cases leave (`no_observed_feature` before `diagnosis_not_in_annotations`), then the cap applies. `counts.families` and every floor count families that kept at least one case. The transfer audit walks held-out families in seeded order and takes each one's first kept case in seeded case order. `annotation_cites_case_study` is true when `annotation_pmids_by_disease[disease_id]` holds one of the case's PMIDs.
  - Dossier build: every development disease is a case whether or not it is in the universe; one missing from `world.diseases` stops the freeze. A disease with no node, and a Gate A evaluation disease missing from `world.diseases`, has the single family id `mondo:<id>`. `gate_a.evaluation_family_ids` is the union of the Gate A evaluation diseases' family ids. A dossier case has `study_ids: []`. `load_world` subtracts the development diseases from the Gate A evaluation set; a world where the two sets overlap stops the freeze with `gate_a_case`. Case dates come from the inputs named `phenopacket_store` and `every_cure_disease_list`.
  - `dropped` has one row per track and reason with a count of at least 1, sorted by track, then reason. `world.inputs` are the spec's inputs with `bytes` added and the pin actually read.
  - Guards: `cases(track, purpose=…)` returns the rows of the partitions that purpose may read. `answers` and `require_cases` raise `unknown_case` for an id not in the manifest (and `answers` for an id with no answer, as every dossier case) and `purpose` for an unknown purpose or an id whose partition the purpose may not read. `require_inputs` raises `post_cutoff` or `first_available_missing`.
  - Mask view: `{ profile_id, subject: { sex, timeAtLastEncounter }, phenotypicFeatures: [{ type: { id }, excluded, onset }] }`, each inner key present only when the packet has it. `profile_id` = the first 16 hex characters of `sha256("<protocol_id>:<protocol_version>:<case id>")`. `mask_leaks` returns one string per leak found, empty when clean; it compares case-insensitively.
  - `reviewer_minutes` returns the manifest's `reviewer_time` shape; adjudication is `round(share × the minutes of the lines it names)`.
  - `main(argv: list[str] | None = None) -> int` in `gate_b_freeze`.
  - **Added after review (checks, guards and the mask only; the frozen v1 bytes do not change):**
    - An empty `gate_a.evaluation_mondo_ids` is `gate_a_case` and an empty `gate_a.evaluation_family_ids` is `gate_a_related`, at load and at freeze: a Gate A rule with nothing to compare never passes. A list shortened by a few ids is not visible at load; `verify --rebuild` catches it.
    - `gate_a_development`: the dossier development case ids are not exactly `gate_a.development_mondo_ids`. A `gate_a.files` entry whose sha256 is not the pin of the manifest input of that name is `input_pin`. A dossier held-out or calibration case count that is not `selection.held_out_cases` or `calibration_cases` is `counts`.
    - The answer key is a second path for `family_overlap`: a `diagnosis_id` or a `cohort` whose profile cases sit in two partitions is reported, whatever the stored family ids say.
    - A manifest input must equal the rules' input once `bytes` is removed (`input_pin`). An arm must have all three keys (`arms`).
    - `cases` and `answers` return copies; changing a returned row changes nothing in the protocol.
    - The mask copies leaves only: `onset` and `timeAtLastEncounter` keep `age.iso8601duration`, `gestationalAge.weeks`, `gestationalAge.days` and `ontologyClass.id`; `type.id` and `ontologyClass.id` pass only as `HP:` + seven digits, a duration only as an ISO 8601 duration (`P…`), weeks and days only as non-negative integers, `sex` only as one of the four phenopacket values and `excluded` only as a bool. Any other value is withheld, so free text or a disease id cannot ride in a kept field.
    - `already_frozen` is the code `write_freeze` raises.

- Lane: science/security. Models: Opus for the implementer, the independent test author and both reviewers; Haiku for mechanical chores (user, 2026-12-09; overrides the delivery skill's Fable default).
- Limits and budgets: three downloads, once, 120 s timeout each, sha256 checked, no retry: zip 19.4 MB (cap 100 MB), `hp.json` 21.9 MB and `phenotype.hpoa` 35.8 MB (cap 200 MB each). Packets ≤ 50,000 (10,377) and ≤ 5 MB each; disease rows ≤ 100,000 (23,224); `disease_disease` edges ≤ 1,000,000 (64,388); manifest cases ≤ 20,000 (about 3,000 expected, under 1 MB). Every check is linear in cases through an id → partition map, never case × case. Freeze under 60 s and 2 GB; a load under 1 s. DuckDB only in `load_world`: `memory_limit` 4 GB and `threads` 4, at connect for the PrimeKG read and by `SET` on the read-only MATRIX store's connection. No paid call, no model, no LLM.
- Invariants: every rule above is checked on the freeze's own output before writing (`compute_freeze`) and again on every load (`load_protocol`): the pair check. A violation at freeze writes nothing; at load it raises. Our own stored files are checked with explicit raises, not `assert` (services may run under `-O`); downloads and the spec are outside data and fail as `ProtocolError`.
- Failure cases (each is a test; hand-built manifests come from `compute_freeze` on a small spec and world, then one edit with `manifest_hash` recomputed, so only the rule under test trips):
  1. A held-out case moved into development while its family stays held-out: `family_overlap`, at freeze and at load. The same for two partitions sharing one PMID: `study_overlap`.
  2. Two cohorts joined only by a shared PMID, or only by a shared disease id, land in one family and one partition.
  3. A demonstration case in calibration or held-out: `demonstration_not_development`.
  4. A Gate A evaluation disease as a case in any partition: `gate_a_case`; a drawn case one step from one, or sharing a parent with one: never drawn, and `gate_a_related` if written in by hand.
  5. A disease related to a development disease, with no PrimeKG node or with no known drug is never drawn and is counted under its first reason; the kept cases and the dropped counts sum to the universe (dossier) and to the packets (profile).
  6. An input, and a case, dated the day after the cutoff: `post_cutoff`; on the cutoff day: accepted; with no date or `"unknown"`: `first_available_missing`. The same three through `require_inputs` at consumption (a post-cutoff annotation release).
  7. Any edit without rehashing: `manifest_hash`. Edited rules with the manifest hash recomputed (a threshold, the cutoff, a baseline's definition): `spec_hash`. An edited answer key: `answer_key_hash`. Each trips the load.
  8. `write_freeze` over an existing manifest or answer key: refused, both files unchanged.
  9. The same spec and world give the same bytes; another seed gives another partition; the order of packets and diseases in the world changes nothing.
  10. `cases` and `answers` with purpose `development` never return a calibration or held-out row; `calibration` never a held-out row; an unknown purpose: `purpose`; a case id not in the manifest: `unknown_case`; `require_cases` refuses a held-out id for `development`.
  11. No case row and no key of the manifest carries a diagnosis id, label or cohort from the answer key (profile family ids are opaque).
  12. `mask_phenopacket` on a packet with the diagnosis in `diseases`, `interpretations`, `id`, a free-text field and an unknown new key returns none of them; an explicitly absent finding stays `excluded: true` and an unassessed one stays absent; `mask_leaks` reports a view that had the PMID, the cohort or the diagnosis label put back.
  13. A second method arm, no baseline arm, a duplicate arm name, or an arm with its own `budget`: `arms`.
  14. Fewer held-out families than `families_min`, or 30 transfer-audit cases × 5 slots against a 200-claim minimum: `floor_unreachable`. An error gate with `error_gate_families_min` 30 at 0.10: `threshold_unreachable`; 35 passes.
  15. A reviewer-time line whose minutes are not cases × arms × reviewers × minutes, a total that is not the sum plus adjudication, or a line whose cases differ from the manifest's held-out count: `reviewer_time`. At the frozen sizes the total is 8,250.
  16. Every role `not_secured` gives `promote_permitted: false`; flipping the stored flag: `promote_permitted`; every role secured with a name gives `true`; a `not_secured` role without a reason or a `secured` one without a name: `schema`.
  17. A track with an empty partition: `empty_partition`; `Report.checked` is above zero for every rule on a valid manifest.
  18. More cases than `MANIFEST_CASES_MAX`, a duplicate `case_id`, an unknown key on a case: `schema`.
  19. The frozen files themselves: load clean; 20 development, 5 calibration and 30 held-out dossier cases; rheumatoid arthritis is the demonstration case; cutoff 2026-12-09; `promote_permitted` false; 50 transfer-audit cases; reviewer time 8,250 minutes; no Gate A evaluation disease among the cases; a profile family cap of 5 holds.
- Placement: Python only, `services/stage1`, new files. Frozen Gate A code is imported (`benchmark_lock.manifest_hash`, `spec_hash`, `differences`; `crosswalk`), never edited; `config/` and `data/` are read only. No TypeScript seam yet: 007c and 013a load the manifest through `load_protocol`.
- Explicit options: the seed, the cutoff, shares, caps, thresholds and sizes all come from the spec, with no default in code; `frozen_on` is an argument; file reads and writes pass `encoding="utf-8"`; the DuckDB settings above.
- Dropped data: `dropped` holds one row per track and reason with its count; ids are re-derivable from the pinned inputs and the seed. `contamination` records, with counts where countable: held-out profile cases whose PMID the pinned `phenotype.hpoa` cites for that disease (the annotation may have been written from the case; the answer key flags each, 013a reports P1 with and without); published case reports are in LLM training data (the ranking uses no LLM; an explanation may not see the diagnosis); profile and dossier families are not compared across tracks (no pinned OMIM to PrimeKG relation; `not_checked`); PrimeKG's release date is unknown (its `first_available` is the date this copy was downloaded, 2026-10-07; the TxGNN bundle's files are dated 2023-02-16); the related-disease rule removes 44% of the dossier universe (2,618 of 5,903), partly through broad shared parents, so the drawn diseases are not a random sample of the universe (which kinds it removes was not measured); the dossier draw keeps only diseases with a known drug, so it says nothing about cold-start diseases, and it is not stratified further, so D1's 200-claim minimum may still not be reached.
- Formal check: none (the outline names none). The rules are set-disjointness and date comparisons over a few thousand rows that example tests reach directly; failure case 9 covers ordering.

**Gate and demo.** Independent tests from this contract; `uv run ruff check`, `uv run pytest` and `uv run python -m stage1.benchmark_audit` (0 violations, unchanged) in `services/stage1`. Demo for sign-off: an overlapping disease family refused at freeze and at load; a post-cutoff annotation release refused; the frozen manifest with its hash and counts; the reviewer-time estimate. Two reviewers (correctness; science and leakage). A changed cutoff, case, baseline or threshold is `protocol_spec.v2.json` and a new manifest, never an edit.

### 013q

**Model review panel: Gate B protocol v2.** Requires 013p. **Contract (approved 2026-12-09; amended and finalised the same day).** Rules: `services/stage1/gate_b/protocol_spec.v2.json`, written by hand before the code. `21bf12a` holds the text as first approved; where they differ, this text and the spec win.

**Why.** In v1 every role is `not_secured`, so nobody fills D1, P3 or the D2 reference, and every Gate B metric can only end `insufficient_evidence`. v1 also has eight rule gaps the 013p science review found (Review Notes 11 to 18). v2 gives the roles to a model panel and fixes the gaps. The error gates can then end `reject` or pass. `promote` stays impossible in v2.

**Decisions (user, 2026-12-09).**
1. **Judges:** Claude Opus 5.5 (Anthropic, `claude-opus-5-5`) and GLM-5.3 (Z.ai, `glm-5.3`), both at effort `high`. Neither family is the dossier's default generator (OpenAI `gpt-5.6-terra`, `heisenberg/lib/llm-provider.ts`). `LLM_PROVIDER=glm` makes GLM-5.3 the generator, so a Gate B run whose generator shares a family with a judge is refused (`judge_family`).
2. **No gold set:** nobody hand-labels our own claims. MedFact-Bench measures the panel's catch, and 200 verbatim controls its false alarm. D1 and P3 are decided on the panel's strict rate, uncorrected, and carry the label "Strict model panel; not checked on our claims". `promote_permitted` stays false. (Amended after the first prompt pilot, user, 2026-12-09: the panel flagged 30 of 52 MedFact SUPPORT rows, and by our rubric the judges were right on each: 11 passages do not back the claim, 11 claims add a part the passage lacks, 8 overstate. MedFact's SUPPORT is looser than our `entailed`, so it cannot measure false alarm, and the Rogan–Gladen correction built on it is dropped.)
3. **D2 by model proxy:** Claude Opus 5.5 is the reviewer for both arms, one call per case and arm with no shared context. The result is `model_proxy` and leads to `retain` or `insufficient_evidence`, never `promote`. The reference contradictions are the union of both judges' annotations from the pinned records, blind to both arms. Opus's double role is accepted and recorded as a contamination row.
4. **Disagreement rule, no adjudicator:** a claim is unsupported if either judge gives anything other than `entailed`.
5. **Qualification** (an entrance exam, before any Gate B claim is judged): 1,000 MedFact-Bench rows (revision `249028ca…`, MIT), 200 per component in seeded order, from rows within 007b's caps: claim ≤ 1,000 characters, source ≤ 2,000 (2,177 of 14,274 have a longer source and none a longer claim), one row per distinct claim and source (1,322 repeats dropped; 423 pairs labelled both ways, 1,461 rows, dropped whole); each count reported; 9,314 rows remain and scifact keeps 258 of 340 (259 within the caps; rows 296 and 297 are the same NEI pair). `SUPPORT` maps to `entailed`; `NEI` and `CONTRADICT` to not entailed. Plus 200 controls, 40 per component: one sentence copied verbatim from a row's own source as the claim, with the whole source as the passage, so each is entailed by construction (sentence rule in the spec's `judges.qualification.controls`).
   - The record holds a 2×2 confusion matrix of the panel verdict against the expert label, and one per judge, with kappa, and the panel's flags on the controls.
   - The panel qualifies when catch (recall on not-entailed rows) has a Wilson 95% lower bound ≥ 0.80 **and** its flags on the 200 controls have a Wilson 95% upper bound ≤ 0.05 (3 flags pass, 4 do not). The flag rate on SUPPORT rows is reported, never gated. An unqualified panel makes D1 and P3 `insufficient_evidence`. Controls catch a panel that flags everything, not subtle over-strictness.
   - D1 and P3 use the panel's strict rate, uncorrected. Their 95% interval comes from one seeded bootstrap over the Gate B cases (held-out diseases for D1, transfer-audit cases for P3), so claims of one disease that are wrong together widen it.
   - A row on which a judge gave no reply (transport failure, HTTP error, malformed response) is left out of the matrices and counted; more than 10 such rows (exam and controls together) for either judge makes the panel unqualified (user, 2026-12-09, after the 013q review).
   - Stored and hashed, with model ids, effort, prompt hashes and every response verbatim, before the first held-out item is judged.
6. **Blinding:** a judge sees the claim and all its cited passages (1 to 8, read together; entailed only if they support it jointly). Never the arm, the generator, scores or another judge's label. Items are shuffled with the seed. Every response is stored verbatim.
7. **Outcome order:** an error gate whose 95% lower bound is above 0.10 is `reject` at any sample size. Next, a gate under its minimum (or judged with an unqualified panel) is `insufficient_evidence`. Then a gate whose upper bound is above 0.10 is `reject`. Otherwise it passes.
8. **Cases:** every v1 case keeps its v1 partition. Ten held-out dossier diseases are appended: the next 10 accepted diseases in v1's seeded order (v1's first 10 `not_drawn`; acceptance already refuses a family shared with any earlier accepted, development or Gate A evaluation disease). Held-out dossier diseases: 40. `cases_changed` means a v1 case missing or moved.
9. **The v1 review gaps (Review Notes 11 to 18):**
   - P1 decides on uncited held-out cases (131 cases, 57 families) with explicitly absent findings removed from both arms' view. The other readings are reported.
   - D2: a case with no reference contradiction (0/0) is left out, counted and reported.
   - P2: one confident substitution makes the family an error. The answer key lists every diagnosis of each family, and that list is what is withheld.
   - Annotation universe: `phenotype.hpoa` rows with aspect P, an OMIM id, no `NOT` qualifier, and a frequency other than 0/n. Checked 2026-12-09: no v1 profile case's diagnosis leaves it (8,463 OMIM diseases remain).
   - Contamination rows added: numbered sibling diseases across partitions, dossier neighbours within three steps, an annotation file newer than the cases, recomputable masked ids, plus four judge rows (public benchmark, label noise, not checked on our claims, the D2 double role).
   - Scope: a held-out disease's PrimeKG group has a known drug; the disease may have none of its own (3 of the 40 held-out diseases, one of them appended); the contamination row `dossier_no_known_drug` says so.
10. **Spend:** no per-run dollar ceiling. Spend is bounded by the call count, one retry per call and the output-token cap, and recorded per judge and arm.
11. **Prompt pilot:** first on 100 MedFact-Bench rows (the 20 per component after the qualification rows). Run once on 2026-12-09 under the earlier rules (`prompt_pilot_medfact_1`, 200 calls, kept as evidence in `gate_b/judging/`). It is rerun before the v2 freeze on the next 20 rows per component plus 40 controls (8 per component, from those rows' own sources): 280 calls. Again on the 5 calibration dossiers once 010 to 012 produce them; a prompt change there reruns qualification. A prompt change after any held-out item was judged is v3. The rubric and the prompt stay as they are: `partly_entailed` is unsupported.
12. **Models from `.env`:** `GATE_B_JUDGE_1`, `GATE_B_JUDGE_2`, `GATE_B_D2_REVIEWER`. A run refuses a model with no stored, passing qualification record for its api id, effort and prompt hashes, or one in the generator's family. A new model costs its own 1,200 qualification calls (the panel is recomputed with the other judge's stored responses), not v3. One run uses one panel. The first held-out run to complete decides; a later run on the same manifest is reported beside it and never replaces it, so swapping a judge cannot be used to retry a result.

**Details fixed while writing the spec (agent's choices; change before the v2 freeze, not after).**
- D1 audits at most 20 evidence-linked claims per held-out disease, seeded. Without a cap the budget cannot be computed at the freeze.
- Each call: 16,000 output tokens, 300 s timeout. Effort `high` thinking counts against output tokens, and 120 s was set before effort was. Both are estimates; no call has been timed.
- At most one retry, on a transport error only. Logical calls ≤ `judge_budget`, asserted before the first call; attempts ≤ 2 × logical calls. A call that still fails is `cannot_tell` with reason `transport_failed`, counted. Before the retry the run waits the provider's `retry-after`, at most 60 s, else 10 s; HTTP 401 to 404 stops the run, and so do 5 calls in a row of one model ending `transport_failed`; a stopped run keeps every reply received (user, 2026-12-09, after the 013q review).
- Prompt hashes live in the qualification record, not the manifest, so the calibration pilot can change a prompt without v3 until the first held-out item is judged.
- `judge_budget` at the freeze: 6,670 logical calls. Qualification 2,400 (1,200 items × 2); the spent MedFact pilot 200; the new MedFact pilot 280 (140 × 2); D1 1,600 (40 × 20 × 2); P3 1,000 (50 cases × 2 arms × 5 slots × 2); D2 reference 800 (40 × 10 × 2); D2 review 80; calibration pilot 310.
- Exam controls come from each component's eligible rows, exam rows included, except both pilots' rows; a control uses only the source, never the claim or label, and is its own call. A row with no valid sentence is replaced by the next row, so there are always 40 per component; skips are counted.

- Lane: science/security. Opus implements, an independent Opus writes the tests, and two reviewers (correctness; science and leakage) check it.
- Limits and budgets: `judge_budget` above, recomputed from the manifest's own cases; per call 16,000 output tokens, 300 s, one transport retry; passages ≤ 2,000 characters, ≤ 8 per claim, refused with a reason over either cap, never truncated.
- Invariants:
  - Pair checks, at freeze and on load: every v1 case is in v2 in the same partition with the same family ids, and the only new cases are the 10 appended; no judge or reviewer family equals the generator family; prompt hashes match the qualification record; qualification is stored and hashed before any held-out item is judged.
  - A returned model id that differs from the configured api id stops the run (`judge_drift`).
- Failure cases (each is a test):
  1. A generator in a judge's or the reviewer's family: `judge_family`.
  2. A judge reply naming another model: `judge_drift`.
  3. A v1 case missing or moved: `cases_changed`. The 10 appended diseases load; an 11th, or one out of seeded order, is refused.
  4. A prompt carrying the arm, generator or other judge's label: refused (`blinding`).
  5. Judges split `entailed` / `not_entailed`: unsupported.
  6. An unparsable or refused reply, or a call that fails twice in transport: `cannot_tell`, unsupported, counted by reason.
  7. Catch lower bound 0.79: unqualified; 0.80 with 3 control flags of 200: qualified; 4 control flags: unqualified. A SUPPORT flag rate of 0.58 alone does not unqualify. Unqualified makes D1 and P3 `insufficient_evidence`.
  8. Qualification stored after a held-out item was judged: refused. A model or prompt hash with no passing record: refused.
  9. Outcome order, on P2 (Wilson): 30 errors in 150 is `reject`; 0 in 150 is `insufficient_evidence`; 11 in 200 passes; 12 in 200 is `reject`. On D1, the interval is the by-disease bootstrap of the strict rate: 6 of 40 diseases with every claim flagged widen it past 0.10 where a by-claim interval would not.
  10. Any v2 manifest: `promote_permitted` false. D2 by `model_proxy` never yields `promote`.
  11. A held-out case with no reference contradiction: out of D2, counted.
  12. A passage over 2,000 characters or a claim with 9 passages: refused with a reason, not truncated. A claim with 8 passages: one call with all 8.
  13. More planned calls than `judge_budget`: refused before the first call.
  14. A second completed held-out run: reported, does not replace the first.
  15. The v1 files still load unchanged.
- Placement: Python in `services/stage1`, in new files `gate_b_judge.py` (prompting, provider calls, parsing, union, qualification, controls, the strict-rate interval) and its tests. `gate_b_protocol` and `gate_b_freeze` get versioned paths and the v2 checks. Frozen Gate A code is not edited.
- Explicit options: the models (from `.env`), effort, seed, sample sizes, caps, timeout, `catch_lower_min`, the controls' `false_alarm_upper_max`, resamples and the D1 claim cap all come from the spec or `.env`, with no defaults in code.
- Dropped data: refused passages, over-length MedFact rows, `cannot_tell` replies and 0/0 D2 cases are kept with their reason and counted. `contamination_rows` in the spec lists what the freeze must report.
- Formal check: none. The rules are set equality, counts and one bootstrap, reached by example tests.

**Gate and demo.** `uv run ruff check` and `uv run pytest` in `services/stage1`. Demo: the qualification report (panel and per-judge confusion matrices, kappa, catch with its interval, control flags with theirs), a GLM-generated run refused, a model with no qualification record refused, and the v2 manifest with 40 held-out dossier diseases and `promote_permitted: false`. The qualification run is 2,400 paid calls.

**Risks.**
- The strict rate is not corrected. Controls show only that the panel does not flag everything; a panel that is strict on real claims (several passages, hedged generator wording) can over-count errors and push D1 or P3 to `reject`. Only a gold set of about 100 of our claims labelled blind (protocol v3) measures that, and it is also the route to `promote`.
- MedFact-Bench is public and has label mistakes; it gates catch only, where a wrong label can make the panel look worse, not better. Both are contamination rows.
- Catch on MedFact may be higher than on our claims if the benchmark is in the judges' training data.
- A retired model is a `.env` change plus one qualification run. The stored verbatim responses remain the record of any finished run.

### 013r

**Gate B protocol v3: one judge, qualification waived.** Requires 013q. **Contract (user, 2026-12-10, after the v2 exam rows were read, so the change is post hoc).** Rules: `services/stage1/gate_b/protocol_spec.v3.json`. v3 is v2 with only these changes; the cases, partitions, 40 held-out diseases, seed, cutoff, thresholds and inputs are v2's, and v1 and v2 stay unchanged and loadable.
1. **One judge.** Claude Opus 5.5 (`claude-opus-5-5`, effort `high`) is judge_1 and the d2_reviewer; judge_2 and GLM are gone. A claim is unsupported when the judge gives anything other than `entailed`; the D2 reference contradictions are the judge's own. No agreement or kappa. A glm generator is allowed; the family check still refuses a generator in the judge's family.
2. **No exam.** The user waived qualification for Opus 5.5 as judge and reviewer (`qualification_waiver` in the spec, with the two partial call logs of 2026-12-10 and their sha256 as evidence, not as a record). `require_qualified` under v3 accepts a model only if its role, api id and effort are in the waiver and the prompt hashes equal the spec's pins (`not_waived`, `prompt_hash`); there is no record and no late rule. Result label: "Single-judge review (Claude Opus 5.5); qualification waived by the user; not checked on any exam or on our claims."
3. **Prompts pinned in the spec.** A prompt change is v4.
4. **A refusal raises.** With `calls.refused: "raise"` a provider refusal is stored on the log, then `JudgeRefused` ("Refused by the judge model") stops the run. v2 keeps its rule (stored as `cannot_tell`, counted unsupported). Opus refused 22 of 1,200 MedFact calls (1.8%), all `bio`; at that rate a run of hundreds of claims stops at its first refusal, and there is no resume. Kept as it is by the user's decision (2026-12-10), after the risk was stated.
5. **Budget.** `judge_budget` 1,940 calls (D1 800, P3 500, D2 reference 400, D2 review 80, calibration pilot 160); no qualification or MedFact pilot line.
6. **Contamination rows.** The two MedFact judge rows are dropped; added `judge_qualification_waived_post_hoc` and `single_judge_no_second_opinion`.
- Lane: science/security, run lighter than the skill says: one agent built the code and the tests, one reviewed; both reported as Sonnet 5.5, not Opus or Fable. The user authorised the edit of `gate_b_protocol.py`, `gate_b_freeze.py` and `gate_b_judge.py` for this change.

### 013a

**Audit the complete dossier.** Requires 013p, 011b, 012b and 006.

Apply the frozen 013p protocol without retuning. Compare dossier and candidate table on identical cases, budgets and reviewer slots; independently adjudicate claim entailment, direction, contraindications, units, missingness, contradictions and decisions against the underlying records.

**Review and test.** Measure whether reviewers detect unsupported claims, contradictions and exposure gaps, and record denominator and errors. Without independent annotations report only the checks actually completed.

Evaluate the profile path separately on public cases not used in 007c or 010c. Report recovery of a masked known diagnosis and inappropriate confident substitutions when its family is withheld. Separately audit whether each borrowed drug has a source-supported transfer rationale for the stated endpoint at the same review budget. Neither a correct analogue nor a donor trial counts as evidence of benefit in the query profile.

- Lane: science/security
- Limits and options: inherit 013p caps, cutoffs and thresholds; record actual coverage, cost and reviewer time per arm, including abstentions.
- Invariants and placement: Python verifies manifest hashes and group membership on load and in results; compare explicit-negative versus unassessed profile features, confirmed name/profile equivalence, family-held-out abstention and no inherited donor rank. Audit transfer separately from identity.
- Dropped data and gate: account for every excluded case, unsupported claim and unavailable annotation. Show a missed contradiction and its effect on the frozen decision rule; insufficient independent evidence cannot pass. Formal check: none.

### 013b

**Decide whether disease-first is ready.** Requires 013a.

Exercise the full run under interruptions, source failure, cancellation and budget exhaustion. Combine those results with the independent audit in the gate B decision.

**Review and test.** Replay the fault cases. Missingness and completed jobs survive. Record promote, retain or reject and the rationale before beginning milestone C. Before the gate B comparison reuses the benchmark metrics, property-test them (tigerstyle §14): Recall@k and MRR stay between 0 and 1, Recall@k never falls as k grows, the order of tied drugs changes nothing, and with no ties each equals the plain metric. Tests only; the frozen files are not edited.

- Lane: science/security
- Limits and options: bound fault attempts and elapsed time per stage; replay submit, poll and export under the frozen budget. Record actual spend and partial results.
- Invariants and placement: TS persists prediction and decision IDs, cutoff and registration timestamp before outcomes are known. Append separately sourced **later independent outcomes**, linked to the original prediction: public assay/trial, first-public and retrieval dates, controls, uncertainty and positive/null/negative/inconclusive status. Check ordering and lineage on append and Python audit; neither prediction, registration nor a rerun is an efficacy outcome.
- Dropped data and gate: retain unmatched predictions, unavailable outcomes and failed jobs with reasons. Reject an earlier or self-derived “outcome”; demonstrate restart with no duplicated completed work. Gate B records review, fault evidence, costs, threshold decision and researcher sign-off; it does not deploy or activate Gate C.
- Formal check: Hypothesis against frozen metric functions, covering the properties above; demonstrate detection of a deliberately tie-order-dependent variant outside frozen files before relying on the metrics.

## Design reference

[House MD v3 §§7–9](../../../house-md-v3-plan.md#7-execution-and-data-contracts).

## Implementation Notes

- **013p (branch `feat/013p-freeze-gate-b-protocol`, from `feat/new-agent` at `7c1db24`, rebased onto `74bbf7c` after 007d and 008a merged; commits `4b82238` contract and rules, `71863c1` code, tests and frozen files).** Python only, new files; no frozen Gate A file, `config/`, TypeScript, migration or dependency changed. Fable 5.2 built, tested and reviewed it, not Opus as the lane line says: the harness could not select a model per agent, and the user accepted that. The implementer and the test author worked in parallel; the tests were written without reading the code or the frozen files.
  - `stage1/gate_b_protocol.py`: `check_protocol` (every rule, at freeze and at load), `load_protocol` and the `Protocol` guards, `mask_phenopacket`, `mask_leaks`. `stage1/gate_b_freeze.py`: `fetch`, `load_world`, `compute_freeze`, `write_freeze` and the commands `fetch`, `freeze --frozen-on`, `verify [--rebuild]`.
  - Frozen on 2026-12-09: `protocol_manifest.v1.json` (874,536 bytes, hash `d558f02a7b9513bcbf24da1d6ef2d497a3f1967e37704c5eb880261eee85ed90`) and `answer_key.v1.json` (576,285 bytes, sha256 `12a60f2b…a930b`). Profile cases / families: development 1,053 / 271, calibration 505 / 136, held-out 1,077 / 272. Dossier diseases: 20, 5, 30. The rules were committed (`4b82238`) before any case was drawn.
  - Dropped, by reason. Profile: 7,710 over the family cap, 29 diagnosis not in the annotations, 3 no observed finding. Dossier: 2,478 no known drug, 1,879 related to a Gate A evaluation disease, 739 related to development, 479 no PrimeKG node, 42 Gate A evaluation diseases, 95 related to an accepted disease (drawn or not), 145 not drawn.
  - Gate A evaluation diseases are the ids in the four pair files minus the 7 development diseases that appear there only as `development_group` rows (MONDO:0004975, 0005180, 0007027, 0008383, 0010726, 0018076, 0800504): 120 diseases in 118 groups. The contract first said 127 in 125.
  - Choices the contract left open, now in "Details fixed before the build": `freeze` requires `--frozen-on`; a shape violation stops the later checks; a profile family id is a hash of its sorted members; `mask_leaks` matches whole tokens (cohort `MAL` is not found in sex `MALE`); the annotation's PMIDs for a disease come from every row of `phenotype.hpoa`; `cases_from` takes only the contract's three values.
  - v1 stayed byte-identical through the review (user, 2026-12-09: v1 is frozen, any rule change is `protocol_spec.v2.json`). Review fixes changed only checks, guards, the mask, tests and contract wording.
  - Measured: `load_world` 5.5 s, `compute_freeze` 0.1 s, 766 MB peak; a load 0.04 s, after about 2 s of imports (`benchmark_lock`).
- **013q (branch `feat/013q-model-review-panel`, from `feat/new-agent` at `a1faa33`; commits `21bf12a`, `4c557c7`, `ffcf57a`, `0c283d7`, `40176cb` contract and rules, `0699324` and `a00d27c` code and tests, `b858df1` frozen v2 files).** Python only; no frozen Gate A file, `config/`, TypeScript, migration or dependency changed; v1's three files are byte-identical. Opus 5.5 (effort medium) built and wrote the tests; Fable 5.2 (effort high) reviewed. The test authors never read the code, but asked the implementers for record and function shapes they could not get from the contract.
  - `stage1/gate_b_protocol.py`: versioned paths (`--version` required on `fetch`, `freeze`, `verify`), the v2 checks (predecessor pinned by `supersedes`, every v1 case unmoved, the 10 appended diseases in seeded order, `family_diagnosis_ids` agreeing within a family, the cited and sibling counts recounted on load), `judge_calls`. `stage1/gate_b_freeze.py`: the v2 freeze, annotation universe, contamination counts, the MedFact-Bench fetch. New `stage1/gate_b_judge.py`: models from `.env`, family check, Anthropic and Z.ai transport (wait 10 s or `retry-after` ≤ 60 s, one retry, stop on 401 to 404 or 5 transport failures in a row), every call appended to `<out>.calls.jsonl` before the next, MedFact draw with controls, qualification record and `require_qualified` (recomputes the verdict; refuses pilot records), Wilson, kappa, `strict_interval`, `gate_outcome`. Three prompts in `gate_b/prompts/`.
  - Choices not in the contract: env values are `provider:api_id`; families `anthropic → claude`, `zai → glm`, `openai → gpt`; `seeded_order` moved to `gate_b_protocol`; a spec contamination row whose `what` matches a v1 row replaces its note and keeps its count; a control sentence's abbreviation rule compares the last word ("et al." refused, "normal." accepted; spec reworded in `a00d27c`).
- **013q, first MedFact prompt pilot (2026-12-09, `prompt_pilot_medfact_1`, before the rules were amended).** 100 rows × 2 judges = 200 calls, all first-attempt `ok`, model ids as configured, 9 min 45 s. Opus 5.5: 83,805 input and 22,075 output tokens (838 and 221 per call, largest 518, thinking included), about $0.78; GLM-5.3: 53,399 and 13,571 (534 and 136 per call), about $0.13; OpenAI: none. No reply hit the 16,000-token cap. Record `gate_b/judging/pilot.2026-12-09.json` (sha256 `898af087…434a92b`) and its call log are kept as evidence.
  - Catch 46 of 48 (0.96, Wilson 0.86 to 0.99); flags on SUPPORT rows 30 of 52 (0.58, 0.44 to 0.70); kappa 0.87, agreement 0.95. On the 52 SUPPORT rows Opus said entailed 24, partly_entailed 18, not_entailed 10; GLM 23, 21, 8.
  - The user read the 30 flagged SUPPORT rows: 11 have a passage that does not back the claim or contradicts it (carmustine, concussion, rivaroxaban, WHO and ibuprofen; BioASQ-Fact and PubMedQA-Fact are re-purposed QA sets, so the label does not fit the passage), 11 add a part the passage lacks (human against mouse, extra treatments), 8 overstate ("major", "often", "effective" from 3 patients). By our rubric the judges are right on all 30. MedFact's SUPPORT is looser than our `entailed`.
  - Decision (user): keep the rubric and the prompt; MedFact gates catch only; 200 verbatim controls gate false alarm (Wilson upper ≤ 0.05); no Rogan–Gladen correction; D1 and P3 on the strict rate with the by-disease bootstrap; a new pilot with controls before the freeze.
- **013q, second MedFact prompt pilot (2026-12-09, `prompt_pilot_medfact`, 12 min 48 s).** The next 20 rows per component plus 40 controls: 140 items, 280 calls, all first-attempt `ok`. Opus 5.5: 114,737 input and 29,652 output tokens (820 and 212 per call), about $1.05; GLM-5.3: 73,147 and 18,306 (522 and 131), about $0.18; OpenAI: none. No cap hit. Controls flagged 0 of 40 by either judge; catch 36 of 39 (0.92, Wilson lower 0.797); SUPPORT flag rate 0.57 (reported only); kappa 0.93. Control skips 0. Record `gate_b/judging/pilot2.2026-12-09.json` (sha256 `51b4bc99…4b1945`).
- **v2 frozen on 2026-12-09** (`b858df1`): `protocol_manifest.v2.json` (899,112 bytes, hash `f8a81e4ad9cdbea349779dbfc2dddeca1523974f2b7ff502501c2f5f0a691b51`), `answer_key.v2.json` (sha256 `ac5feb68…dbb0381e`). Held-out dossier diseases 40 (appended MONDO:0004895, 0005313, 0006865, 0000468, 0002877, 0007243, 0006723, 0044739, 0000541, 0007959); dossier `not_drawn` 135; contamination counts: cited 946, numbered siblings 78 (Roman numerals read), three-step neighbours 14, no known drug 2,478; `judge_budget` 6,670; `promote_permitted` false. Three v1 calibration answers (PMID_28239884) flip `annotation_cites_case_study` to false under the v2 annotation universe.
- **Qualification deferred (user, 2026-12-09).** The 2,400-call run (about $10.60 at pilot 2's measured tokens) was not made. The user asked to qualify on pilot 2 instead; it cannot pass the frozen rules (with 40 controls even 0 flags gives a Wilson upper of 0.088 against ≤ 0.05; catch lower 0.797 against ≥ 0.80), and `require_qualified` refuses pilot records, so the run waits until the first held-out judging (roadmap §9.5). Until then every Gate B run is refused `unqualified`.
- Paid usage for 013q in total: Claude Opus 5.5 198,542 input and 51,727 output tokens, about $1.83; GLM-5.3 126,546 and 31,877, about $0.32; OpenAI none.
- **Qualification run, closed as stopped (2026-12-10; branch `feat/013q-qualification-run`, from `feat/new-agent` at `abde300`).** `gate_b_judge qualify` on the frozen v2 draw, `.env` panel `claude-opus-5-5` and `glm-5.3`, effort high, pinned parquet (sha256 `7d32defa…ae49f4`) checked. No record exists: the tool writes one only after every call of every judge. The run stopped after 1,188 of 2,400 calls (594 per judge, in the seeded order) on `provider_down`: 5 GLM calls in a row `transport_failed`. A probe then showed Z.ai answering HTTP 429, code 1113, "Insufficient balance or no resource package"; the frozen transport retries every 429, so a missing balance looked like an outage, and the log keeps no error text for a transport failure. A replay of the stopped log through `_run` stopped the same way (that duplicate log is not kept). Spend, from pilot-implied prices, not a bill: about $9.8.
  - Kept, with no key inside: `gate_b/judging/qualification.2026-12-10.json.calls.jsonl` (both judges, 1,188 lines, sha256 `d1fd05a2…7b08`) and `qualification.2026-12-10.claude.json.calls.jsonl` (judge_1's 1,200 calls, 6.1 MB). The second was made by `complete_claude.py`, which drives `_prepare`, `_run_calls` and `_read_log` for judge_1 alone: the 594 stored replies replayed, 606 live calls, no failure. Opus 5.5: 977,280 input and 259,311 output tokens (about $9.04, pilot-implied); 1,178 `ok`, 22 `refused`; no cap hit. GLM-5.3: 594 calls, 308,312 and 85,006 tokens (about $0.75, pilot-implied); 5 `transport_failed`. GLM's other 606 items are not judged.
  - Opus 5.5 alone over all 1,200 items, computed in memory and stored nowhere as a record: catch 387 of 413 (0.937, Wilson 0.909 to 0.957, over the 0.80 minimum); false alarms 307, correct passes 280 (SUPPORT flag rate 0.523, reported only); controls flagged 4 of 200, Wilson upper 0.0503 against ≤ 0.05 (4 flags do not pass). All 22 refusals are Anthropic `bio` safety refusals, stored as `cannot_tell` and counted unsupported: 4 on controls (BioASQ-Fact 11856 and 12688, SciFact 85 and 58; on the other 196 controls Opus said `entailed`) and 18 on exam rows (14 of them SciFact), of which 8 are expert not-entailed rows counted as caught and 10 are false alarms. With the refusals dropped from the exam, catch is 379 of 405 (0.936, Wilson lower 0.908); counted as passes, 379 of 413 (0.918, lower 0.887). A panel flag fires when either judge flags, so the panel's control flags are at least Opus's once GLM replies on those rows. Under the frozen rules the panel is not qualified and `require_qualified` refuses every Gate B run (`unqualified`); this is a result, not a bug.
  - Decision (user, 2026-12-10): close the run as stopped and keep both logs. The user also asked for a rule change: a provider refusal should not disqualify a judge, the user names who reviews, and a named model may review without a passing exam. Not made here: the thresholds and the qualification rule are frozen in `protocol_spec.v2.json` and hashed into the v2 manifest, and the change comes after the user has read these rows, so it is a new protocol version (v3) with its own review, recorded as a post-hoc change (roadmap §9.5).
- **013r (branch `feat/013r-gate-b-v3`, stacked on `feat/013q-qualification-run` at `8a6e360`).** v3 frozen on 2026-12-10: `protocol_manifest.v3.json` (manifest hash `09d0819318b424d83aac8400fa2a9bfd921a249367607efdc3fa5202ea5d94a3`), `answer_key.v3.json` (sha256 `a117b333475598aab656b182e94da5692ed7942e2e6f3f9d27c49c320417cc71`), `protocol_spec.v3.json`. Code: `gate_b_protocol.py` (v3 shape, `SUPPORTED_VERSIONS` (1, 2, 3), the predecessor check names its own version and expects no new case in v3), `gate_b_freeze.py` (version checks `== 2` to `>= 2`), `gate_b_judge.py` (`JudgeRefused`, `_stop_if_refused`, `_require_waived`, `check_rubric` without a label map when the spec has none). No v1 or v2 frozen file, prompt or `services/stage1/data` entry changed. The v3 masked ids differ from v2's (the id includes the protocol version); nothing uses them yet. `qualify` and `pilot` still read the v2 spec.

## Test Notes

- **013p:** 155 test functions, 242 cases (`tests/test_gate_b_protocol.py` 97, `test_gate_b_freeze.py` 41, `test_gate_b_frozen.py` 17), over a hand-built small world (`tests/gate_b_world.py`). Every contract failure case is a test. Each stored-side break recomputes the counts, reviewer time and hashes, so only the rule it names can trip.
  - Gates at `71863c1` (after the rebase): `ruff check` clean; `pytest` 837 passed, 1 skipped; `benchmark_audit` 0 violations; `gate_b_freeze verify --rebuild` gives the same manifest and answer key. The mask over all 10,377 real packets keeps all 224,863 term ids and `mask_leaks` finds nothing.
  - Demo (user sign-off 2026-12-09), on the frozen files with one edit each and hashes recomputed: a held-out dossier disease given rheumatoid arthritis's family id, and one held-out profile case moved to development, were `family_overlap` at the check and refused at load; `phenotype.hpoa` dated 2026-12-10 was `post_cutoff`, at the check and through `require_inputs` (the cutoff day accepted, an undated file `first_available_missing`); held-out answers were refused for purpose `development`; reviewer time 8,250 minutes (137.5 hours).
- **Not covered (013p):** `fetch` against the network (run once by hand, not in a test); `verify --rebuild` (needs the raw downloads and the pinned data, so it is a command, not a test); whether other seeds would give a similar split; the metrics themselves (013a builds them; the review's recall numbers come from an exact-id matcher, not the Resnik baseline).
- **013q:** 173 test functions, 300 cases, in new files: `tests/test_gate_b_v2.py` 53 functions (protocol and freeze v2 over the small world, extended in `tests/gate_b_world.py`), `test_gate_b_judge.py` 110 (fake transport and injected sleep; no test calls a provider), `test_gate_b_frozen_v2.py` 10 (the frozen v2 files against the contract's numbers; skipped without them). Every contract failure case is a test; the real-file draw and 280- and 2,400-call CLI runs skip without the MedFact parquet.
  - Gates after the last code change (`a00d27c`, then `b858df1` added the frozen files and their test): `ruff check` clean; `pytest` 1,137 passed, 1 skipped; `benchmark_audit` 0 violations; `verify --version 1 --rebuild` and `verify --version 2 --rebuild` give the same manifests and answer keys.
  - Demo (2026-12-09), with the real `.env` panel and frozen v2: manifest `f8a81e4a…`, 40 held-out dossier diseases, `promote_permitted` false, 6,670 calls; generator `openai` allowed, generator `glm` refused `judge_family: judge_2 (glm-5.3)`; no record and the pilot-2 record both refused `unqualified`; pilot 2's report as above. The qualification report is not part of it (deferred).
- **Not covered (013q):** qualification itself (2,400 calls, deferred); the calibration pilot and every held-out call (no dossier exists yet, 010 to 012); prompt injection through claim text; behaviour under a real 429 or outage (only faked); total run time (no wall-clock cap; worst case 2,400 × 2 × 300 s).
- **013r:** 41 test functions in new files (`tests/test_gate_b_v3.py` 21, `test_gate_b_judge_v3.py` 20; 48 cases), on the small world in `tests/gate_b_world.py`; `test_load_version_3_is_refused` became version 4. Gates after the last edit: `ruff check` clean; the eight gate_b test files 587 passed, 3 skipped (MedFact parquet needed); `verify --version 1`, `2` and `3 --rebuild` pass, the rebuild giving the same manifest and answer key. Demo (2026-12-10, fake transport, no provider call): `require_qualified` accepts Opus 5.5 as judge and reviewer, refuses a Sonnet reviewer `not_waived`; a glm generator allowed; a refusal reply raises "Refused by the judge model" with the call kept, and the same reply under v2 stays `cannot_tell`.
- **Not covered (013r):** a real refusal rate on dossier claims (no dossier exists yet); a real held-out run; a stopped run's recovery (no resume); `gate_outcome(panel_qualified=False)` still returns `insufficient_evidence` and is unreachable under v3.

## Review Notes

### 013p review pass 1 (2026-12-09, uncommitted working tree, 2 Fable 5.2 reviewers)

Correctness; science and leakage. Both rebuilt the manifest and the answer key from the raw files, the science reviewer with scripts of its own: same bytes, same 35 drawn diseases, nothing shared across partitions by cohort, OMIM id, PMID, label or gene. Every code fix has a test. The Must fix on the Gate A rules touched leakage but changed no frozen byte, and `ponytail-review` ran on the final diff before `71863c1` (it added item 9), so there was no second pass.

Fixed in 013p:
1. Must, fixed `[kind: vacuous-check]`: with `gate_a.evaluation_mondo_ids` or `evaluation_family_ids` emptied and the hash recomputed, both Gate A rules passed, and a world with no Gate A evaluation disease froze clean. An empty list is now a violation.
2. Should, fixed `[kind: missing-assert]`: 7 of the 20 development diseases loaded clean as held-out, and no rule read `gate_a.development_mondo_ids`, `gate_a.files` or the draw sizes. New code `gate_a_development`; `input_pin` and `counts` extended.
3. Should, fixed `[kind: missing-assert]`: `family_overlap` trusted the family ids the freeze wrote. A case moved under a new family id loaded clean with its disease in two partitions. The answer key's diagnosis and cohort are now a second path.
4. Should, fixed `[kind: missing-test]`: the answer-key rules and eleven other read-side rules could each be deleted with every test green; the case-cap test passed through the answer rule.
5. Should, fixed `[kind: contract-drift]`: the mask copied `onset` and `timeAtLastEncounter` whole (2,759 term labels and any made-up key passed; no diagnosis leaked). It now copies named leaves only.
6. Should, fixed `[kind: aliasing]`: `cases` and `answers` returned the loader's own rows, so a caller's edit moved a held-out row into development for later callers. They return copies.
7. Should, fixed in the contract `[kind: claim-overreach]`: `related_to_selected: 95` includes 56 diseases related only to an accepted disease that was never drawn. The contract now says "accepted, drawn or not"; the code and the frozen count stand.
8. Nice, fixed `[kind: contract-drift]`: the contract said PrimeKG's 2023 file date bounds its availability (the spec uses the download date, 2026-10-07), that held-out diseases "are less often Mendelian" (not measured), and that 18 PMIDs "span two cohorts" (16 span two, one three, one four). `already_frozen` was unlisted. A stored input needed only its name; it must now equal the rules' input.
9. Should, fixed `[kind: contract-drift]` (own review): a kept field took any string, so `type.id: "OMIM:154700"` or a free-text `sex` passed the mask. Kept values must now have their form (`HP:` + seven digits, an ISO 8601 duration, one of four sexes); every value in the release fits.
10. Nice, fixed `[kind: lean]`: `fetch` wrote a second `.gitignore`; `_verify` re-implemented the reader; `__all__` was partial.

Not fixed, on the roadmap (§9.5): `write_freeze` can leave a manifest without its key `[kind: partial-write]`; `verify --rebuild` prints whole case lists on one difference `[kind: unreadable-output]`.

Rules of frozen v1 that the science review found wanting. They cannot change without a new hash, so they are inputs to v2 (013q; roadmap §9.5), with the user's answers of 2026-12-09:
11. `[kind: contamination-rule]` P1 has two readings and no rule for which decides: 946 of 1,077 held-out profile cases are cited by the annotation file. v2: the uncited reading decides (131 cases, 57 families).
12. `[kind: metric-undefined]` D2 is 0/0 for a case with no reference contradiction, with 30 families against a floor of 30. v2: such a case is left out, counted and reported; 10 held-out diseases are appended.
13. `[kind: outcome-precedence]` the four outcomes overlap (30 bad claims of 150 is both `reject` and `insufficient_evidence`). v2: a Wilson lower bound above 0.10 is `reject` at any sample size.
14. `[kind: artifact-signal]` absent findings act as a positive signal (exact-id Recall@10 on uncited held-out cases 0.153, and 0.351 when absent findings count as matches). v2: a reading without them is reported.
15. `[kind: metric-undefined]` P2 has no family rule, and 8 held-out families have a disease the answer key cannot name. v2: any confident substitution in a family is an error; the key lists every diagnosis.
16. `[kind: id-mix]` the annotation universe mixes OMIM with ORPHA and DECIPHER, and does not say whether NOT and 0/n rows count.
17. `[kind: missingness-wording]` three contamination rows are missing (numbered sibling diseases across partitions, three-step dossier neighbours, an annotation file newer than the cases); "opaque" ids can be recomputed from the public zip.
18. `[kind: claim-overreach]` "at least one known drug" is a flag on the PrimeKG group (2 of 30 held-out diseases have none of their own); the 8,250 minutes have no line for the D1 claim audit.

`judge_budget` in 013q, checked at the user's request: it covers D1, P3 and the D2 reference as items × 2 judges, but not the qualification run (2,000 calls) or the D2 reviewer (60 calls), and D1's claim count has no cap. At N = 30: 3,560 to 6,660 calls; about $80 to $260 at the list prices of 2026-12-09, from assumed token sizes (no dossier exists to measure).

### 013q review pass 1 (2026-12-09, uncommitted working tree before `0699324`, 2 Fable 5.2 reviewers)

Correctness; science and leakage. Both rebuilt the v2 freeze in memory from the raw files, ran the paid path end to end with a fake transport, and deleted each rule alone to find rules no test held. Every code fix has a test. Spec questions went to the user and were answered in `0c283d7`.

Fixed in 013q:
1. Must `[kind: pair-check-missing]`: the predecessor was never checked against `supersedes.manifest_hash`, so a v1 case moved in both files passed. Now pinned by stored and recomputed hash.
2. Must `[kind: data-loss]` (both reviewers): paid replies lived in memory until the run ended; a cut-off body, a drift at call 1,900, a missing folder or key lost every paid call. Each call now goes to `<out>.calls.jsonl` (exclusive create, flushed) before the next; keys are checked before the first call; `RequestException` is a transport error.
3. Must `[kind: retry-policy]`: a 429 was retried after 4 µs and 401 to 404 were stored as `cannot_tell`. Spec wait, stop rules and no-reply limit (user).
4. Must `[kind: correction-bias]`: transport failures counted as flags pushed the corrected rate toward pass. No-reply rows now leave the matrices; more than 10 unqualify. (The correction itself was later dropped.)
5. Should `[kind: pair-check-missing]` (both): `require_qualified` trusted the stored verdict, checked models one at a time and took a pilot record. It now needs one non-pilot record for the whole panel and recomputes the verdict.
6. Should `[kind: pair-check-missing]`: `family_diagnosis_ids` cut to one diagnosis per case passed. It must agree within a family.
7. Should `[kind: missing-test]` (both): about 40 rules, the paid CLI path and both halves of the bootstrap survived deletion. Tests added; the CLI takes a transport and env.
8. Should `[kind: frozen-count]` (both): numbered siblings ignored Roman numerals (68 frozen against 78).
9. Should `[kind: benchmark-duplicates]`: 2 pilot items repeated exam items and 29 exam rows had a twin labelled the other way. Dedupe by claim and source; pairs labelled both ways dropped whole (spec, user).
10. Should `[kind: spec-code-mismatch]`: the draw keyed on `<dataset>:<index>`, the spec on the row index (309 of 1,000 rows agreed).
11. Should `[kind: claim-overreach]`: v2 would have frozen v1's "known drug" sentence again. New spec row `dossier_no_known_drug`.
12. Nice `[kind: provider-shape]`: Z.ai `network_error` not retried; whole-float token counts refused. `[kind: default-option]` and `[kind: implicit-option]`: Anthropic thinking and Z.ai sampling left to defaults; thinking is now sent and every request body stored. `[kind: assert-on-outside-data]` and `[kind: unhandled-case]`: a weak panel crashed the correction (moot after it was dropped). `[kind: edge]`: naive timestamps. `[kind: missing-value]`: kappa 1.0 for 0/0, now None. `[kind: missing-assert]`: `gate_outcome` passed NaN. `[kind: pair-check-missing]`: the cited and sibling counts are recounted on load. `[kind: frozen-wording]`: one spec note read as an instruction.

After the first paid pilot (user, 2026-12-09), `[kind: benchmark-label-mismatch]`: MedFact's SUPPORT is looser than our `entailed` (Implementation Notes), so false alarm moved to verbatim controls and the Rogan–Gladen correction was dropped before the freeze. Round 3 (own review of `a00d27c`), `[kind: frozen-wording]`: the control rule "does not end in `al.`" also refused "normal."; it now compares the last word.

Not fixed, on the roadmap (§9.5): the qualification run itself (deferred by the user); no wall-clock cap on a judge run; `anthropic-version` is `2023-06-01` (current `2026-10-21`, both valid).

### 013r review pass 1 (2026-12-10, uncommitted working tree, 1 reviewer reported as Sonnet 5.5)

Rebuilt v3, ran v1, v2 and v3 `verify` and the eight gate_b test files, diffed the v3 spec against v2 path by path, and checked the waiver evidence hashes. Fixed: `[kind: frozen-wording]` the MedFact input note and the status line said v3 kept v2's qualification and thresholds; `[kind: pair-check-missing]` the reviewer's model was not tied to the waiver (now every model role is checked); `[kind: vacuous-check]` two tests only echoed the spec (replaced by one that hashes the evidence files and one for a refusal on the retry). Must fix, decided by the user: a run stops at its first refusal and cannot resume, kept as it is. Nice to have, not changed: the waiver matches role, api id and effort without the provider.

## Completion Learnings

- 013p: The science review ran after the freeze, so its eight rule findings could only become v2. Before hashing a protocol, work each metric through its edge cases on paper (0/0, several cases in one family, two outcomes that both apply) and have the science reviewer read the rules, not only the output.
- 013p: An allowlist mask copies leaves and checks each value's form. Copying an allowed key's subtree whole let labels and made-up keys through, and an allowed field still took any string.
- 013p: A freeze that is rebuilt byte for byte by a second script (the reviewer's own) is the strongest check the slice had; `verify --rebuild` keeps it as a command.
- Promoted: missing-test → tigerstyle §4 item 5 (recurred a fourth time, with the rule already in force: the reviewer found the gaps only by deleting each rule alone and rerunning the tests, which is now the review step). claim-overreach → tigerstyle §8, "Frozen text says what was counted" (recurred: 007b's fixture claim; 013p's `related_to_selected` and known-drug scope).
- 013p, not promoted: missing-assert, contract-drift, id-mix and missingness-wording recurred but are already promoted (§4.4, §4.3, §8), and each instance is locked by a test, contract text or a v2 item; vacuous-check, aliasing, contamination-rule, metric-undefined, outcome-precedence and artifact-signal are first occurrences, locked by tests or carried to 013q; partial-write and unreadable-output are on the roadmap; lean is taste.
- 013q: The first paid pilot (200 calls, $0.91) changed the science, not the prompt: MedFact's SUPPORT is looser than our rubric, so a false-alarm gate and a correction built on it would have mis-scored every Gate B rate. Before tying a gate to a public benchmark's labels, run a small paid pilot and read the flagged rows by hand.
- 013q: A paid batch writes each reply to an exclusive-create log before the next call and checks every key before the first. Both reviewers found the in-memory record independently by injecting one fault late in a fake run.
- 013q: A stored verdict is not evidence: `require_qualified` recomputes it from the record's own counts and refuses pilot records. Size a gate against its threshold first: 40 controls with no flag cannot reach an upper bound of 0.05 (73 can).
- 013q, not promoted: pair-check-missing, spec-code-mismatch, frozen-count, frozen-wording, default-option and implicit-option, missing-test and missing-assert recurred but are already promoted (tigerstyle §4 items 4 and 5, §7, §8, the §12 checks, which is how the reviewers found them); data-loss, retry-policy, correction-bias, benchmark-duplicates, benchmark-label-mismatch, provider-shape, assert-on-outside-data, unhandled-case, missing-value and edge are first occurrences, each locked by a test or by the spec.
- 013q qualification run: A provider's out-of-balance reply (Z.ai 429, code 1113) is retried and counted as a transport failure, and the stored call keeps no error text. Check the account balance before a paid batch, and record the error body of a failed call in the next protocol version; the run cost one stop, one replay and one probe to find it.
- 013q qualification run: A run with no resume leaves a half-paid log that the frozen tool cannot complete. Add resume-from-log (replaying stored replies) to `gate_b_judge.py` as its own reviewed change before the next paid run of this size.
- 013q qualification run: Controls share the exam's seeded order, so a run that stops early holds only a fraction of them (21 of 200 at 594 items) and cannot be read against the control gate. A partial run is evidence of cost and logs, not of qualification.
- 013q qualification run: The spec did not say how a provider safety refusal counts. It counted as a flag, and 4 `bio` refusals in 200 controls (a 1.8% refusal rate over the run) failed Opus 5.5 by 0.0003 after $9 of calls. A gate with a limit of 3 in 200 needs the refusal rate and its treatment settled before the draw, not after.
- 013r: A rule that raises on a provider refusal ends a run at its first refusal. With a 1.8% refusal rate and no resume, a run of hundreds of calls cannot finish. Settle skip, record or resume together with the stop rule before the freeze; the user kept the stop.
- 013r: v3 switches on the presence of spec keys (`calls.refused`, `qualification_waiver`) while v2 stays byte-identical. After changing a rule, grep the frozen text for the old rule's words before the freeze: the reviewer found two spec texts the change left false.
