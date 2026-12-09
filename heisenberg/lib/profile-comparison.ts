// 007c: one masked public profile compared with the diseases of the pinned HPO annotation universe
// (docs/rolling-wave/heisenberg/slices/007-evidence-records.md, 007c). Python writes the recorded
// comparison (services/stage1/src/stage1/profile_record.py, wire v1); this file parses it with strict
// schemas, re-checks the rules a schema cannot state, and turns a researcher's choice into a typed
// decision. The wire names are snake_case and unrenamed, as Python writes them.
//
// The matcher never names an identity: only `confirm_identity` does, and only that choice uses the
// existing name path (`nameRequest`). An analogue keeps the profile id; it may lend drugs, never a
// diagnosis or a model score.

import { z } from "zod/v4"
import { assert } from "./assert"
import type { CandidatesRequest } from "./candidate-service"

/** Gate B's borrowed-drug slots per decision. */
export const PROFILE_BORROWED_MAX = 5
const DONOR_DRUGS_MAX = 20

// The settings the contract fixes; any other value is a different matcher.
export const PROFILE_SETTINGS = {
  similarity: "resnik_bma_symmetric_observed_only",
  ic_basis: "annotation_universe_diseases",
  mica_tie_break: "more_ancestors_then_lowest_id",
  score_decimals: 9,
  tie_break: "score_desc_then_omim_id_asc",
  identity_rule: "never_named_by_matcher",
  cards_max: 10,
  features_max: 300,
  donor_drugs_max: DONOR_DRUGS_MAX,
  borrowed_max: PROFILE_BORROWED_MAX,
} as const

// ---------- wire v1 types ----------

export interface TimeElement {
  age?: { iso8601duration: string }
  gestationalAge?: { weeks?: number; days?: number }
  ontologyClass?: { id: string }
}

export interface Finding {
  label: "observed"
  /** Index into the masked view's phenotypicFeatures. */
  index: number
  hpo_id: string
  term: string
  excluded: boolean
  ic: number
  onset?: TimeElement
}

export interface Annotation {
  label: "curated"
  source: "hpo_annotations"
  database_id: string
  disease_name: string
  hpo_id: string
  term: string
  reference: string
  evidence: string
  frequency: string
  onset: string
}

export interface Mica {
  label: "computed"
  hpo_id: string
  term: string
  ic: number
}

export type Mismatch =
  | { kind: "contradiction"; finding: Finding; annotation: Annotation }
  | { kind: "unexplained"; finding: Finding; annotation: Annotation; mica: Mica }
  | { kind: "none"; reason: "every_observed_finding_matched_exactly" }

export type Discriminator =
  | { kind: "unassessed"; annotation: Annotation; ic: number; n_other_cards_with: number }
  | { kind: "none"; reason: "every_annotated_finding_assessed" }

export type MappingStatus = "one" | "none" | "many"
export type DonorStatus = "known" | "no_known_drug" | "no_mapping" | "ambiguous_mapping"

export interface DonorDrug {
  drug_ec_id: string
  drug_name: string
  known_for_mondo_ids: string[]
}

export interface DonorGroup {
  group_id: string
  basis: "primekg_node" | "mondo_id"
  member_mondo_ids: string[]
}

export interface ProfileCard {
  rank: number
  rank_lo: number
  rank_hi: number
  disease: { label: "curated"; omim_id: string; name: string }
  mapping: { label: "curated"; status: MappingStatus; mondo: { mondo_id: string; name: string }[] }
  resemblance: { label: "computed"; score: number; profile_to_disease: number; disease_to_profile: number }
  shared: { finding: Finding; annotation: Annotation; mica: Mica }
  mismatch: Mismatch
  discriminator: Discriminator
  donor_drugs: {
    label: "curated"
    status: DonorStatus
    group: DonorGroup | null
    n_total: number
    drugs: DonorDrug[]
  }
}

export interface ReportedVariant {
  gene_symbol: string
  hgnc_id: string
  expressions: { syntax: string; value: string }[]
  allelic_state: { id: string; label: string } | null
  acmg_class: string | null
  interpretation_status: string | null
}

export type ProfileMode = "universe_full" | "family_withheld"
export type UnmatchedReason = "no_term_id" | "not_in_ontology" | "obsolete" | "not_phenotypic_abnormality"
type Settings = { -readonly [K in keyof typeof PROFILE_SETTINGS]: (typeof PROFILE_SETTINGS)[K] extends number ? number : string }

export interface ProfileComparison {
  schema_version: 1
  kind: "profile_comparison"
  mode: ProfileMode
  profile: {
    profile_id: string
    protocol: { id: string; version: number; manifest_hash: string }
    partition: "development"
    subject: { sex?: "UNKNOWN_SEX" | "FEMALE" | "MALE" | "OTHER_SEX"; timeAtLastEncounter?: TimeElement }
    findings: Finding[]
    unmatched: { index: number; hpo_id: string | null; excluded: boolean; reason: UnmatchedReason }[]
    conflicts: { observed_index: number; absent_index: number }[]
    not_assessed_systems: { hpo_id: string; term: string }[]
  }
  reported_genetics: { label: "reported"; used_in_rank: false; variants: ReportedVariant[] }
  universe: {
    n_diseases: number
    n_rows: number
    n_withheld: number
    dropped_rows: { not_omim: number; not_aspect_p: number; not_qualifier: number; zero_frequency: number }
  }
  pins: {
    inputs: {
      name: string
      version: string
      pin: { kind: "sha256" | "revision"; value: string }
      first_available: string
      licence: string
    }[]
    matcher: { path: string; sha256: string }[]
  }
  settings: Settings
  outcome: "analogues" | "abstain"
  abstain_reason: "no_matched_observed_finding" | null
  n_ranked: number
  cards: ProfileCard[]
  licences: { source: string; licence: string; notice: string }[]
}

// ---------- schemas (strict: no key the wire does not name, so no score can ride along) ----------

const count = z.number().int().nonnegative()
const position = z.number().int().positive()
const finite = z.number() // zod v4 refuses NaN and ±Infinity
const HpoId = z.string().regex(/^HP:\d{7}$/)
const OmimId = z.string().regex(/^OMIM:\d{6}$/)
const MondoId = z.string().regex(/^MONDO:\d{7}$/)
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/)

const TimeElementSchema = z.strictObject({
  age: z.strictObject({ iso8601duration: z.string() }).optional(),
  gestationalAge: z.strictObject({ weeks: count.optional(), days: count.optional() }).optional(),
  ontologyClass: z.strictObject({ id: HpoId }).optional(),
}) satisfies z.ZodType<TimeElement>

const FindingSchema = z.strictObject({
  label: z.literal("observed"),
  index: count,
  hpo_id: HpoId,
  term: z.string(),
  excluded: z.boolean(),
  ic: finite,
  onset: TimeElementSchema.optional(),
}) satisfies z.ZodType<Finding>

const AnnotationSchema = z.strictObject({
  label: z.literal("curated"),
  source: z.literal("hpo_annotations"),
  database_id: OmimId,
  disease_name: z.string(),
  hpo_id: HpoId,
  term: z.string(),
  reference: z.string(),
  evidence: z.string(),
  frequency: z.string(),
  onset: z.string(),
}) satisfies z.ZodType<Annotation>

const MicaSchema = z.strictObject({
  label: z.literal("computed"),
  hpo_id: HpoId,
  term: z.string(),
  ic: finite,
}) satisfies z.ZodType<Mica>

const MismatchSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("contradiction"), finding: FindingSchema, annotation: AnnotationSchema }),
  z.strictObject({
    kind: z.literal("unexplained"),
    finding: FindingSchema,
    annotation: AnnotationSchema,
    mica: MicaSchema,
  }),
  z.strictObject({ kind: z.literal("none"), reason: z.literal("every_observed_finding_matched_exactly") }),
]) satisfies z.ZodType<Mismatch>

const DiscriminatorSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("unassessed"),
    annotation: AnnotationSchema,
    ic: finite,
    n_other_cards_with: count,
  }),
  z.strictObject({ kind: z.literal("none"), reason: z.literal("every_annotated_finding_assessed") }),
]) satisfies z.ZodType<Discriminator>

const DonorDrugsSchema = z.strictObject({
  label: z.literal("curated"),
  status: z.enum(["known", "no_known_drug", "no_mapping", "ambiguous_mapping"]),
  group: z
    .strictObject({
      group_id: z.string().min(1),
      basis: z.enum(["primekg_node", "mondo_id"]),
      member_mondo_ids: z.array(MondoId).min(1),
    })
    .nullable(),
  n_total: count,
  drugs: z.array(
    z.strictObject({ drug_ec_id: z.string().min(1), drug_name: z.string(), known_for_mondo_ids: z.array(MondoId) })
  ),
}) satisfies z.ZodType<ProfileCard["donor_drugs"]>

const CardSchema = z.strictObject({
  rank: position,
  rank_lo: position,
  rank_hi: position,
  disease: z.strictObject({ label: z.literal("curated"), omim_id: OmimId, name: z.string().min(1) }),
  mapping: z.strictObject({
    label: z.literal("curated"),
    status: z.enum(["one", "none", "many"]),
    mondo: z.array(z.strictObject({ mondo_id: MondoId, name: z.string() })),
  }),
  resemblance: z.strictObject({
    label: z.literal("computed"),
    score: finite,
    profile_to_disease: finite,
    disease_to_profile: finite,
  }),
  shared: z.strictObject({ finding: FindingSchema, annotation: AnnotationSchema, mica: MicaSchema }),
  mismatch: MismatchSchema,
  discriminator: DiscriminatorSchema,
  donor_drugs: DonorDrugsSchema,
}) satisfies z.ZodType<ProfileCard>

const ProfileSchema = z.strictObject({
  profile_id: z.string().regex(/^[0-9a-f]{16}$/),
  protocol: z.strictObject({ id: z.string().min(1), version: position, manifest_hash: sha256Hex }),
  partition: z.literal("development"),
  subject: z.strictObject({
    sex: z.enum(["UNKNOWN_SEX", "FEMALE", "MALE", "OTHER_SEX"]).optional(),
    timeAtLastEncounter: TimeElementSchema.optional(),
  }),
  findings: z.array(FindingSchema),
  unmatched: z.array(
    z.strictObject({
      index: count,
      hpo_id: HpoId.nullable(),
      excluded: z.boolean(),
      reason: z.enum(["no_term_id", "not_in_ontology", "obsolete", "not_phenotypic_abnormality"]),
    })
  ),
  conflicts: z.array(z.strictObject({ observed_index: count, absent_index: count })),
  not_assessed_systems: z.array(z.strictObject({ hpo_id: HpoId, term: z.string() })),
}) satisfies z.ZodType<ProfileComparison["profile"]>

const ReportedGeneticsSchema = z.strictObject({
  label: z.literal("reported"),
  used_in_rank: z.literal(false),
  variants: z.array(
    z.strictObject({
      gene_symbol: z.string(),
      hgnc_id: z.string(),
      expressions: z.array(z.strictObject({ syntax: z.string(), value: z.string() })),
      allelic_state: z.strictObject({ id: z.string(), label: z.string() }).nullable(),
      acmg_class: z.string().nullable(),
      interpretation_status: z.string().nullable(),
    })
  ),
}) satisfies z.ZodType<ProfileComparison["reported_genetics"]>

const PinsSchema = z.strictObject({
  inputs: z.array(
    z.strictObject({
      name: z.string().min(1),
      version: z.string(),
      pin: z.strictObject({ kind: z.enum(["sha256", "revision"]), value: z.string().min(1) }),
      first_available: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      licence: z.string(),
    })
  ),
  matcher: z.array(z.strictObject({ path: z.string().min(1), sha256: sha256Hex })),
}) satisfies z.ZodType<ProfileComparison["pins"]>

// Types only: the values are re-checked against PROFILE_SETTINGS, so a wrong value is a `settings` break.
const SettingsSchema = z.strictObject({
  similarity: z.string(),
  ic_basis: z.string(),
  mica_tie_break: z.string(),
  score_decimals: z.number(),
  tie_break: z.string(),
  identity_rule: z.string(),
  cards_max: z.number(),
  features_max: z.number(),
  donor_drugs_max: z.number(),
  borrowed_max: z.number(),
}) satisfies z.ZodType<Settings>

const ProfileComparisonSchema = z.strictObject({
  schema_version: z.literal(1),
  kind: z.literal("profile_comparison"),
  mode: z.enum(["universe_full", "family_withheld"]),
  profile: ProfileSchema,
  reported_genetics: ReportedGeneticsSchema,
  universe: z.strictObject({
    n_diseases: count,
    n_rows: count,
    n_withheld: count,
    dropped_rows: z.strictObject({ not_omim: count, not_aspect_p: count, not_qualifier: count, zero_frequency: count }),
  }),
  pins: PinsSchema,
  settings: SettingsSchema,
  outcome: z.enum(["analogues", "abstain"]),
  abstain_reason: z.literal("no_matched_observed_finding").nullable(),
  n_ranked: count,
  cards: z.array(CardSchema),
  licences: z.array(z.strictObject({ source: z.string(), licence: z.string(), notice: z.string() })).min(1),
}) satisfies z.ZodType<ProfileComparison>

// ---------- parse and re-check ----------

export type ProfileComparisonRule =
  | "schema"
  | "rank_order"
  | "rank_span"
  | "finding_index"
  | "finding_kind"
  | "annotation_disease"
  | "mapping_status"
  | "donor_status"
  | "outcome"
  | "settings"

/** A recorded comparison that breaks the wire contract. */
export class ProfileComparisonError extends Error {
  name = "ProfileComparisonError"
  readonly rule: ProfileComparisonRule
  constructor(rule: ProfileComparisonRule, detail: string) {
    super(`bad_fixture: ${rule}: ${detail}`)
    this.rule = rule
  }
}

function formatPath(path: readonly PropertyKey[]): string {
  return path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")
}

function checkSettings(settings: Settings): void {
  for (const [key, value] of Object.entries(PROFILE_SETTINGS)) {
    const got = settings[key as keyof Settings]
    if (got !== value) throw new ProfileComparisonError("settings", `${key} is ${String(got)}, not ${value}`)
  }
}

function checkOutcome(comparison: ProfileComparison): void {
  const { outcome, abstain_reason: reason, cards } = comparison
  if (outcome === "abstain") {
    if (cards.length > 0) throw new ProfileComparisonError("outcome", `abstain with ${cards.length} cards`)
    if (reason !== "no_matched_observed_finding") throw new ProfileComparisonError("outcome", "abstain without its reason")
  } else {
    if (cards.length === 0) throw new ProfileComparisonError("outcome", "analogues with no card")
    if (reason !== null) throw new ProfileComparisonError("outcome", `analogues with reason ${reason}`)
  }
}

function checkOrder(cards: ProfileCard[]): void {
  cards.forEach((card, i) => {
    if (card.rank !== i + 1) throw new ProfileComparisonError("rank_order", `card ${i} has rank ${card.rank}`)
    const before = cards[i - 1]
    if (before === undefined) return
    const { score } = card.resemblance
    const prior = before.resemblance.score
    if (score > prior || (score === prior && card.disease.omim_id <= before.disease.omim_id)) {
      throw new ProfileComparisonError("rank_order", `rank ${card.rank} is not after rank ${before.rank}`)
    }
  })
}

function checkSpans(cards: ProfileCard[]): void {
  cards.forEach((card, i) => {
    if (!(card.rank_lo <= card.rank && card.rank <= card.rank_hi)) {
      throw new ProfileComparisonError("rank_span", `rank ${card.rank} outside ${card.rank_lo}-${card.rank_hi}`)
    }
    for (const other of cards.slice(0, i)) {
      const sameScore = other.resemblance.score === card.resemblance.score
      const sameSpan = other.rank_lo === card.rank_lo && other.rank_hi === card.rank_hi
      if (sameScore !== sameSpan) {
        throw new ProfileComparisonError("rank_span", `ranks ${other.rank} and ${card.rank}`)
      }
    }
  })
}

/** (expected polarity, finding) of each card finding: shared and unexplained observed, a contradiction absent. */
function cardFindings(card: ProfileCard): { absent: boolean; finding: Finding }[] {
  const out = [{ absent: false, finding: card.shared.finding }]
  if (card.mismatch.kind !== "none") out.push({ absent: card.mismatch.kind === "contradiction", finding: card.mismatch.finding })
  return out
}

function cardAnnotations(card: ProfileCard): Annotation[] {
  const out = [card.shared.annotation]
  if (card.mismatch.kind !== "none") out.push(card.mismatch.annotation)
  if (card.discriminator.kind !== "none") out.push(card.discriminator.annotation)
  return out
}

function checkFindings(card: ProfileCard, byIndex: Map<number, Finding>): void {
  for (const { absent, finding } of cardFindings(card)) {
    if (finding.excluded !== absent) {
      throw new ProfileComparisonError("finding_kind", `rank ${card.rank}: finding ${finding.index} is ${finding.excluded ? "absent" : "observed"}`)
    }
    const own = byIndex.get(finding.index)
    if (own === undefined || own.hpo_id !== finding.hpo_id || own.term !== finding.term || own.excluded !== finding.excluded) {
      throw new ProfileComparisonError("finding_index", `rank ${card.rank}: finding ${finding.index} is not the profile's`)
    }
  }
  for (const annotation of cardAnnotations(card)) {
    if (annotation.database_id !== card.disease.omim_id) {
      throw new ProfileComparisonError("annotation_disease", `rank ${card.rank} cites ${annotation.database_id}`)
    }
  }
}

const MAPPING_SIZE: Record<MappingStatus, (n: number) => boolean> = {
  one: (n) => n === 1,
  none: (n) => n === 0,
  many: (n) => n >= 2,
}

const DONOR_STATUS: Record<MappingStatus, readonly DonorStatus[]> = {
  one: ["known", "no_known_drug"],
  none: ["no_mapping"],
  many: ["ambiguous_mapping"],
}

function checkExtras(card: ProfileCard): void {
  const { mapping, donor_drugs: donor } = card
  if (!MAPPING_SIZE[mapping.status](mapping.mondo.length)) {
    throw new ProfileComparisonError("mapping_status", `rank ${card.rank}: ${mapping.status} with ${mapping.mondo.length} MONDO ids`)
  }
  const fail = (detail: string) => new ProfileComparisonError("donor_status", `rank ${card.rank}: ${detail}`)
  if (!DONOR_STATUS[mapping.status].includes(donor.status)) throw fail(`${donor.status} for mapping ${mapping.status}`)
  if ((donor.status === "known") !== donor.n_total > 0) throw fail(`${donor.status} with n_total ${donor.n_total}`)
  if ((donor.group !== null) !== (mapping.status === "one")) throw fail("group disagrees with the mapping")
  // Pair check with Python's check_cards: the donor group is the group of the card's own MONDO id.
  const mapped = mapping.status === "one" ? mapping.mondo[0]?.mondo_id : undefined
  if (mapped !== undefined && !donor.group?.member_mondo_ids.includes(mapped)) {
    throw fail(`group lacks the mapped ${mapped}`)
  }
  if (donor.drugs.length > Math.min(DONOR_DRUGS_MAX, donor.n_total)) throw fail(`${donor.drugs.length} drugs of ${donor.n_total}`)
}

/** Parse a recorded comparison (external data) and re-check every rule a schema cannot state. */
export function parseProfileComparison(value: unknown): ProfileComparison {
  const parsed = ProfileComparisonSchema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new ProfileComparisonError("schema", `${formatPath(issue?.path ?? [])}: ${issue?.message ?? "invalid"}`)
  }
  const comparison: ProfileComparison = parsed.data
  checkSettings(comparison.settings)
  checkOutcome(comparison)
  checkOrder(comparison.cards)
  checkSpans(comparison.cards)
  const byIndex = new Map(comparison.profile.findings.map((finding) => [finding.index, finding]))
  for (const card of comparison.cards) checkFindings(card, byIndex)
  for (const card of comparison.cards) checkExtras(card)
  return comparison
}

// ---------- decisions ----------

export type ProfileChoice =
  | { kind: "confirm_identity"; rank: number }
  | { kind: "use_as_analogue"; rank: number; borrow: string[] }
  | { kind: "none_fits" }

export interface BorrowedDrug {
  label: "borrowed"
  basis: "matrix_snapshot_known_positive"
  drug_ec_id: string
  drug_name: string
  known_for_mondo_ids: string[]
  donor_omim_id: string
}

export type ConfirmIdentityDecision = { kind: "confirm_identity"; profile_id: string; omim_id: string; mondo_id: string }

export type ProfileDecision =
  | ConfirmIdentityDecision
  | {
      kind: "use_as_analogue"
      profile_id: string
      donor: { omim_id: string; mondo_id: string | null; group_id: string | null }
      borrowed: BorrowedDrug[]
    }
  | { kind: "none_fits"; profile_id: string; borrowed: [] }

export type ProfileDecisionErrorKind = "no_such_card" | "mapping_not_one" | "not_borrowable" | "over_cap" | "duplicate"

/** A choice the comparison cannot support. */
export class ProfileDecisionError extends Error {
  name = "ProfileDecisionError"
  readonly kind: ProfileDecisionErrorKind
  constructor(kind: ProfileDecisionErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

function cardAt(comparison: ProfileComparison, rank: number): ProfileCard {
  const card = comparison.cards.find((c) => c.rank === rank)
  if (card === undefined) throw new ProfileDecisionError("no_such_card", `no card at rank ${rank}`)
  return card
}

function borrowFrom(card: ProfileCard, borrow: string[]): BorrowedDrug[] {
  if (borrow.length > PROFILE_BORROWED_MAX) {
    throw new ProfileDecisionError("over_cap", `${borrow.length} drugs, over ${PROFILE_BORROWED_MAX}`)
  }
  if (new Set(borrow).size !== borrow.length) throw new ProfileDecisionError("duplicate", "a drug is borrowed twice")
  return borrow.map((id) => {
    const drug = card.donor_drugs.drugs.find((d) => d.drug_ec_id === id)
    if (drug === undefined) throw new ProfileDecisionError("not_borrowable", `${id} is not on the card at rank ${card.rank}`)
    // Built field by field: a borrowed drug carries identity and known uses, never a score or rank.
    return {
      label: "borrowed",
      basis: "matrix_snapshot_known_positive",
      drug_ec_id: drug.drug_ec_id,
      drug_name: drug.drug_name,
      known_for_mondo_ids: [...drug.known_for_mondo_ids],
      donor_omim_id: card.disease.omim_id,
    }
  })
}

/** Turn a researcher's choice into a decision; the profile id is kept whatever the choice. */
export function decide(comparison: ProfileComparison, choice: ProfileChoice): ProfileDecision {
  const profileId = comparison.profile.profile_id
  switch (choice.kind) {
    case "confirm_identity": {
      const card = cardAt(comparison, choice.rank)
      const only = card.mapping.mondo[0]
      if (card.mapping.status !== "one" || only === undefined) {
        throw new ProfileDecisionError("mapping_not_one", `rank ${card.rank} maps to ${card.mapping.mondo.length} MONDO ids`)
      }
      return { kind: "confirm_identity", profile_id: profileId, omim_id: card.disease.omim_id, mondo_id: only.mondo_id }
    }
    case "use_as_analogue": {
      const card = cardAt(comparison, choice.rank)
      const borrowed = borrowFrom(card, choice.borrow)
      assert(borrowed.length <= PROFILE_BORROWED_MAX, "borrowed drugs over the cap")
      const mondoId = card.mapping.status === "one" ? (card.mapping.mondo[0]?.mondo_id ?? null) : null
      return {
        kind: "use_as_analogue",
        profile_id: profileId,
        donor: { omim_id: card.disease.omim_id, mondo_id: mondoId, group_id: card.donor_drugs.group?.group_id ?? null },
        borrowed,
      }
    }
    case "none_fits": {
      // A caller outside the type checker may still pass drugs; none fits lends none.
      if ("borrow" in choice && !(Array.isArray(choice.borrow) && choice.borrow.length === 0)) {
        throw new ProfileDecisionError("not_borrowable", "none fits borrows no drug")
      }
      return { kind: "none_fits", profile_id: profileId, borrowed: [] }
    }
    default: {
      const unknown: never = choice
      throw new ProfileDecisionError("no_such_card", `unknown choice ${JSON.stringify(unknown)}`)
    }
  }
}

/** Exactly the request for typing the confirmed MONDO id on the existing name path; no defaults. */
export function nameRequest(
  decision: ConfirmIdentityDecision,
  options: { variant: "transformed" | "raw"; topK: number; matrixOnly: boolean }
): CandidatesRequest {
  assert(decision.kind === "confirm_identity", "only a confirmed identity uses the name path")
  return { query: decision.mondo_id, variant: options.variant, top_k: options.topK, matrix_only: options.matrixOnly }
}
