# Upstream rate limits: PubChem, ChEMBL and RCSB under many users

Written 2026-11-30. Status of each layer is at the bottom; update it as work lands.

## The problem

The structures step (`heisenberg/app/api/structures/route.ts`) and the expansion step (`app/api/expand/route.ts`)
turn every drug and protein of a run into calls to three public services. Those services limit the **client**,
and on Vercel every user's lookups leave from the same servers, so all users share one budget.

| Service | Published limit | What happens above it |
|---|---|---|
| PubChem PUG REST | 5 requests/s, 400/min, 300 s of server time/min. "We cannot offer API keys or whitelists." | 503 `ServerBusy`; a client that keeps exceeding is **blocked for a period** (Kim et al., NAR 2018) |
| RCSB PDB Search and Data APIs | 500 requests per 10 s (lowered 2025-09-04) | 429 |
| ChEMBL web services | not published as a number; fair use | throttling |

Sources: <https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest> (usage policy), <https://pmc.ncbi.nlm.nih.gov/articles/PMC6030920/>
(throttling and blocking), <https://groups.google.com/a/rcsb.org/g/api/c/gze0bmJ2QiA> (RCSB limit), OWASP API4:2023
Unrestricted Resource Consumption (cap array sizes and third-party calls).

**Cost of one run today.** The four recorded reviews had 16 to 31 proteins and up to 151 drugs / 147 drug-protein
pairs. Each pair is a PubChem name lookup (1 to 4 calls, one per name variant), and the same drug is looked up again
for every protein it is listed under (audit issue 8). ChEMBL is asked once per distinct InChIKey within a request.
So one large run needs at least ~150 PubChem calls: about 30 s of the whole server's PubChem budget. Ten users at once
need about 5 minutes, while the structures route has 120 s. The recorded runs already saw 6 to 25 PubChem 503s each.

**A cap hole (found by the 2026-11-30 security review).** The route caps proteins (100) and drugs (500), but the work
grows with drug-protein pairs: one drug may list all 100 proteins, so 500 drugs could mean 50,000 lookups, and
duplicate protein names are not merged.

## The solution: three layers, cheapest first

### Layer 1: make fewer calls
1. **Cap the real fan-out.** Merge duplicate protein names, then refuse (400) more than 1,000 drug-protein pairs per
   call (real peak 147).
2. **One lookup per drug per request.** Look each distinct drug name up once and share the result across the
   proteins that list it (as `stageLookup` already does for ChEMBL).
3. **A shared lookup cache in Postgres** (Neon, already in use): table `lookup_cache (source, key, value, expires_at)`.
   - Cached: PubChem name to compound (CID, SMILES, InChIKey), 30 days; a name PubChem does not know, 7 days;
     ChEMBL InChIKey to development stage, 30 days.
   - Never cached: failures (an outage must not be remembered as "not found").
   - If the database is unavailable the lookups run live: the cache only ever saves calls, it never blocks a run.
   - Different users and diseases keep hitting the same drugs (EGFR inhibitors, metformin, aspirin), so a warm cache
     turns most lookups into one quick database read.
4. **Batch ChEMBL.** The API filters with `molecule_structures__standard_inchi_key__in=`, so the stages of up to 50
   compounds come back in one call instead of 50. (PubChem name lookups take one name per call, which is why the
   cache matters most there; PubChem property lookups by CID do accept lists.)

### Layer 2: pace what remains with one shared limiter per service
An in-memory limiter does not work on Vercel: each request may run in a different instance. The limiter must live in
shared storage. Option A: a token bucket per service in Postgres (one quick extra query per call, no new service;
fine at these low rates). Option B: Upstash Redis with `@upstash/ratelimit` (built for serverless, faster, one more
service). Target rates: PubChem 4/s, RCSB about 20/s. Also read PubChem's `X-Throttling-Control` header and slow down
at Yellow or Red. With this, bursts queue instead of failing or getting the server blocked.

### Layer 3: run the lookups in the background
With pacing, many users' uncached lookups can take longer than a request may run. Make "fetch structures" a background
job with progress, like docking already is, on the workflow engine planned in `roadmap.md` section 2 (Inngest, DBOS or
Vercel Workflow). Inngest, for example, has account-wide concurrency keys ("at most N PubChem steps at once, across all
users") with fair queueing per user. Do this together with the durable-run item, when there is real concurrent use.

## Status

| Layer | Item | Status |
|---|---|---|
| 1 | Cap drug-protein pairs (1,000), merge duplicate proteins, refuse all-blank proteins | done 2026-11-30 |
| 1 | One lookup per drug per request; each protein streams as soon as its own drugs are resolved | done 2026-11-30 |
| 1 | Shared lookup cache in Postgres (migration `0002`), each answer stored as it arrives, expired rows purged | done 2026-11-30 |
| 1 | Batch ChEMBL stage lookups (50 per call) | done 2026-11-30 |
| 1 | Pace one request's PubChem lookups: 3 at a time, at least 750 ms each, so at most 4 lookups/s (a lookup of an unknown name tries up to 4 spellings 250 ms apart, so requests can briefly run higher) | done 2026-11-30 |
| 2 | Shared limiter per service | planned: Inngest `throttle` and `concurrency` per service, with slice 008 (replaces Options A and B) |
| 3 | Background structures job | planned: an Inngest step, with slice 008 |

Where it lives: `lib/lookups.ts` (resolvers), `lib/lookup-cache.ts` (cache), `lib/chembl.ts` `lookupStages` (batch),
`app/api/structures/route.ts` and `app/api/expand/route.ts` (callers). Tests: `tests/lookups.test.ts`,
`tests/structures-matching.test.ts`, `tests/stage-routes.test.ts`, `tests/chembl.test.ts`.

**Trade-offs to know.**
- The cache key is the name NFKC-normalized, trimmed, lowercased, with spacing collapsed, and PubChem is sent
  exactly that key (its name search and the `CID_` check ignore case). Every spelling that shares a key must get
  the same answer, because a cached answer is shared by all users: otherwise the first spelling to arrive would
  decide it for everyone (the 2026-11-30 security reviews found this with `cid_2244` versus `CID_2244` and with
  Unicode case folding; fixed and tested).
- **Accepted risk (timing):** a cached name answers faster, so a user could infer that *someone* looked up a given
  drug name in the last 30 days. Nothing else leaks: not who, nor which run or disease, and the cached data is
  PubChem's public record. Padding cache hits to the uncached time would remove it but make every warm run as slow
  as a cold one; scoping the cache per user would remove the sharing that is the point. Revisit if the app ever
  holds confidential compound names (for example a company's own pipeline): then cache per organisation.
- A failed ChEMBL batch call costs every drug in that batch its stage (they stay in the run as "unknown", with a
  warning); after one failed batch no more are sent in that request. A failed withdrawal check costs only its drug.
- Pacing is per request: many users at once can still exceed PubChem's limit together. That is layer 2.
- A cold run is slower than before (it was unbounded and drew 503s): at 4 lookups/s, 150 distinct drugs take about
  40 s. The structures route allows 120 s, so about 450 uncached drugs is the practical ceiling for one call; answers
  found before a cut-off are cached, so a retry continues. Layer 3 removes the time limit.
- Not measured yet: the cache hit rate in real use.
