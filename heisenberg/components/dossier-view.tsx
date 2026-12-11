import Link from "next/link";
import type { Pin } from "@/lib/candidate-records";
import type { DossierV1, DossierV2 } from "@/lib/dossier-export";

// The readable view of one stored dossier revision (slice 009): only the parsed export, under fixed labels; no
// generated prose, no fetch. Every text is the stored one, escaped by React.

type Candidate = DossierV1["candidates"][number];
type Claim = Candidate["claims"][number];
type Evidence = Claim["evidence"][number];
/** An entry of either schema revision: revision 2 reuses these pieces for its outcomes, corrections and unreviewed candidates. */
type Entry = DossierV1["entries"][number] | DossierV2["entries"][number];
/** Where links point: the evidence page of this run, reading this revision. */
export type Place = { runId: string; revision: number };

const TIMING_WORDS: Record<NonNullable<Entry["timing"]>, string> = {
  after_lock: "first available after the prediction was locked",
  before_lock: "available before the prediction was locked: not a test of it",
  unknown: "first availability unknown",
};

const evidenceHref = (place: Place, evidenceId: string) =>
  `/research-center/runs/${place.runId}/evidence/${evidenceId}?revision=${place.revision}`;

export function Id({ id }: { id: string }) {
  return <code className="text-xs text-muted-foreground">{id}</code>;
}

export function pinText(pin: Pin): string {
  if (pin.state === "pinned") return pin.value;
  return `${pin.state}: ${pin.reason}`;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[12rem_1fr] gap-x-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap">{children}</dd>
    </div>
  );
}

function EvidenceView({ e, place }: { e: Evidence; place: Place }) {
  const r = e.record;
  return (
    <li className="space-y-1">
      <p>
        <Link className="underline" href={evidenceHref(place, e.evidence_id)}>
          Evidence {e.ordinal + 1}
        </Link>{" "}
        <Id id={e.evidence_id} />
        {e.omitted !== null && <> — omitted: {e.omitted.reason}</>}
      </p>
      {r !== null && (
        <dl className="space-y-1">
          <Field label="Passage">“{r.passage}”</Field>
          <Field label="Source">
            {r.source.kind}, set {r.source.set_id}, version {r.source.spl_version}
          </Field>
          <Field label="Assertion class">{r.assertion_class}</Field>
          <Field label="Validator">{r.validator}</Field>
          <Field label="Reviewer state">{r.reviewer_state}</Field>
          <Field label="Conditions">{pinText(r.conditions)}</Field>
          <Field label="Direction">{pinText(r.direction)}</Field>
          <Field label="Units">{pinText(r.units)}</Field>
          <Field label="Release date">{pinText(r.dates.release)}</Field>
          <Field label="First available">{pinText(r.dates.first_available)}</Field>
          <Field label="Normalizer">{pinText(r.normalizer)}</Field>
        </dl>
      )}
    </li>
  );
}

export function ClaimView({ claim, place }: { claim: Claim; place: Place }) {
  return (
    <li className="space-y-1">
      <p>
        <span className="rounded border px-1 text-xs">{claim.claim.state}</span> {claim.claim.text} <Id id={claim.claim_id} />
        {claim.claim.unverified_reason !== null && <span className="block text-muted-foreground">Reason: {claim.claim.unverified_reason}</span>}
      </p>
      <ul className="ml-4 list-disc space-y-2">
        {claim.evidence.map((e) => (
          <EvidenceView key={e.evidence_id} e={e} place={place} />
        ))}
      </ul>
    </li>
  );
}

function CitedClaims({ ids, candidate, place }: { ids: string[]; candidate: Candidate | undefined; place: Place }) {
  return (
    <ul className="space-y-2">
      {ids.map((id) => {
        const claim = candidate?.claims.find((c) => c.claim_id === id);
        return claim === undefined ? (
          <li key={id}>
            Claim <Id id={id} />: not in this revision
          </li>
        ) : (
          <ClaimView key={id} claim={claim} place={place} />
        );
      })}
    </ul>
  );
}

/** The corrections of an entry and, in seq order, the corrections of those corrections (entries are seq-ordered). */
export function Corrections({ entry, entries }: { entry: Entry; entries: Entry[] }) {
  const corrected = new Set([entry.entry_id]);
  const chain: Entry[] = [];
  for (const e of entries) {
    if (e.entry.kind === "correction" && e.refers_to !== null && corrected.has(e.refers_to)) {
      chain.push(e);
      corrected.add(e.entry_id);
    }
  }
  if (chain.length === 0) return null;
  const seqOf = new Map(entries.map((e) => [e.entry_id, e.seq]));
  return (
    <aside className="border-l-2 border-amber-500/60 pl-3">
      <h4 className="font-medium">Corrections (the entry above is unchanged)</h4>
      {chain.map((c) =>
        c.entry.kind === "correction" ? (
          <dl key={c.entry_id} className="space-y-1">
            <Field label="Recorded">
              {c.recorded_at} (entry {c.seq}) <Id id={c.entry_id} />
            </Field>
            <Field label="Refers to">entry {c.refers_to === null ? "" : seqOf.get(c.refers_to)}</Field>
            <Field label="Corrects">{c.entry.corrects}</Field>
            <Field label="Correction">{c.entry.text}</Field>
            <Field label="Reason">{c.entry.reason}</Field>
          </dl>
        ) : null
      )}
    </aside>
  );
}

export function OutcomeView({ entry, entries, candidate, place }: { entry: Entry; entries: Entry[]; candidate: Candidate | undefined; place: Place }) {
  if (entry.entry.kind !== "outcome") return null;
  const o = entry.entry;
  return (
    <article className="space-y-2 rounded border p-3">
      <h3 className="font-medium">
        Outcome (entry {entry.seq}) <Id id={entry.entry_id} />
      </h3>
      <dl className="space-y-1">
        <Field label="Recorded">{entry.recorded_at}</Field>
        <Field label="Timing">{entry.timing === null ? "" : TIMING_WORDS[entry.timing]}</Field>
        <Field label="Observation">{o.observation_kind}</Field>
        <Field label="Addresses">{o.addresses}</Field>
        <Field label="Result">{o.result}</Field>
        <Field label="Statement">{o.statement}</Field>
        <Field label="Source status">{pinText(o.source_status)}</Field>
        <Field label="Population">{pinText(o.population)}</Field>
        <Field label="Comparator">{pinText(o.comparator)}</Field>
        <Field label="Controls">{pinText(o.controls)}</Field>
        <Field label="Uncertainty">{pinText(o.uncertainty)}</Field>
        <Field label="First available">{pinText(o.first_available)}</Field>
        <Field label="Independence">{o.independence}</Field>
      </dl>
      <h4 className="font-medium">Cited claims</h4>
      <CitedClaims ids={o.cites.claim_ids} candidate={candidate} place={place} />
      <Corrections entry={entry} entries={entries} />
    </article>
  );
}

/** What the stage 1 row says about why it is where it is, when it says anything. */
function RowReasons({ candidate }: { candidate: Candidate }) {
  const { excluded_reason, eligibility_reason, known_basis } = candidate.row;
  if (excluded_reason === null && eligibility_reason === null && known_basis.length === 0) return null;
  return (
    <dl className="space-y-1">
      {excluded_reason !== null && <Field label="Excluded reason">{excluded_reason}</Field>}
      {eligibility_reason !== null && <Field label="Eligibility reason">{eligibility_reason}</Field>}
      {known_basis.length > 0 && <Field label="Known basis">{known_basis.join("; ")}</Field>}
    </dl>
  );
}

function OtherClaims({ candidate, cited, place }: { candidate: Candidate | undefined; cited: Set<string>; place: Place }) {
  const others = (candidate?.claims ?? []).filter((c) => !cited.has(c.claim_id));
  if (others.length === 0) return null;
  return (
    <>
      <h3 className="font-medium">Other claims about this candidate</h3>
      <ul className="space-y-2">
        {others.map((claim) => (
          <ClaimView key={claim.claim_id} claim={claim} place={place} />
        ))}
      </ul>
    </>
  );
}

export function DecisionView({ entry, dossier, place }: { entry: Entry; dossier: { candidates: Candidate[]; entries: Entry[] }; place: Place }) {
  if (entry.entry.kind !== "decision") return null;
  const d = entry.entry;
  const candidate = dossier.candidates.find((c) => c.candidate_id === entry.candidate_id);
  const drug = candidate?.row.drug_name ?? d.candidate.drug_ec_id;
  const outcomes = dossier.entries.filter((e) => e.refers_to === entry.entry_id && e.entry.kind === "outcome");
  const cited = new Set([...d.cites.claim_ids, ...outcomes.flatMap((o) => (o.entry.kind === "outcome" ? o.entry.cites.claim_ids : []))]);
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="text-base font-semibold">
        {drug} ({d.candidate.drug_ec_id}, {d.candidate.list}) → {d.disease.name} ({d.disease.mondo_id}) → {d.proposed_effect} →{" "}
        {pinText(d.endpoint)}
      </h2>
      {candidate !== undefined && <RowReasons candidate={candidate} />}
      <dl className="space-y-1">
        <Field label="Locked prediction">
          entry {entry.seq}, recorded {entry.recorded_at} <Id id={entry.entry_id} />
        </Field>
        <Field label="Verdict">{d.verdict}</Field>
        <Field label="Statement">{d.statement}</Field>
        <Field label="Proposed effect">{d.proposed_effect}</Field>
        <Field label="Effect basis">{d.effect_basis}</Field>
        <Field label="Endpoint">{pinText(d.endpoint)}</Field>
        <Field label="Rationale">{d.rationale}</Field>
        <Field label="Cited claim ids">
          {d.cites.claim_ids.map((id, n) => (
            <span key={id}>
              {n + 1}. <Id id={id} />{" "}
            </span>
          ))}
        </Field>
        <Field label="Cited evidence ids">
          {d.cites.evidence_ids.map((id) => (
            <span key={id}>
              <Link className="underline" href={evidenceHref(place, id)}>
                <Id id={id} />
              </Link>{" "}
            </span>
          ))}
        </Field>
      </dl>
      <h3 className="font-medium">Cited claims</h3>
      <CitedClaims ids={d.cites.claim_ids} candidate={candidate} place={place} />
      <dl className="space-y-1">
        <Field label="Disconfirming check">{d.disconfirming_check}</Field>
        <Field label="Decisive unknown">{d.decisive_unknown}</Field>
        <Field label="Decided by">{pinText(d.decided_by)}</Field>
        <Field label="Policy">
          {d.policy.id} ({d.policy.sha256})
        </Field>
      </dl>
      <Corrections entry={entry} entries={dossier.entries} />
      {outcomes.map((o) => (
        <OutcomeView key={o.entry_id} entry={o} entries={dossier.entries} candidate={candidate} place={place} />
      ))}
      <OtherClaims candidate={candidate} cited={cited} place={place} />
    </section>
  );
}

/** A candidate without a locked prediction: its row's reasons and its claims. */
export function OtherCandidate({ candidate: c, place }: { candidate: Candidate; place: Place }) {
  return (
    <li className="space-y-1">
      <p>
        {c.row.drug_name ?? c.drug_ec_id} ({c.drug_ec_id}, {c.list}) <Id id={c.candidate_id} />
      </p>
      <RowReasons candidate={c} />
      <ul className="ml-4 space-y-2">
        {c.claims.map((claim) => (
          <ClaimView key={claim.claim_id} claim={claim} place={place} />
        ))}
      </ul>
    </li>
  );
}

/** One stored revision: predictions with their claims, outcomes and corrections, then the other candidates and what was left out. */
export function DossierView({ runId, dossier }: { runId: string; dossier: DossierV1 }) {
  const place: Place = { runId, revision: dossier.revision };
  const decisions = dossier.entries.filter((e) => e.entry.kind === "decision");
  const locked = new Set(decisions.map((e) => e.candidate_id));
  const others = dossier.candidates.filter((c) => !locked.has(c.candidate_id));
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 text-sm">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Dossier for {dossier.run.disease}</h1>
        <dl className="space-y-1">
          <Field label="Revision">{dossier.revision}</Field>
          <Field label="Registry entries up to">{dossier.as_of_seq}</Field>
          <Field label="Records as of">{dossier.records_as_of ?? "no records"}</Field>
          <Field label="Licences shown">{dossier.options.rights.licences.join(", ") || "none"}</Field>
          <Field label="Counts">
            {dossier.counts.candidates} candidates, {dossier.counts.claims} claims, {dossier.counts.evidence} evidence,{" "}
            {dossier.counts.entries} entries, {dossier.counts.omitted} omitted
          </Field>
        </dl>
      </header>
      {decisions.length === 0 && <p>No locked prediction in this revision.</p>}
      {decisions.map((e) => (
        <DecisionView key={e.entry_id} entry={e} dossier={dossier} place={place} />
      ))}
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Candidates without a locked prediction</h2>
        <ul className="space-y-3">
          {others.map((c) => (
            <OtherCandidate key={c.candidate_id} candidate={c} place={place} />
          ))}
        </ul>
      </section>
      <section className="space-y-1">
        <h2 className="text-base font-semibold">Omitted</h2>
        {dossier.omitted.length === 0 ? (
          <p>None.</p>
        ) : (
          <ul className="ml-4 list-disc">
            {dossier.omitted.map((o) => (
              <li key={o.evidence_id}>
                Evidence <Id id={o.evidence_id} />: {o.reason}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-1">
        <h2 className="text-base font-semibold">Not exported</h2>
        <ul className="ml-4 list-disc">
          {dossier.not_exported.map((n) => (
            <li key={n.records}>
              {n.records}: {n.reason}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
