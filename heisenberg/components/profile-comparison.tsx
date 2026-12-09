"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  decide,
  nameRequest,
  PROFILE_BORROWED_MAX,
  ProfileDecisionError,
  type Annotation,
  type Finding,
  type Mica,
  type ProfileCard,
  type ProfileChoice,
  type ProfileComparison,
  type ProfileDecision,
  type ProfileMode,
  type TimeElement,
} from "@/lib/profile-comparison";

/** The HPO licence's own acknowledgement sentence, with the pinned release. */
const HPO_ACKNOWLEDGEMENT =
  "This service/product is using the Human Phenotype Ontology (version 2026-09-01). Find out more at http://www.human-phenotype-ontology.org";

/** The name-path options the page offers for a confirmed identity (shown, not sent). */
const NAME_PATH_OPTIONS = { variant: "transformed", topK: 100, matrixOnly: false } as const;

const MODE_LABEL: Record<ProfileMode, string> = {
  universe_full: "Full universe",
  family_withheld: "Family withheld",
};

type Provenance = "observed" | "computed" | "curated" | "borrowed" | "reported";

const PROVENANCE_CLASS: Record<Provenance, string> = {
  observed: "border-sky-500/40 text-sky-700 dark:text-sky-300",
  computed: "border-violet-500/40 text-violet-700 dark:text-violet-300",
  curated: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300",
  borrowed: "border-amber-500/40 text-amber-700 dark:text-amber-300",
  reported: "border-zinc-500/40 text-zinc-700 dark:text-zinc-300",
};

function Label({ kind }: { kind: Provenance }) {
  return (
    <Badge variant="outline" className={PROVENANCE_CLASS[kind]}>
      {kind}
    </Badge>
  );
}

function onsetText(onset: TimeElement | undefined): string {
  if (onset === undefined) return "";
  const parts = [
    onset.ontologyClass?.id,
    onset.age?.iso8601duration,
    onset.gestationalAge === undefined
      ? undefined
      : `gestation ${onset.gestationalAge.weeks ?? 0}w${onset.gestationalAge.days ?? 0}d`,
  ];
  return parts.filter((part) => part !== undefined).join(", ");
}

function FindingText({ finding }: { finding: Finding }) {
  const onset = onsetText(finding.onset);
  return (
    <span>
      <span className="font-medium">{finding.term}</span>{" "}
      <span className="text-muted-foreground">
        ({finding.hpo_id}, {finding.excluded ? "absent" : "present"}, IC {finding.ic.toFixed(3)}
        {onset ? `, onset ${onset}` : ""}; feature #{finding.index})
      </span>
    </span>
  );
}

function EvidenceRow({ annotation, heading = "annotation" }: { annotation: Annotation; heading?: string }) {
  // An empty field is said to be missing, never left out: the source did not state it.
  const fields: [string, string][] = [
    ["reference", annotation.reference],
    ["evidence", annotation.evidence],
    ["frequency", annotation.frequency],
    ["onset", annotation.onset],
  ];
  return (
    <div className="mt-1 text-muted-foreground text-xs">
      <Label kind="curated" /> {heading} {annotation.database_id} · {annotation.term} ({annotation.hpo_id})
      {fields.map(([name, value]) => (value ? ` · ${name} ${value}` : ` · ${name} not stated`))}
    </div>
  );
}

function MicaText({ mica }: { mica: Mica }) {
  return (
    <span className="text-muted-foreground text-xs">
      {" "}
      <Label kind="computed" /> shared ancestor {mica.term} ({mica.hpo_id}, IC {mica.ic.toFixed(3)})
    </span>
  );
}

function ProfilePanel({ comparison }: { comparison: ProfileComparison }) {
  const { profile } = comparison;
  const subject = [profile.subject.sex, onsetText(profile.subject.timeAtLastEncounter)].filter(Boolean).join(", ");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile {profile.profile_id}</CardTitle>
        <CardDescription>
          Gate B {profile.protocol.id} v{profile.protocol.version}, {profile.partition} partition. Subject:{" "}
          {subject || "not given"}. Diagnosis, study and cohort withheld from the matcher.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="space-y-1">
          {profile.findings.map((finding) => (
            <li key={finding.index}>
              <Label kind="observed" /> <FindingText finding={finding} />
            </li>
          ))}
        </ul>
        {profile.unmatched.length > 0 && (
          <div>
            <div className="font-medium">Unmatched (not scored)</div>
            <ul>
              {profile.unmatched.map((entry) => (
                <li key={entry.index}>
                  feature #{entry.index} {entry.hpo_id ?? "(no term id)"}: {entry.reason}
                  {entry.excluded ? " (absent)" : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <span className="font-medium">Conflicts:</span>{" "}
          {profile.conflicts.length === 0
            ? "none"
            : profile.conflicts.map((c) => `#${c.observed_index} present vs #${c.absent_index} absent`).join("; ")}
        </div>
        <div>
          <span className="font-medium">Not reported (no finding, present or absent, recorded):</span>{" "}
          {profile.not_assessed_systems.map((s) => `${s.term} (${s.hpo_id})`).join("; ") || "none"}
        </div>
      </CardContent>
    </Card>
  );
}

function GeneticsPanel({ comparison }: { comparison: ProfileComparison }) {
  const { variants } = comparison.reported_genetics;
  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Reported genetic evidence <Label kind="reported" />
        </CardTitle>
        <CardDescription>Reported, not used in the rank. As the source states it.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        {variants.length === 0 ? (
          "No variant reported."
        ) : (
          <ul className="space-y-1">
            {variants.map((v, i) => (
              <li key={`${v.hgnc_id}-${i}`}>
                <span className="font-medium">{v.gene_symbol}</span> ({v.hgnc_id}){" "}
                {v.expressions.map((e) => `${e.syntax} ${e.value}`).join("; ")}
                {v.allelic_state ? ` · ${v.allelic_state.label}` : ""}
                {v.acmg_class ? ` · ACMG ${v.acmg_class}` : ""}
                {v.interpretation_status ? ` · status ${v.interpretation_status}` : ""}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function MismatchBlock({ card }: { card: ProfileCard }) {
  const { mismatch } = card;
  if (mismatch.kind === "none") return <div>Strongest mismatch: none (every observed finding matched exactly).</div>;
  if (mismatch.kind === "contradiction") {
    return (
      <div>
        Strongest mismatch (contradiction: recorded absent in the profile, annotated to this disease):{" "}
        <Label kind="observed" /> <FindingText finding={mismatch.finding} />
        <EvidenceRow annotation={mismatch.annotation} />
      </div>
    );
  }
  return (
    <div>
      Strongest mismatch (unexplained): <Label kind="observed" /> <FindingText finding={mismatch.finding} />
      {mismatch.mica.ic === 0 ? (
        <div className="mt-1 text-muted-foreground text-xs">
          No annotated finding of this disease shares more than Phenotypic abnormality with it.
        </div>
      ) : (
        <>
          <MicaText mica={mismatch.mica} />
          <EvidenceRow annotation={mismatch.annotation} heading="closest annotated term" />
        </>
      )}
    </div>
  );
}

function DiscriminatorBlock({ card }: { card: ProfileCard }) {
  const { discriminator } = card;
  const hint = "A Phenopacket shows what was reported, not what was examined.";
  if (discriminator.kind === "none") {
    return <div>Unreported discriminator: none (every annotated finding is reported present or absent).</div>;
  }
  return (
    <div>
      Unreported discriminator: {discriminator.annotation.term} ({discriminator.annotation.hpo_id}, IC{" "}
      {discriminator.ic.toFixed(3)}; on {discriminator.n_other_cards_with} other card
      {discriminator.n_other_cards_with === 1 ? "" : "s"}). <span className="text-muted-foreground">{hint}</span>
      <EvidenceRow annotation={discriminator.annotation} />
    </div>
  );
}

function DonorBlock({
  card,
  picking,
  picked,
  onToggle,
}: {
  card: ProfileCard;
  picking: boolean;
  picked: string[];
  onToggle: (drugId: string) => void;
}) {
  const donor = card.donor_drugs;
  const mapped = card.mapping.status === "one" ? card.mapping.mondo[0]?.mondo_id : undefined;
  const group = donor.group ? ` (group ${donor.group.group_id}, ${donor.group.basis})` : "";
  const STATUS_TEXT: Record<ProfileCard["donor_drugs"]["status"], string> = {
    known: `${donor.n_total} known positive${donor.n_total === 1 ? "" : "s"} in the pinned MATRIX snapshot${group}`,
    no_known_drug: `no known positive in the pinned MATRIX snapshot${group}`,
    no_mapping: "no MONDO mapping in the pinned disease list",
    ambiguous_mapping: "several MONDO ids in the pinned disease list; no donor drugs read",
  };
  return (
    <div>
      <div>
        Donor drugs <Label kind="curated" /> {STATUS_TEXT[donor.status]}
        {donor.n_total > donor.drugs.length ? `; first ${donor.drugs.length} listed` : ""}. No score.
      </div>
      {donor.drugs.length > 0 && (
        <ul className="mt-1 space-y-1">
          {donor.drugs.map((drug) => (
            <li key={drug.drug_ec_id} className="flex items-center gap-2">
              {picking && (
                <Checkbox
                  aria-label={`Borrow ${drug.drug_name}`}
                  checked={picked.includes(drug.drug_ec_id)}
                  disabled={!picked.includes(drug.drug_ec_id) && picked.length >= PROFILE_BORROWED_MAX}
                  onCheckedChange={() => onToggle(drug.drug_ec_id)}
                />
              )}
              <span>
                {drug.drug_name} ({drug.drug_ec_id}) · known for {drug.known_for_mondo_ids.join(", ")}
                {mapped !== undefined && !drug.known_for_mondo_ids.includes(mapped)
                  ? " · known only for a sibling in the group"
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AnalogueCard({
  card,
  onChoose,
}: {
  card: ProfileCard;
  onChoose: (choice: ProfileChoice) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (drugId: string) =>
    setPicked((now) => (now.includes(drugId) ? now.filter((id) => id !== drugId) : [...now, drugId]));
  const span = card.rank_lo === card.rank_hi ? "" : ` (tied ${card.rank_lo}–${card.rank_hi})`;
  const { mapping, resemblance } = card;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          #{card.rank}
          {span} {card.disease.name} <Label kind="curated" />
        </CardTitle>
        <CardDescription>
          Source disease {card.disease.omim_id} · MONDO mapping {mapping.status}
          {mapping.mondo.length > 0 ? `: ${mapping.mondo.map((m) => `${m.mondo_id} ${m.name}`).join("; ")}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div>
          <Label kind="computed" /> Resemblance {resemblance.score.toFixed(3)} (profile→disease{" "}
          {resemblance.profile_to_disease.toFixed(3)}, disease→profile {resemblance.disease_to_profile.toFixed(3)})
        </div>
        <div>
          Most informative shared finding: <Label kind="observed" /> <FindingText finding={card.shared.finding} />
          <MicaText mica={card.shared.mica} />
          <EvidenceRow annotation={card.shared.annotation} />
        </div>
        <MismatchBlock card={card} />
        <DiscriminatorBlock card={card} />
        <DonorBlock card={card} picking={picking} picked={picked} onToggle={toggle} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={mapping.status !== "one"}
            title={mapping.status === "one" ? undefined : "Only a disease with exactly one MONDO id can be confirmed"}
            onClick={() => onChoose({ kind: "confirm_identity", rank: card.rank })}
          >
            Confirm identity
          </Button>
          {picking ? (
            <Button onClick={() => onChoose({ kind: "use_as_analogue", rank: card.rank, borrow: picked })}>
              Use as analogue ({picked.length} drug{picked.length === 1 ? "" : "s"})
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setPicking(true)}>
              Use as analogue
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function SelectedPath({ comparison, decision }: { comparison: ProfileComparison; decision: ProfileDecision }) {
  const observed = comparison.profile.findings.filter((f) => !f.excluded);
  const card =
    decision.kind === "none_fits"
      ? undefined
      : comparison.cards.find(
          (c) => c.disease.omim_id === (decision.kind === "confirm_identity" ? decision.omim_id : decision.donor.omim_id)
        );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Selected path: {decision.kind.replaceAll("_", " ")}</CardTitle>
        <CardDescription>Profile id {decision.profile_id} is kept whatever the choice.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div>
          <Label kind="observed" /> {observed.map((f) => f.term).join("; ")}
        </div>
        {card && (
          <div>
            <Label kind="computed" /> resemblance {card.resemblance.score.toFixed(3)} to <Label kind="curated" />{" "}
            {card.disease.name} ({card.disease.omim_id})
          </div>
        )}
        {decision.kind === "confirm_identity" && (
          <div>
            Identity confirmed by the researcher: {decision.omim_id} → {decision.mondo_id}. Name-path request (shown, not
            sent):
            <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 text-xs">
              {JSON.stringify(nameRequest(decision, NAME_PATH_OPTIONS), null, 2)}
            </pre>
          </div>
        )}
        {decision.kind === "use_as_analogue" && (
          <div>
            Donor {decision.donor.omim_id} (MONDO {decision.donor.mondo_id ?? "none"}, group{" "}
            {decision.donor.group_id ?? "none"}); no diagnosis and no model score is borrowed.
            <ul className="mt-1">
              {decision.borrowed.map((drug) => (
                <li key={drug.drug_ec_id}>
                  <Label kind="borrowed" /> {drug.drug_name} ({drug.drug_ec_id}), known for{" "}
                  {drug.known_for_mondo_ids.join(", ")}
                </li>
              ))}
              {decision.borrowed.length === 0 && <li>No drug borrowed.</li>}
            </ul>
          </div>
        )}
        {decision.kind === "none_fits" && <div>None fits: no drug is borrowed and no identity is named.</div>}
      </CardContent>
    </Card>
  );
}

export function ProfileComparisonView({ comparisons }: { comparisons: Record<ProfileMode, ProfileComparison> }) {
  const [mode, setMode] = useState<ProfileMode>("universe_full");
  const [decision, setDecision] = useState<ProfileDecision | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const comparison = comparisons[mode];

  const choose = (choice: ProfileChoice) => {
    try {
      setDecision(decide(comparison, choice));
      setRefusal(null);
    } catch (error) {
      if (!(error instanceof ProfileDecisionError)) throw error;
      setDecision(null);
      setRefusal(error.message);
    }
  };
  const switchMode = (next: string) => {
    if (next !== "universe_full" && next !== "family_withheld") return;
    setMode(next);
    setDecision(null);
    setRefusal(null);
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-8 pb-6 sm:px-8 sm:pt-12">
        <div>
          <h1 className="font-semibold text-2xl tracking-tight">Profile analogues</h1>
          <p className="mt-1 text-muted-foreground text-sm">
            Diseases ranked by phenotype similarity (Resnik best-match average over observed findings) from pinned
            files. The matcher names no identity; only you can confirm one.
          </p>
        </div>
        <Tabs value={mode} onValueChange={switchMode}>
          <TabsList>
            {(Object.keys(MODE_LABEL) as ProfileMode[]).map((key) => (
              <TabsTrigger key={key} value={key}>
                {MODE_LABEL[key]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <p className="text-muted-foreground text-sm">
          {comparison.n_ranked} diseases ranked of {comparison.universe.n_diseases}
          {comparison.universe.n_withheld > 0 ? `; ${comparison.universe.n_withheld} withheld (Gate B's family for this case)` : ""}
          . Outcome: {comparison.outcome}
          {comparison.abstain_reason ? ` (${comparison.abstain_reason})` : ""}.
        </p>
        <ProfilePanel comparison={comparison} />
        <GeneticsPanel comparison={comparison} />
        {comparison.cards.map((card) => (
          <AnalogueCard key={`${mode}-${card.rank}`} card={card} onChoose={choose} />
        ))}
        <Button variant="outline" onClick={() => choose({ kind: "none_fits" })}>
          None fits
        </Button>
        {refusal && <p className="text-destructive text-sm">Refused: {refusal}</p>}
        {decision && <SelectedPath comparison={comparison} decision={decision} />}
        <footer className="space-y-1 border-t pt-4 text-muted-foreground text-xs">
          <p>{HPO_ACKNOWLEDGEMENT}</p>
          {comparison.licences.map((licence) => (
            <p key={licence.source} className="whitespace-pre-line">
              {licence.source} ({licence.licence}): {licence.notice}
            </p>
          ))}
        </footer>
      </div>
    </div>
  );
}
