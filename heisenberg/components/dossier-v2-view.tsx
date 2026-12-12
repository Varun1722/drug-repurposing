import Link from "next/link";
import { ClaimView, Corrections, DecisionView, Field, Id, OtherCandidate, OutcomeView, pinText, type Place } from "@/components/dossier-view";
import type { RunManifestV1 } from "@/lib/candidate-records";
import type { DossierV2 } from "@/lib/dossier-export";
import { checkRender } from "@/lib/dossier-export-v2";
import { DossierError, OVERRIDE_PREFIX } from "@/lib/dossier-registry";
import { LICENCES_BY_SOURCE } from "@/lib/evidence-records";

// The readable view of one stored schema revision 2 body (010c4, D5): rendered only after checkRender passes, under
// fixed labels from the parsed export; no generated prose, no fetch. Every text is the stored one, escaped by React.

type Review = DossierV2["dossier_reviews"][number];
type Edge = DossierV2["edges"][number];
type Entry = DossierV2["entries"][number];
type Transfer = DossierV2["transfers"][number];
type Sources = Review["review"]["sources"];

const SOURCE_NAMES = ["trials", "support", "contrary"] as const;
const HALT_FAILED = "stopped: halt_failed";
const STATUS_CHECK_FAILED = "status check failed";

const pointerHref = (place: Place, edgeId: string) => `/research-center/runs/${place.runId}/pointer/${edgeId}?revision=${place.revision}`;

/** Whether a carried search or trace ended because its halt read failed (a request or the discovery stopped with halt_failed). */
function haltFailed(recordId: string | null, dossier: DossierV2): boolean {
  const search = dossier.trial_searches.find((t) => t.search_id === recordId)?.search;
  if (search !== undefined) return search.requests.some((r) => r.reason === HALT_FAILED);
  const trace = dossier.literature_traces.find((t) => t.trace_id === recordId)?.trace;
  return trace !== undefined && (trace.requests.some((r) => r.reason === HALT_FAILED) || trace.discovery.reason === HALT_FAILED);
}

/**
 * A review's stored strings in the page's words: a halt read that failed reads "status check failed" (the run was not
 * stopped), both where the review names it and where a source whose carried record halted that way names its own state.
 */
function wordsOf(sources: Sources, dossier: DossierV2): (text: string) => string {
  const swaps: [string, string][] = [];
  for (const n of SOURCE_NAMES) {
    const s = sources[n];
    if (s.completed || s.state === HALT_FAILED || !haltFailed(s.record_id, dossier)) continue;
    for (const prefix of [`${n}: `, `${n} (`, `${n} search `]) swaps.push([`${prefix}${s.state}`, `${prefix}${STATUS_CHECK_FAILED}`]);
  }
  swaps.push([HALT_FAILED, STATUS_CHECK_FAILED]);
  return (text) => swaps.reduce((t, [from, to]) => t.replaceAll(from, to), text);
}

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
  // The stage 1 table a rank is taken in: the candidate's manifest's coverage of the candidates list.
  const population = (e: Edge) => {
    const p = e.edge.pointer;
    if (p.kind === "overlap_field") {
      const rows = dossier.overlap_records.find((o) => o.overlap_record_id === p.record_id)?.record.result.rows.length;
      return `among ${rows ?? "?"} treatment-overlap rows`;
    }
    const source = p.kind === "candidate_field" ? p.path?.[0] : undefined;
    if (source !== "matrix" && source !== "txgnn") return null;
    const manifestId = dossier.candidates.find((c) => c.candidate_id === p.record_id)?.manifest_id;
    // Checked against the manifest schema by the export's rebuild.
    const manifest = dossier.manifests.find((m) => m.manifest_id === manifestId)?.manifest as RunManifestV1 | undefined;
    const counts = manifest?.envelope.coverage?.candidates;
    if (counts === undefined) return "population not recorded";
    return source === "matrix" ? `among ${counts.both + counts.matrix_only} candidates MATRIX scored` : `among ${counts.both + counts.txgnn_only} candidates TxGNN scored (exploratory)`;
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

/** Why no support is shown: the support search's gaps, as the review words the contradiction's (never "none" for a search that did not run). */
function noSupportReason(r: Review["review"], say: (text: string) => string): string {
  const s = r.sources.support;
  const parts = [
    ...(s.completed ? [] : [say(`support search ${s.state}`)]),
    ...(r.claims.support.unconfirmed_passages > 0 ? [`${r.claims.support.unconfirmed_passages} support passages await confirmation`] : []),
    ...(s.unread.length > 0 ? [`${s.unread.length} support records unread`] : []),
  ];
  return parts.length === 0 ? "no confirmed supporting passage in the searches below" : `no confirmed support, but: ${parts.join("; ")}`;
}

function SourcesView({ sources, say }: { sources: Sources; say: (text: string) => string }) {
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
                {say(`${n}: ${sources[n].state}`)}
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

function LockedDecision({ entry, dossier, place }: { entry: Entry; dossier: DossierV2; place: Place }) {
  const d = entry.entry;
  if (d.kind !== "decision") return null;
  const review = d.schema_version === 2 ? dossier.dossier_reviews.find((v) => v.review_id === d.cites.review_id) : undefined;
  // An override names what it overrode: the cited review's proposal.
  const overridden = review !== undefined && review.review.proposal.verdict !== d.verdict ? review : undefined;
  const outcomes = dossier.entries.filter((e) => e.refers_to === entry.entry_id && e.entry.kind === "outcome");
  const candidate = dossier.candidates.find((c) => c.candidate_id === entry.candidate_id);
  return (
    <section className="space-y-1">
      <h4 className="font-medium">Locked decision</h4>
      <dl className="space-y-1">
        <Field label="Entry">
          entry {entry.seq}, recorded {entry.recorded_at} <Id id={entry.entry_id} />
        </Field>
        <Field label="Verdict">{d.verdict}</Field>
        <Field label="Statement">{d.statement}</Field>
        {overridden === undefined ? (
          <Field label="Rationale">{d.rationale}</Field>
        ) : (
          <Field label="Override">
            of review {overridden.seq}&apos;s proposal ({overridden.review.proposal.verdict}, rule {overridden.review.proposal.rule}). Override reason:{" "}
            {d.rationale.startsWith(OVERRIDE_PREFIX) ? d.rationale.slice(OVERRIDE_PREFIX.length).trim() : d.rationale}
          </Field>
        )}
        {d.schema_version === 2 && (
          <>
            <Field label="Cited review">
              {review === undefined ? "not in this revision" : `review ${review.seq}`} <Id id={d.cites.review_id} />
            </Field>
            <Field label="Cited edges">
              <ul>
                {d.cites.edge_ids.map((id) => {
                  const edge = dossier.edges.find((e) => e.edge_id === id);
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
      <Corrections entry={entry} entries={dossier.entries} />
      {outcomes.map((o) => (
        <OutcomeView key={o.entry_id} entry={o} entries={dossier.entries} candidate={candidate} place={place} />
      ))}
    </section>
  );
}

/** One candidate's dossier: its newest review, every review's edges, and its locked decision. */
function CandidateDossier({ review, dossier, place }: { review: Review; dossier: DossierV2; place: Place }) {
  const r = review.review;
  const candidate = dossier.candidates.find((c) => c.candidate_id === review.candidate_id);
  const edges = dossier.edges.filter((e) => e.review_id === review.review_id);
  const reviews = dossier.dossier_reviews.filter((v) => v.candidate_id === review.candidate_id);
  const decisions = dossier.entries.filter((e) => e.candidate_id === review.candidate_id && e.entry.kind === "decision");
  const locked = decisions[0]?.entry.kind === "decision" ? decisions[0].entry : undefined;
  const disease = dossier.dossier_run?.dossier_run.disease;
  const at = (ordinal: number | null) => (ordinal === null ? undefined : edges[ordinal]);
  const say = wordsOf(r.sources, dossier);
  const endpoint = locked?.endpoint ?? r.lead.endpoint;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="text-base font-semibold">
        {r.candidate.drug_name} ({r.candidate.drug_ec_id}; form {pinText(r.candidate.form)}) → {disease?.name} ({disease?.mondo_id}
        {disease !== undefined && (
          <>
            ; subtype {disease.subtype.members.join(", ") || "none"}, subtype resolvable {String(disease.subtype.subtype_resolvable)}
          </>
        )}
        ) → proposed effect: {locked?.proposed_effect ?? r.lead.proposed_effect} → endpoint:{" "}
        {endpoint.state === "pinned" ? endpoint.value : `unknown (${pinText(endpoint)})`}
      </h3>
      <p>
        Review {review.seq} of {reviews.length}, recorded {review.created_at} <Id id={review.review_id} />
      </p>
      <WhyRetrieved edges={edges} dossier={dossier} place={place} />
      <div className="grid grid-cols-2 gap-3">
        <SideView title="Support" edge={at(r.strongest.support)} none={noSupportReason(r, say)} place={place} />
        <SideView
          title="Strongest applicable contradiction"
          edge={at(r.strongest.contradiction)}
          none={r.strongest.none_reason === null ? null : say(r.strongest.none_reason)}
          place={place}
        />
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
      <p>Independent supporting studies: {candidate?.support.independent_observations ?? "none reviewed"}</p>
      <SourcesView sources={r.sources} say={say} />
      <section>
        <h4 className="font-medium">Unknowns</h4>
        <ul className="ml-4 list-disc">
          {r.unknowns.map((u) => (
            <li key={`${u.kind}:${u.text}`}>
              {u.kind}: {say(u.text)}
            </li>
          ))}
        </ul>
      </section>
      <dl className="space-y-1">
        <Field label="Next check">{say(r.next_check.text)}</Field>
        <Field label="Proposal">
          {r.proposal.verdict}, rule {r.proposal.rule}: {r.proposal.reasons.map(say).join("; ")} (a pinned rule&apos;s proposal; the decision is the human&apos;s)
        </Field>
        <Field label="Rule hashes">
          verdict {r.rules.verdict_sha256}, contradiction {r.rules.contradiction_sha256}, next check {r.rules.next_check_sha256}
        </Field>
        <Field label="Coverage">
          {r.coverage.state}
          {r.coverage.reasons.length > 0 && <>: {r.coverage.reasons.map(say).join("; ")}</>}
        </Field>
      </dl>
      {decisions.length === 0 && <p>No locked decision in this revision.</p>}
      {decisions.map((e) => (
        <LockedDecision key={e.entry_id} entry={e} dossier={dossier} place={place} />
      ))}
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
  const basis = dossier.edges.find((e) => e.edge_id === t.donor_endpoint.basis);
  const side = (title: string, name: "support" | "counter") => {
    const s = t[name];
    const found = dossier.edges.find((e) => e.edge_id === s.edge_id);
    return (
    <div className="space-y-1 rounded border p-2">
      <h5 className="font-medium">{title}</h5>
      {found === undefined ? <p>none</p> : <EdgeLink edge={found} place={place} />}
      {s.context !== null && (
        <dl className="space-y-1">
          <Field label="Population">{s.context.population ?? `omitted: ${transfer.omitted.find((o) => o.path[0] === name)?.reason}`}</Field>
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
          {basis !== undefined && (
            <>
              {" "}
              (basis: <EdgeLink edge={basis} place={place} />)
            </>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {side("Best supporting observation", "support")}
          {side("Best counter-observation", "counter")}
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
  const reviewed = new Set(newest.map((v) => v.candidate_id));
  const unreviewedSelected = (run?.selection.selected ?? []).filter((s) => !reviewed.has(s.candidate_id));
  // Candidates the registry or 007b claims speak of without a review (a 009-style run, or a review step that failed).
  const withEntries = new Set(dossier.entries.map((e) => e.candidate_id));
  const unreviewed = dossier.candidates.filter((c) => !reviewed.has(c.candidate_id) && (c.claims.length > 0 || withEntries.has(c.candidate_id)));
  const unreviewedDecisions = dossier.entries.filter((e) => e.entry.kind === "decision" && !reviewed.has(e.candidate_id));
  const decided = new Set(unreviewedDecisions.map((e) => e.candidate_id));
  const terms = new Map<string, { source: string; licence: string; attribution: string }>();
  for (const t of dossier.trial_searches) terms.set(`clinicaltrials_gov:${t.search.terms.licence}`, { source: "clinicaltrials_gov", ...t.search.terms });
  for (const t of dossier.literature_traces) for (const x of t.trace.terms) terms.set(`${x.source}:${x.licence}`, x);
  if (dossier.counts.passages > 0) terms.set("pubmed_record", { source: "pubmed_record", licence: LICENCES_BY_SOURCE.pubmed_record.licences.join(", "), attribution: LICENCES_BY_SOURCE.pubmed_record.attribution });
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
      {unreviewedSelected.length > 0 && (
        <section className="space-y-1">
          <h2 className="text-base font-semibold">Selected without a review</h2>
          <ul className="ml-4 list-disc">
            {unreviewedSelected.map((s) => (
              <li key={s.candidate_id}>
                {s.drug_name} ({s.drug_ec_id}): no review in this revision <Id id={s.candidate_id} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {unreviewedDecisions.map((e) => (
        <DecisionView key={e.entry_id} entry={e} dossier={dossier} place={place} />
      ))}
      {unreviewed.some((c) => !decided.has(c.candidate_id)) && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold">Candidates without a review or a locked prediction</h2>
          <ul className="space-y-3">
            {unreviewed
              .filter((c) => !decided.has(c.candidate_id))
              .map((c) => (
                <OtherCandidate key={c.candidate_id} candidate={c} place={place} />
              ))}
          </ul>
        </section>
      )}
      {run !== undefined && (
        <section className="space-y-1">
          <h2 className="text-base font-semibold">Not selected</h2>
          {run.selection.not_selected.length === 0 ? (
            <p>None.</p>
          ) : (
            <ul className="ml-4 list-disc">
              {run.selection.not_selected.map((n) => (
                <li key={n.candidate_id}>
                  {dossier.candidates.find((c) => c.candidate_id === n.candidate_id)?.row.drug_name ?? n.drug_ec_id} ({n.drug_ec_id}), rank {n.rank}: {n.reason}{" "}
                  <Id id={n.candidate_id} />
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
        {dossier.omitted.length === 0 && dossier.counts.passages_omitted === 0 && dossier.transfers.every((t) => t.omitted.length === 0) && <p>None.</p>}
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
          {dossier.transfers.flatMap((t) =>
            t.omitted.map((o) => (
              <li key={`${t.transfer_id}:${o.path.join(".")}`}>
                Transfer <Id id={t.transfer_id} /> {o.path.join(".")}: {o.reason}
              </li>
            ))
          )}
        </ul>
      </section>
      <section className="space-y-1">
        <h2 className="text-base font-semibold">Sources and terms</h2>
        {terms.size === 0 ? (
          <p>None.</p>
        ) : (
          <ul className="ml-4 list-disc">
            {[...terms.entries()].map(([key, x]) => (
              <li key={key}>
                {x.source} ({x.licence}): {x.attribution}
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
