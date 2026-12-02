# GNINA docking worker (Modal)

Serverless CPU replacement for the old GPU-based docking worker. See
`gnina_worker.py` for the docking logic and API contract, and `Dockerfile`
for how the gnina binary gets into the image.

## How the image works

`gnina_worker.py` builds its image with `modal.Image.from_dockerfile(...)` on the `Dockerfile` next to it.
That Dockerfile:

1. Installs `nvidia-cudnn-cu12`, `nvidia-cublas-cu12`, `nvidia-cusparse-cu12`,
   `nvidia-cufft-cu12`, `nvidia-cusolver-cu12`, `nvidia-cuda-runtime-cu12`
   from PyPI (the same wheels PyTorch's own `cu12` build depends on) and
   collects just their `.so` files into `/usr/local/lib/cuda-libs`.
2. Downloads gnina's official prebuilt release binary
   (`gnina.cuda12.8.static` — openbabel/boost/libtorch are statically linked
   into it) straight from GitHub Releases.
3. Fetches the prebuilt `fpocket` binary from the conda-forge channel via
   `micromamba` (a single static binary, no Python/conda install of its own)
   and copies just that binary + its resolved runtime libs into the image.
   `fpocket` isn't packaged for Debian/apt, and its own upstream source
   (last touched years ago) fails to compile under GCC 14's default
   strictness — an old `strcpy(&some_array, ...)` pattern that older GCC
   only warned about is a hard error now. The conda-forge package sidesteps
   that entirely.

No CUDA base image, no GPU, no driver anywhere in the build. The binary is
still dynamically linked against those 7 CUDA/cuDNN libraries (confirmed via
`ldd`) even though `--no_gpu` never touches a GPU, so they have to be present
for the process to start — but that's ~1.5GB of PyPI wheels, not a 60GB+
CUDA devel image.

**This was validated end-to-end** (see chat history / session notes):
`gnina --no_gpu` docking gnina's own 184L reference ligand/receptor pair
inside a container with zero GPU or driver present, using this exact
Dockerfile — 9 poses, real CNN pose scores, no CUDA/driver errors.

## Deploy

```bash
pip install modal
modal setup   # one-time auth
modal deploy services/docking/gnina_worker.py
```

Run this from the repo root. The Dockerfile is found next to the script, so the
working directory does not matter.

The first deploy builds the Dockerfile stage on Modal's build infrastructure
(downloads the CUDA pip wheels + the gnina binary — a few minutes, one-time
cost). Modal caches that image; later deploys only rebuild if `Dockerfile`
or the `pip_install` line changes. This prints one URL:

- `https://<workspace>--gnina-worker-job-api.modal.run` — the async
  submit/poll job queue (`/submit`, `/status/{job_id}`) used by the Next.js
  app. Set as `GNINA_JOB_API_URL` in `.env`. Unauthenticated by design (see
  below) — anyone with this URL can submit/poll jobs.

An earlier version also served a synchronous `dock` endpoint
(`gnina-worker-dock`). It is gone from the code; redeploying stops serving it.

## Async job queue (`/submit`, `/status/{job_id}`)

The Next.js app's dock UI can run many ligands across several targets, well
past what a Vercel serverless function is allowed to stay open for. So the app
does not hold a connection open:

1. `POST /submit` with `{targets, round}` (the `app/api/dock` body) — validates the batch (`MAX_TARGETS_PER_JOB=10`,
   `MAX_LIGANDS_PER_JOB=50`, both in `gnina_worker.py`; the web app splits bigger
   runs into several jobs with `heisenberg/lib/dock-batches.ts`, and a web test
   checks that its copy of the two numbers matches), spawns
   `run_docking_job` in the background via `.spawn()`, and returns
   `{jobId}` immediately.
2. `GET /status/{job_id}?since=N` — returns `{events, nextIndex, done}`,
   where `events` is every event appended since index `N`. Poll this on an
   interval until `done` is `true`.

`run_docking_job` writes progress into a `modal.Dict` (`gnina-dock-jobs`) as
it processes each target, so `/status` can return partial results while the
job is still running — mirroring the `progress` / `target_complete` /
`complete` / `error` events the old SSE route used to stream.

Both endpoints are unauthenticated by design — anyone with the URL can
submit/poll jobs. `/submit` triggers background compute the
caller doesn't have to wait on, which is an easy endpoint to abuse if
left open, so the only backstops are `MAX_TARGETS_PER_JOB`,
`MAX_LIGANDS_PER_JOB`, and a hard `JOB_TIMEOUT_SECONDS=3600` ceiling on
`run_docking_job` itself. If abuse becomes a real problem, the endpoint
previously required an `X-Gnina-Auth` header checked against a Modal
secret — see git history on this file to reinstate it.

## Local test / iteration

```bash
modal serve services/docking/gnina_worker.py
```

gives a temporary URL for iterating without a full deploy.

## Smoke test the deployed endpoint

```bash
python3 - <<'EOF'
import base64, json, time, urllib.request

BASE = "https://<workspace>--gnina-worker-job-api.modal.run"
pdb_b64 = base64.b64encode(open("path/to/receptor.pdb", "rb").read()).decode()
body = {
    "round": 1,
    "targets": [{
        "protein": "test",
        "pdbContentB64": pdb_b64,
        "ligands": [{"name": "ethanol", "smiles": "CCO"}],
    }],
}

def call(url, data=None):
    req = urllib.request.Request(
        url,
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Content-Type": "application/json"},
    )
    return json.loads(urllib.request.urlopen(req).read())

job_id = call(f"{BASE}/submit", body)["jobId"]
since, done = 0, False
while not done:
    time.sleep(5)
    status = call(f"{BASE}/status/{job_id}?since={since}")
    for event in status["events"]:
        print(json.dumps(event)[:300])
    since, done = status["nextIndex"], status["done"]
EOF
```

A finished job has a `target_complete` event with the ligand's scores and a
final `complete` event. The job events do not report which box tier was used
(see below).

### The three scores

Each ligand in those events carries the three numbers GNINA gives its best
pose, under these names (`GNINA_SCORE_PROPERTIES` in `gnina_worker.py`):

| Event field    | GNINA property      | Meaning |
|----------------|---------------------|---------|
| `poseScore`    | `CNNscore`          | 0 to 1. The CNN's estimate that the pose is a good one, i.e. within 2 Å RMSD of a true binding pose (GNINA 1.0 paper, Methods). It rates the pose, not how well the drug binds. Poses and ligands are ranked by it. |
| `cnnAffinity`  | `CNNaffinity`       | The CNN's predicted binding affinity as a pK (GNINA 1.0 paper, Methods). Higher = tighter predicted binding. |
| `vinaAffinity` | `minimizedAffinity` | The Vina-style score after minimisation. kcal/mol by Vina/smina convention, more negative = tighter. The GNINA README and the 1.0 and 1.3 papers do not state this unit, so it is the convention, not something checked against GNINA's own text. |

A number GNINA did not write is `null`, never `0`. If GNINA writes no pose
score for any pose of a ligand, that ligand fails with an error event instead
of getting one. Every pose in `allPoses` has the same three fields.

Before this change the events called the pose score `confidenceScore` and the
Vina score `confidenceRaw`, sent no CNN affinity, and turned a missing number
into `0.0`. The web app reads both shapes (`heisenberg/lib/saved-scores.ts`),
so the order is: **run the database migration (`pnpm db:migrate`), then deploy
the web app, then `modal deploy`**. A web build ahead of the database cannot
save results or reopen saved runs. A worker deployed before the web app sends
names the old web build does not read. Run `modal deploy` when no docking job
is in flight: a job that straddles the deploy can pair the old orchestrator with
new per-ligand containers (or the reverse), and the two use different result
keys, so that job ends in an error event.

Tests need neither Modal nor `gnina`:

```bash
uv run --python 3.11 --with pytest --with pydantic pytest services/docking/tests -q
```

## Binding-site box: 3-tier fallback

GNINA needs an explicit box to dock into (unlike DiffDock's blind search).
`gnina_worker.py` determines it per-request, trying each tier in order and
falling through on failure:

1. **`cocrystallized_ligand`** — parses `HETATM` records already in the
   receptor PDB, filters out crystallization artifacts (waters, ions,
   cryoprotectants, buffers, sugars, common cofactors — see
   `ARTIFACT_RESNAMES`), and boxes the largest qualifying residue with 4Å
   padding (GNINA/Vina's own `--autobox_add` default).
2. **`pocket_prediction`** — if no ligand qualifies, runs `fpocket` on the
   receptor and boxes its top-ranked (by druggability score) predicted
   pocket. If the binary is missing or fails for any reason, this tier is
   silently skipped (falls through to Tier 3) rather than breaking the
   request.
3. **`blind_docking`** — a padded box over the whole receptor. The original
   always-on behavior, now used only when both tiers above find nothing.

The box is computed entirely inside the worker from the PDB it already
receives. Because a tier that fails falls through silently (a missing `fpocket`
turns a pocket run into a blind one), the tier used is recorded with every
result; see the next section.

### What each result records about how it was produced (slice 002c)

Every result in a `target_complete` / `complete` event carries `settings`:

| Field | Meaning |
|---|---|
| `bindingSite.method` | `cocrystallized_ligand`, `pocket_prediction` or `blind_docking`: the tier that drew the box |
| `bindingSite.center`, `.size` | Box centre and size in Å, x y z, exactly as passed to GNINA |
| `bindingSite.ligand` | The co-crystallized residue name, else `null` |
| `bindingSite.pocketRank` | fpocket's number for the pocket used, else `null` |
| `exhaustiveness`, `seed` | GNINA's `--exhaustiveness` and `--seed` |
| `posesRequested` | `--num_modes` after clamping to 1–20 |
| `posesReturned` | Poses GNINA actually wrote; can be fewer than requested |
| `cnnMode`, `cnnScoring` | GNINA's `--cnn` and `--cnn_scoring` |
| `engine` | First line of `gnina --version`, or `null` if it could not be read |

`gnina_command` builds the GNINA command line from this same object, so what is
saved is what ran. The web app stores it in `docking_results.dock_settings`
(migration 0005) and shows the method in the results panel. A result from a
worker older than 002c, or a row saved before 0005, has no settings and shows
"Site unknown". Rollout order is the same as for the scores above: migration,
web, then `modal deploy`.

**Validated end-to-end on the deployed endpoint** against the sample PDBs in
`tests/fixtures/`: `8A27.pdb` (has a real co-crystallized ligand) → returns
`cocrystallized_ligand`; `2FMA.pdb` and `3QL9.pdb` (no qualifying ligand) →
return `pocket_prediction`. (Run locally without `fpocket` installed, the same
two fall through to `blind_docking`; the 002c tests rely only on `8A27.pdb`.)
`3QL9.pdb` specifically exercises the
modified-residue guard (`_modified_residue_names()`, parsed from `MODRES`
records) — it contains `M3L` (trimethyllysine), a modified amino acid
covalently bonded into the chain via `LINK` records, which would otherwise
be a false-positive "ligand" without that check.

## Resource sizing

Currently `cpu=2, memory=4096` on the `dock` function (see
`@app.function(...)` in `gnina_worker.py`). That was sized before real
per-target timing was available on Modal's own hardware — a tiny synthetic
test case (10-atom ligand) peaked around 360MB RSS and ~3.5 cores of
parallel search under `--cpu 4`. Re-measure once a real drug-repurposing
target is docked through this endpoint and tune from there rather than
over-provisioning up front. Modal bills per-second of actual CPU+RAM used
(~$0.047/core/hr, ~$0.008/GiB/hr as of this writing), not per-hour like a
VM, so idle time between requests costs nothing unless `min_containers` is
set to keep a container warm.
