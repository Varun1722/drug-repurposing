import Link from "next/link";
import { ClaimView, Field, Id, pinText, type Place } from "@/components/dossier-view";
import type { DossierV2 } from "@/lib/dossier-export";
import { checkRender } from "@/lib/dossier-export-v2";
import { DossierError } from "@/lib/dossier-registry";

// The readable view of one stored schema revision 2 body (010c4, D5): rendered only after checkRender passes, under
// fixed labels from the parsed export; no generated prose, no fetch. Every text is the stored one, escaped by React.

type Review = DossierV2["dossier_reviews"][number];
type Edge = DossierV2["edges"][number];
type Entry = DossierV2["entries"][number];
type Transfer = DossierV2["transfers"][number];

const SOURCE_NAMES = ["trials", "support", "contrary"] as const;

const pointerHref = (place: Place, edgeId: string) => `/research-center/runs/${place.runId}/pointer/${edgeId}?revision=${place.revision}`;

/** A source's stored state in the page's words: a halt read that failed is "status check failed" (the run was not stopped). */
const stateWords = (state: string) => state.replace("stopped: halt_failed", "status check failed");

function EdgeLink({ edge, place }: { edge: Edge; place: Place }) {
  const e = edge.edge;
  return (
    <span>
      <Link className="underline" href={pointerHref(place, edge.edge_id)}>
        {e.from} —{e.relation}→ {e.to}
      </Link>{" "}
      ({e.kind}
      {e.stance !== "none" && <>, {e.stance}</>}
      {e.exploratory && <>, exploratory</>}; lineage {e.lineage.join(", ")}
      {e.rule !== null && <>; rule {e.rule}</>}) <Id id={edge.edge_id} />
    </span>
  );
}

/** Why the candidate was retrieved: each retrieval source's rank and the population it ranks in; they share graph lineage. */
function WhyRetrieved({ edges, dossier, place }: { edges: Edge[]; dossier: DossierV2; place: Place }) {
  const reasons = edges.filter((e) => e.edge.relation === "retrieved_for" || e.edge.relation === "known_for" || e.edge.relation === "resembles");
  const eligible = dossier.dossier_run?.dossier_run.selection.n_eligible;
  const population = (e: Edge) => {
    const p = e.edge.pointer;
    if (p.kind === "overlap_field") {
      const rows = dossier.overlap_records.find((o) => o.overlap_record_id === p.record_id)?.record.result.rows.length;
      return `among ${rows ?? "?"} treatment-overlap rows`;
    }
    if (p.kind === "candidate_field" && p.path?.[0] === "matrix") return `among ${eligible ?? "?"} eligible candidates (MATRIX)`;
    if (p.kind === "candidate_field" && p.path?.[0] === "txgnn") return "among the candidates TxGNN scored (exploratory)";
    return null;
  };
  return (
    <section className="space-y-1">
      <h4 className="font-medium">Why retrieved</h4>
      <p className="text-muted-foreground">Retrieval reasons sharing graph lineage: they count 0 toward independent support.</p>
      <ul className="ml-4 list-disc">
        {reasons.map((e) => (
          <li key={e.edge_id}>
            {(e.edge.pointer.path ?? []).join(".")}: {JSON.stringify(e.edge.value)}
            {population(e) !== null && <> {population(e)}</>} — <EdgeLink edge={e} place={place} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SideView({ title, edge, none, place }: { title: string; edge: Edge | undefined; none: string | null; place: Place }) {
  return (
    <div className="space-y-1 rounded border p-2">
      <h4 className="font-medium">{title}</h4>
      {edge === undefined ? <p>{none ?? "none confirmed"}</p> : <EdgeLink edge={edge} place={place} />}
    </div>
  );
}

function SourcesView({ sources }: { sources: Review["review"]["sources"] }) {
  const unavailable = SOURCE_NAMES.filter((n) => !sources[n].completed);
  const partial = SOURCE_NAMES.filter((n) => sources[n].completed && sources[n].coverage.capped);
  return (
    <>
      {unavailable.length > 0 && (
        <section className="space-y-1">
          <h4 className="font-medium">Unavailable sources</h4>
          <ul className="ml-4 list-disc">
            {unavailable.map((n) => (
              <li key={n}>
                {n}: {stateWords(sources[n].state)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {partial.length > 0 && (
        <section className="space-y-1">
          <h4 className="font-medium">Partial coverage</h4>
          <ul className="ml-4 list-disc">
            {partial.map((n) => (
              <li key={n}>
                {n}: researched {sources[n].coverage.read ?? 0} of {sources[n].coverage.total ?? "?"} records
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function LockedDecision({ entry, reviews, edges, place }: { entry: Entry; reviews: Review[]; edges: Edge[]; place: Place }) {
  const d = entry.entry;
  if (d.kind !== "decision") return null;
  const review = d.schema_version === 2 ? reviews.find((v) => v.review_id === d.cites.review_id) : undefined;
  const override = review !== undefined && review.review.proposal.verdict !== d.verdict;
  return (
    <section className="space-y-1">
      <h4 className="font-medium">Locked decision</h4>
      <dl className="space-y-1">
        <Field label="Entry">
          entry {entry.seq}, recorded {entry.recorded_at} <Id id={entry.entry_id} />
        </Field>
        <Field label="Verdict">{d.verdict}</Field>
        <Field label="Statement">{d.statement}</Field>
        <Field label="Rationale">{d.rationale}</Field>
        {override && <Field label="Override">Override reason: {d.rationale}</Field>}
        {d.schema_version === 2 && (
          <>
            <Field label="Cited review">
              {review === undefined ? "not in this revision" : `review ${review.seq}`} <Id id={d.cites.review_id} />
            </Field>
            <Field label="Cited edges">
              <ul>
                {d.cites.edge_ids.map((id) => {
                  const edge = edges.find((e) => e.edge_id === id);
                  return <li key={id}>{edge === undefined ? <Id id={id} /> : <EdgeLink edge={edge} place={place} />}</li>;
                })}
              </ul>
            </Field>
          </>
        )}
        <Field label="Disconfirming check">{d.disconfirming_check}</Field>
        <Field label="Decisive unknown">{d.decisive_unknown}</Field>
        <Field label="Decided by">{pinText(d.decided_by)}</Field>
        <Field label="Policy">
          {d.policy.id} ({d.policy.sha256})
        </Field>
      </dl>
    </section>
  );
}

/** One candidate's dossier: its newest review, every review's edges, and its locked decision. */
function CandidateDossier({ review, dossier, place }: { review: Review; dossier: DossierV2; place: Place }) {
  const r = review.review;
  const candidate = dossier.candidates.find((c) => c.candidate_id === review.candidate_id);
  const edges = dossier.edges.filter((e) => e.review_id === review.review_id);
  const reviews = dossier.dossier_reviews.filter((v) => v.candidate_id === review.candidate_id);
  const decision = dossier.entries.find((e) => e.candidate_id === review.candidate_id && e.entry.kind === "decision");
  const locked = decision?.entry.kind === "decision" ? decision.entry : undefined;
  const disease = dossier.dossier_run?.dossier_run.disease;
  const at = (ordinal: number | null) => (ordinal === null ? undefined : edges[ordinal]);
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="text-base font-semibold">
        {r.candidate.drug_name} ({r.candidate.drug_ec_id}; form {pinText(r.candidate.form)}) → {disease?.name} ({disease?.mondo_id}
        {disease !== undefined && (
          <>
            ; subtype {disease.subtype.members.join(", ") || "none"}, subtype resolvable {String(disease.subtype.subtype_resolvable)}
          </>
        )}
        ) → {locked?.proposed_effect ?? r.lead.proposed_effect} → {pinText(locked?.endpoint ?? r.lead.endpoint)}
      </h3>
      <p>
        Review {review.seq} of {reviews.length}, recorded {review.created_at} <Id id={review.review_id} />
      </p>
      <WhyRetrieved edges={edges} dossier={dossier} place={place} />
      <div className="grid grid-cols-2 gap-3">
        <SideView title="Support" edge={at(r.strongest.support)} none={null} place={place} />
        <SideView title="Strongest applicable contradiction" edge={at(r.strongest.contradiction)} none={r.strongest.none_reason} place={place} />
      </div>
      {r.benefit_and_harm_same_study.length > 0 && (
        <section>
          <h4 className="font-medium">Benefit and harm in the same study</h4>
          <ul className="ml-4 list-disc">
            {r.benefit_and_harm_same_study.map((key) => (
              <li key={key}>{key}</li>
            ))}
          </ul>
        </section>
      )}
      <p>Independent studies: {candidate?.support.independent_observations ?? "none reviewed"}</p>
      <SourcesView sources={r.sources} />
      <section>
        <h4 className="font-medium">Unknowns</h4>
        <ul className="ml-4 list-disc">
          {r.unknowns.map((u) => (
            <li key={`${u.kind}:${u.text}`}>
              {u.kind}: {u.text}
            </li>
          ))}
        </ul>
      </section>
      <dl className="space-y-1">
        <Field label="Next check">{r.next_check.text}</Field>
        <Field label="Proposal">
          {r.proposal.verdict}, rule {r.proposal.rule}: {r.proposal.reasons.join("; ")} (a pinned rule&apos;s proposal; the decision is the human&apos;s)
        </Field>
        <Field label="Rule hashes">
          verdict {r.rules.verdict_sha256}, contradiction {r.rules.contradiction_sha256}, next check {r.rules.next_check_sha256}
        </Field>
        <Field label="Coverage">
          {r.coverage.state}
          {r.coverage.reasons.length > 0 && <>: {r.coverage.reasons.join("; ")}</>}
        </Field>
      </dl>
      {decision === undefined ? <p>No locked decision in this revision.</p> : <LockedDecision entry={decision} reviews={reviews} edges={dossier.edges} place={place} />}
      <section>
        <h4 className="font-medium">Edges of this review</h4>
        <ol className="ml-4 list-decimal">
          {edges.map((e) => (
            <li key={e.edge_id}>
              <EdgeLink edge={e} place={place} />
            </li>
          ))}
        </ol>
      </section>
      {candidate !== undefined && candidate.claims.length > 0 && (
        <ul className="space-y-2">
          {candidate.claims.map((claim) => (
            <ClaimView key={claim.claim_id} claim={claim} place={place} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The analogue transfer: the donor observations, then the prediction block apart from them; a rejection with its reason, no replacement drug. */
function TransferView({ transfer, dossier, place }: { transfer: Transfer; dossier: DossierV2; place: Place }) {
  const t = transfer.transfer;
  const side = (title: string, s: typeof t.support) => {
    const found = dossier.edges.find((e) => e.edge_id === s.edge_id);
    return (
    <div className="space-y-1 rounded border p-2">
      <h5 className="font-medium">{title}</h5>
      {found === undefined ? <p>none</p> : <EdgeLink edge={found} place={place} />}
      {s.context !== null && (
        <dl className="space-y-1">
          <Field label="Population">{s.context.population}</Field>
          <Field label="Design">{s.context.design.join(", ")}</Field>
          <Field label="Endpoint">{pinText(s.context.endpoint)}</Field>
        </dl>
      )}
      <p>{s.reason}</p>
    </div>
    );
  };
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="text-base font-semibold">
        Analogue transfer: profile {t.profile.profile_id} → donor {t.card.disease.omim_id} → {t.drug?.drug_name ?? "no donor drug"}
        {t.drug !== null && <> ({t.drug.drug_ec_id})</>}
      </h3>
      <p>
        <Id id={transfer.transfer_id} /> recorded {transfer.created_at}
      </p>
      <section className="space-y-2">
        <h4 className="font-medium">Observations in the donor</h4>
        <Field label="Donor endpoint">
          {t.donor_endpoint.kind}: {t.donor_endpoint.reason}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {side("Best supporting observation", t.support)}
          {side("Best counter-observation", t.counter)}
        </div>
        <Field label="Missing link">
          {t.missing_link.kind}: {t.missing_link.text}
        </Field>
      </section>
      <section data-section="prediction" className="space-y-1 rounded border border-dashed p-2">
        <h4 className="font-medium">Prediction ({t.prediction.label})</h4>
        <p>
          Resemblance score {t.prediction.resemblance.score} (profile to disease {t.prediction.resemblance.profile_to_disease}, disease to profile{" "}
          {t.prediction.resemblance.disease_to_profile})
        </p>
      </section>
      <dl className="space-y-1">
        <Field label="Decision">{t.decision.state}</Field>
        {t.decision.rejection !== null && (
          <Field label="Rejection">
            Rejected: {t.decision.rejection}: {t.decision.reason}
          </Field>
        )}
        {t.decision.rejection === null && <Field label="Reason">{t.decision.reason}</Field>}
        <Field label="What would change it">{t.decision.what_would_change}</Field>
        <Field label="Decided by">{pinText(t.decided_by)}</Field>
      </dl>
    </section>
  );
}

/** What a page shows instead of a body that fails checkRender: the error alone. */
export function RenderCheckFailed({ message }: { message: string }) {
  return (
    <main className="mx-auto max-w-4xl p-6 text-sm">
      <section role="alert" data-render-error className="rounded border border-red-500 p-3">
        Render check failed: {message}
      </section>
    </main>
  );
}

/** One stored revision 2 body, after checkRender: a mismatch renders the error block alone, never a partial view. */
export function DossierV2View({ runId, dossier }: { runId: string; dossier: DossierV2 }) {
  try {
    checkRender(dossier);
  } catch (error) {
    if (!(error instanceof DossierError)) throw error;
    return <RenderCheckFailed message={error.message} />;
  }
  const place: Place = { runId, revision: dossier.revision };
  const run = dossier.dossier_run?.dossier_run;
  // Each candidate's newest review (reviews are in candidate, seq order).
  const newest = [...new Map(dossier.dossier_reviews.map((v) => [v.candidate_id, v])).values()];
  const order = new Map((run?.selection.selected ?? []).map((s, n) => [s.candidate_id, n]));
  newest.sort((a, b) => (order.get(a.candidate_id) ?? Infinity) - (order.get(b.candidate_id) ?? Infinity));
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 text-sm">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Dossier for {dossier.run.disease}</h1>
        <dl className="space-y-1">
          <Field label="Revision">{dossier.revision} (schema revision 2)</Field>
          <Field label="Registry entries up to">{dossier.as_of_seq}</Field>
          <Field label="Records as of">{dossier.records_as_of ?? "no records"}</Field>
          <Field label="Licences shown">{dossier.options.rights.licences.join(", ") || "none"}</Field>
          <Field label="Counts">
            {dossier.counts.candidates} candidates, {dossier.counts.dossier_reviews} reviews, {dossier.counts.edges} edges, {dossier.counts.trial_searches} trial
            searches, {dossier.counts.literature_traces} literature traces, {dossier.counts.passages} passages ({dossier.counts.passages_omitted} omitted),{" "}
            {dossier.counts.transfers} transfers, {dossier.counts.entries} entries
          </Field>
        </dl>
      </header>
      {run === undefined ? (
        <p>No dossier run in this revision.</p>
      ) : (
        <p>
          {run.selection.selected.length} of {run.selection.n_eligible} eligible candidates selected ({run.selection.basis})
          {run.selection.abstain_reason !== null && <>; abstain: {run.selection.abstain_reason}</>}
        </p>
      )}
      {newest.map((v) => (
        <CandidateDossier key={v.review_id} review={v} dossier={dossier} place={place} />
      ))}
      {run !== undefined && (
        <section className="space-y-1">
          <h2 className="text-base font-semibold">Not selected</h2>
          {run.selection.not_selected.length === 0 ? (
            <p>None.</p>
          ) : (
            <ul className="ml-4 list-disc">
              {run.selection.not_selected.map((n) => (
                <li key={n.candidate_id}>
                  {n.drug_ec_id}, rank {n.rank}: {n.reason} <Id id={n.candidate_id} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {dossier.transfers.map((t) => (
        <TransferView key={t.transfer_id} transfer={t} dossier={dossier} place={place} />
      ))}
      <section className="space-y-1">
        <h2 className="text-base font-semibold">Omitted</h2>
        <ul className="ml-4 list-disc">
          {dossier.omitted.map((o) => (
            <li key={o.evidence_id}>
              Evidence <Id id={o.evidence_id} />: {o.reason}
            </li>
          ))}
          {dossier.literature_traces.flatMap((t) =>
            t.passages
              .filter((p) => p.omitted !== null)
              .map((p) => (
                <li key={`${t.trace_id}:${p.pmid}:${p.passage_index}`}>
                  PMID {p.pmid} passage {p.passage_index}: {p.omitted}
                </li>
              ))
          )}
        </ul>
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
