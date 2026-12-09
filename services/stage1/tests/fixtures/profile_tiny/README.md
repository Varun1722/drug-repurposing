# 007c hand-built world

Hand-built inputs for `stage1.profile_match` and their hand-computed results (slice 007, 007c
contract, failure case 1). Written for this repo; the four organ-system and root term names are
HPO's own (HPO licence: unaltered, version v2026-09-01), every other term, disease and drug is
made up.

- `hp.json`: 16 HPO classes, 1 deprecated class, 1 non-HPO class and 1 property (ignored).
- `phenotype.hpoa`: 15 rows; 10 in the universe (4 OMIM diseases), 5 dropped: 1 `not_omim`,
  2 `not_aspect_p`, 1 `not_qualifier`, 1 `zero_frequency`. OMIM:100001 has two rows for
  HP:0100002; the first in file order (PMID:9000001) is its evidence row.
- `view*.json`: masked views (013p's view shape). `view.json` has 2 observed, 1 absent and 4
  unmatched features; the variants drop the absent finding (`absent_unassessed`), add an absent
  copy of an observed term (`conflict`), keep only the first feature (`single`) or keep no matched
  observed feature (`abstain`).
- `extras.json`: Every Cure disease-list rows for `map_omim`, 007d treatment-overlap results for
  `card_extras` (one with 22 controls, one with none; extra keys such as `rows` and `drug_curie`
  must not be copied) and the family withheld in `expected.family_withheld.json`.

Each `expected.<name>.json` is `compare(view, ontology, universe, cards_max=…)` with every card
updated by `card_extras(omim_id, mapping=map_omim(rows), donors=donors)`, written as
`json.dumps(sort_keys=True, indent=2, ensure_ascii=False) + "\n"`:

| file | view | cards_max | universe |
|---|---|---|---|
| `expected.universe_full.json` | `view.json` | 10 | full |
| `expected.cards_max_2.json` | `view.json` | 2 | full |
| `expected.family_withheld.json` | `view.json` | 10 | `withhold(universe, withheld_family)` |
| `expected.absent_unassessed.json` | `view.absent_unassessed.json` | 10 | full |
| `expected.conflict.json` | `view.conflict.json` | 10 | full |
| `expected.single.json` | `view.single.json` | 10 | full |
| `expected.abstain.json` | `view.abstain.json` | 10 | full |

Hand computation (N = 4): IC(HP:0100002) = IC(HP:0100001) = IC(HP:0100011) = IC(HP:0100012) =
IC(HP:0100021) = IC(HP:0000152) = ln 2; IC(HP:0100003) = ln 4; IC(HP:0000924) = ln 4/3;
IC(HP:0000707) = IC(HP:0000118) = 0. OMIM:100002 scores ½((ln 4/3 + ln 2)/2 + (ln 4/3 + ln 2 + 0)/3)
= 0.408678855; OMIM:100001, 100003 and 100004 tie at ½ ln 2 = 0.346573590 (span 2–4). With
OMIM:100001 and 100004 withheld (N = 2), OMIM:100002 scores 5/12 ln 2 = 0.288811325 and
OMIM:100003 scores 0.
