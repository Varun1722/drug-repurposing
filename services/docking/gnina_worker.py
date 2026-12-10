"""
GNINA docking worker — Modal serverless CPU deployment.

Replaces the old GPU-based docking worker. Docks each ligand (given as a
SMILES string) against a protein receptor (given as a PDB file) using
GNINA's CPU-only CNN scoring (`--cnn fast`, `--no_gpu`).

Deploy (from the repo root; the Dockerfile is found next to this file, so the
working directory does not matter):
    modal deploy services/docking/gnina_worker.py

This prints one URL, the async job API (see `job_api` below): set it as
GNINA_JOB_API_URL in .env.

Binding site: the box is determined by a 3-tier fallback, each tier trying
the next only if the previous finds nothing:
    1. Co-crystallized ligand — parse HETATM records already in the
       receptor PDB, filter out crystallization artifacts (waters, ions,
       cryoprotectants, buffers, sugars, common cofactors), box the
       largest qualifying residue.
    2. Pocket prediction — run fpocket on the receptor and box its
       top-ranked (by druggability score) predicted pocket.
    3. Blind docking — a padded box over the whole receptor, same as the
       original always-blind behavior. Used only when both above fail.
"""

import base64
import functools
import gzip
import math
import re
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any, Callable

import modal
from pydantic import BaseModel

BOX_PADDING_ANGSTROM = 10.0
EXHAUSTIVENESS = 8
CNN_MODE = "fast"           # --cnn: which CNN model GNINA uses
CNN_SCORING = "rescore"     # --cnn_scoring: the CNN rescores Vina's final poses, it does not steer the search
SEED = 42
MAX_POSES = 20              # --num_modes ceiling
GNINA_TIMEOUT_SECONDS = 180
FPOCKET_TIMEOUT_SECONDS = 60

# Per-ligand Modal function timeout — matches the existing `dock` endpoint's
# budget (embed + 3-tier box search + gnina). The job orchestrator below
# processes targets sequentially (parity with the old Next.js loop) but
# ligands within a target concurrently, so a job's wall-clock time is
# bounded by num_targets * DOCK_LIGAND_TIMEOUT_SECONDS in the worst case.
DOCK_LIGAND_TIMEOUT_SECONDS = 600
# The web app splits a run into jobs that fit these two caps
# (heisenberg/lib/dock-batches.ts, DOCK_LIMITS). Change them together: a web
# test reads these lines and fails if the two copies differ.
MAX_TARGETS_PER_JOB = 10
MAX_LIGANDS_PER_JOB = 50
JOB_TIMEOUT_SECONDS = 3600  # hard ceiling on one job's total wall-clock time
POLL_FINISHED_SECONDS = 1.0  # between checks of the ligand calls: one cheap read each, and a cancel is seen within it

LIGAND_BOX_PADDING = 4.0   # GNINA/Vina's own --autobox_add default
POCKET_BOX_PADDING = 4.0
MIN_BOX_SIZE = 15.0        # floor per axis; a real binding pocket is rarely smaller
MIN_LIGAND_ATOMS = 6       # heavy-atom floor to count a HETATM group as "drug-like"

# Crystallization artifacts to exclude when looking for a real co-crystallized
# ligand: waters, ions, cryoprotectants/solvents, buffers, common sugars,
# common cofactors. Anything else with enough atoms is treated as a candidate.
ARTIFACT_RESNAMES = {
    "HOH", "WAT", "DOD",
    "SO4", "PO4", "NO3", "CL", "BR", "IOD", "FLC",
    "GOL", "EDO", "PEG", "PGE", "DMS", "MPD", "BME",
    "MES", "HED", "TRS", "EPE", "CIT", "ACT", "FMT",
    "NAG", "MAN", "BMA", "FUC", "GAL", "SIA", "BGC",
    "ZN", "MG", "CA", "FE", "CU", "MN", "CO", "NI", "NA", "K",
    "GDP", "GTP", "ADP", "ATP", "NAD", "FAD", "COA",
    "UNX", "UNL",
}

# See Dockerfile (next to this file) for how the gnina binary + its CUDA/cuDNN runtime
# libs get into the image (no GPU, no driver, no CUDA base image involved --
# validated by docking gnina's own 184L test ligand with zero GPU present).
image = modal.Image.from_dockerfile(str(Path(__file__).with_name("Dockerfile"))).pip_install(
    "rdkit", "fastapi[standard]"
)

app = modal.App("gnina-worker", image=image)

# Job store for the async submit/poll path (see run_docking_job / job_api
# below). Keyed by job_id -> {"events": [...], "done": bool}. Events are
# append-only and shaped exactly like the old SSE events the Next.js route
# used to stream, so the frontend's event-handling logic didn't need to
# change, only the transport (poll instead of a held-open connection).
jobs_dict = modal.Dict.from_name("gnina-dock-jobs", create_if_missing=True)


class LigandPayload(BaseModel):
    name: str
    smiles: str
    mechanism: str = ""
    fdaStatus: str = ""
    source: str = ""


class DockTargetPayload(BaseModel):
    protein: str
    pdbId: str | None = None
    pdbContentB64: str | None = None
    ligands: list[LigandPayload]


class SubmitRequest(BaseModel):
    targets: list[DockTargetPayload]
    round: int = 1


def _box_from_coords(
    xs: list[float], ys: list[float], zs: list[float], padding: float
) -> dict:
    """Centroid + padded bounding box from a set of atom coordinates, with a
    floor on each dimension so a small/planar group doesn't produce a box too
    tight for GNINA's search to be meaningful."""
    size_x = max((max(xs) - min(xs)) + 2 * padding, MIN_BOX_SIZE)
    size_y = max((max(ys) - min(ys)) + 2 * padding, MIN_BOX_SIZE)
    size_z = max((max(zs) - min(zs)) + 2 * padding, MIN_BOX_SIZE)
    return {
        "center_x": (min(xs) + max(xs)) / 2,
        "center_y": (min(ys) + max(ys)) / 2,
        "center_z": (min(zs) + max(zs)) / 2,
        "size_x": size_x,
        "size_y": size_y,
        "size_z": size_z,
    }


def _parse_pdb_atoms(pdb_path: Path, record_types: tuple[str, ...]) -> list[dict]:
    """Parse fixed-width PDB ATOM/HETATM lines into dicts with resName,
    chainID, resSeq, altLoc, and x/y/z. Shared by every tier below."""
    atoms = []
    with open(pdb_path) as f:
        for line in f:
            if not line.startswith(record_types):
                continue
            alt_loc = line[16].strip()
            if alt_loc not in ("", "A"):
                continue
            atoms.append({
                "res_name": line[17:20].strip(),
                "chain_id": line[21].strip(),
                "res_seq": line[22:26].strip(),
                "x": float(line[30:38]),
                "y": float(line[38:46]),
                "z": float(line[46:54]),
            })
    return atoms


def _blind_box(pdb_path: Path) -> dict:
    """Bounding box (+padding) over every receptor atom, for blind docking.
    Tier 3: used only when no co-crystallized ligand or predicted pocket is
    available."""
    atoms = _parse_pdb_atoms(pdb_path, ("ATOM", "HETATM"))
    if not atoms:
        raise ValueError("No ATOM/HETATM records found in receptor PDB")

    xs = [a["x"] for a in atoms]
    ys = [a["y"] for a in atoms]
    zs = [a["z"] for a in atoms]
    box = _box_from_coords(xs, ys, zs, BOX_PADDING_ANGSTROM)
    box["method"] = "blind_docking"
    return box


def _modified_residue_names(pdb_path: Path) -> set[str]:
    """Residue names declared by MODRES records -- modified standard amino/
    nucleic acids (e.g. M3L = trimethyllysine, MSE = selenomethionine) that
    are covalently part of the polymer chain, not free ligands, even though
    they show up as HETATM. Parsed generically instead of hardcoding every
    known PTM code."""
    names = set()
    with open(pdb_path) as f:
        for line in f:
            if line.startswith("MODRES"):
                names.add(line[12:15].strip())
    return names


def _ligand_box(pdb_path: Path) -> dict | None:
    """Tier 1: box the largest co-crystallized ligand in the receptor PDB,
    excluding known crystallization artifacts and modified-residue chain
    members. Returns None if nothing qualifies (signals Tier 2 should be
    tried)."""
    atoms = _parse_pdb_atoms(pdb_path, ("HETATM",))
    excluded = ARTIFACT_RESNAMES | _modified_residue_names(pdb_path)

    groups: dict[tuple[str, str, str], list[dict]] = {}
    for a in atoms:
        if a["res_name"] in excluded:
            continue
        key = (a["chain_id"], a["res_seq"], a["res_name"])
        groups.setdefault(key, []).append(a)

    candidates = [g for g in groups.values() if len(g) >= MIN_LIGAND_ATOMS]
    if not candidates:
        return None

    largest = max(candidates, key=len)
    xs = [a["x"] for a in largest]
    ys = [a["y"] for a in largest]
    zs = [a["z"] for a in largest]
    box = _box_from_coords(xs, ys, zs, LIGAND_BOX_PADDING)
    box["method"] = "cocrystallized_ligand"
    box["ligand_name"] = largest[0]["res_name"]
    return box


def _pocket_box(pdb_path: Path) -> dict | None:
    """Tier 2: run fpocket on the receptor and box its top-ranked (by
    druggability score) predicted pocket. Any failure — binary missing,
    no pockets found, unparseable output — is swallowed and returns None
    so the caller falls through to Tier 3 (blind docking) instead of
    breaking the whole docking request."""
    try:
        out_dir = pdb_path.parent / f"{pdb_path.stem}_out"
        subprocess.run(
            ["fpocket", "-f", str(pdb_path)],
            capture_output=True, text=True, timeout=FPOCKET_TIMEOUT_SECONDS,
            check=True,
        )

        info_path = out_dir / f"{pdb_path.stem}_info.txt"
        info_text = info_path.read_text()

        best_rank = None
        best_score = float("-inf")
        for match in re.finditer(
            r"Pocket\s+(\d+)\s*:\s*\n(.*?)(?=\nPocket\s+\d+\s*:|\Z)",
            info_text, re.DOTALL,
        ):
            rank = int(match.group(1))
            block = match.group(2)
            score_match = re.search(
                r"Druggability Score\s*:\s*([\d.eE+-]+)", block
            ) or re.search(r"^\s*Score\s*:\s*([\d.eE+-]+)", block, re.MULTILINE)
            if not score_match:
                continue
            score = float(score_match.group(1))
            if score > best_score:
                best_score = score
                best_rank = rank

        if best_rank is None:
            return None

        pocket_pdb = out_dir / "pockets" / f"pocket{best_rank}_atm.pdb"
        atoms = _parse_pdb_atoms(pocket_pdb, ("ATOM", "HETATM"))
        if not atoms:
            return None

        xs = [a["x"] for a in atoms]
        ys = [a["y"] for a in atoms]
        zs = [a["z"] for a in atoms]
        box = _box_from_coords(xs, ys, zs, POCKET_BOX_PADDING)
        box["method"] = "pocket_prediction"
        box["pocket_rank"] = best_rank
        return box
    except Exception:
        return None


def _determine_box(pdb_path: Path) -> dict:
    """3-tier fallback: co-crystallized ligand -> predicted pocket -> blind."""
    box = _ligand_box(pdb_path)
    if box:
        return box
    box = _pocket_box(pdb_path)
    if box:
        return box
    return _blind_box(pdb_path)


def _embed_ligand(smiles: str, sdf_path: Path) -> None:
    """SMILES -> 3D conformer (RDKit ETKDGv3 + MMFF/UFF), written as SDF."""
    from rdkit import Chem
    from rdkit.Chem import AllChem

    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError(f"RDKit could not parse SMILES: {smiles}")
    mol = Chem.AddHs(mol)

    params = AllChem.ETKDGv3()
    params.randomSeed = 42
    if AllChem.EmbedMolecule(mol, params) != 0:
        raise ValueError("RDKit conformer embedding failed")

    try:
        AllChem.MMFFOptimizeMolecule(mol)
    except Exception:
        AllChem.UFFOptimizeMolecule(mol)

    writer = Chem.SDWriter(str(sdf_path))
    writer.write(mol)
    writer.close()


# The three numbers GNINA writes on every output pose, and the names this worker
# gives them in its job events. The web app reads these names (heisenberg/lib/types.ts).
#
#   CNNscore           -> poseScore     0 to 1. The CNN's estimate that the pose is a good one,
#                                       i.e. within 2 A RMSD of a true binding pose (GNINA 1.0
#                                       paper, Methods). It rates the pose, not how well the drug
#                                       binds. Higher = more likely a good pose. Poses are ranked
#                                       by this number.
#   CNNaffinity        -> cnnAffinity   The CNN's predicted binding affinity as a pK (GNINA 1.0
#                                       paper, Methods). Higher = tighter predicted binding.
#   minimizedAffinity  -> vinaAffinity  Score of the Vina-style empirical function after
#                                       minimisation. By Vina/smina convention kcal/mol, more
#                                       negative = tighter predicted binding. The GNINA README and
#                                       the 1.0 and 1.3 papers do not state this unit, so it is
#                                       the convention, not something checked against GNINA's text.
#
# A number GNINA did not write is None (null in the event), never 0.0: 0.0 is a real
# pose score and a real affinity, so a made-up zero would read as a measurement.
GNINA_SCORE_PROPERTIES = {
    "poseScore": "CNNscore",
    "cnnAffinity": "CNNaffinity",
    "vinaAffinity": "minimizedAffinity",
}


def _score(props: dict, key: str) -> float | None:
    """One GNINA output property as a float, or None if GNINA did not write a usable number."""
    value = props.get(key)
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def shape_pose(props: dict) -> dict:
    """The three scores of one output pose (an SDF property dict), under their real names."""
    return {name: _score(props, key) for name, key in GNINA_SCORE_PROPERTIES.items()}


def shape_result(name: str, poses: list[dict]) -> dict:
    """One ligand's result: its poses ranked by pose score (a pose with none goes last), and the
    best pose's three scores. Raises if no pose has a pose score, since that is the ranking key
    and a made-up one would put the ligand in the wrong place in every table."""
    ranked = sorted(
        poses,
        key=lambda p: (p["poseScore"] is not None, p["poseScore"] or 0.0),
        reverse=True,
    )
    if not ranked or ranked[0]["poseScore"] is None:
        raise RuntimeError(f"gnina wrote no CNN pose score for {name}")
    best = ranked[0]
    return {
        "name": name,
        "poseScore": best["poseScore"],
        "cnnAffinity": best["cnnAffinity"],
        "vinaAffinity": best["vinaAffinity"],
        "allPoses": ranked,
    }


def result_event_fields(result: dict, ligand: dict, protein: str, pdb_id: str | None, round: int) -> dict:
    """One ligand's entry in a target_complete / complete event."""
    return {
        "name": result["name"],
        "poseScore": result["poseScore"],
        "cnnAffinity": result["cnnAffinity"],
        "vinaAffinity": result["vinaAffinity"],
        "mechanism": ligand.get("mechanism", ""),
        "fdaStatus": ligand.get("fdaStatus", ""),
        "source": ligand.get("source", ""),
        "proteinTarget": protein,
        "pdbId": pdb_id or "",
        "round": round,
        "settings": result.get("settings"),
        "allPoses": result.get("allPoses"),
    }


# How one pose was produced (slice 002c). The web app saves this object with the result
# (heisenberg/lib/dock-settings.ts reads it), and gnina_command builds the GNINA command line from
# it, so what is saved is what ran. Field names are the web app's, not GNINA's flags.
#   bindingSite.method  cocrystallized_ligand | pocket_prediction | blind_docking (see _determine_box)
#   bindingSite.ligand  the co-crystallized residue the box was drawn round, else None
#   bindingSite.pocketRank  fpocket's number for the pocket used, else None
#   posesReturned       filled in after GNINA ran (docked_result); GNINA may return fewer than asked
#   engine              first line of `gnina --version`, None if it could not be read
def run_settings(box: dict, poses_requested: int) -> dict:
    """The settings one GNINA run will use, from the box _determine_box chose."""
    return {
        "bindingSite": {
            "method": box["method"],
            "center": [box["center_x"], box["center_y"], box["center_z"]],
            "size": [box["size_x"], box["size_y"], box["size_z"]],
            "ligand": box.get("ligand_name"),
            "pocketRank": box.get("pocket_rank"),
        },
        "exhaustiveness": EXHAUSTIVENESS,
        "posesRequested": max(1, min(poses_requested, MAX_POSES)),
        "cnnMode": CNN_MODE,
        "cnnScoring": CNN_SCORING,
        "seed": SEED,
    }


def docked_result(name: str, poses: list[dict], settings: dict, engine: str | None) -> dict:
    """One ligand's result (shape_result) with the settings it was produced with, plus how many poses
    GNINA returned and which GNINA it was."""
    return {
        **shape_result(name, poses),
        "settings": {**settings, "posesReturned": len(poses), "engine": engine},
    }


def gnina_command(receptor: Path, ligand: Path, out: Path, settings: dict) -> list[str]:
    """The GNINA command line for these settings. Every docking choice comes from `settings`."""
    site = settings["bindingSite"]
    cx, cy, cz = site["center"]
    sx, sy, sz = site["size"]
    return [
        "gnina",
        "-r", str(receptor),
        "-l", str(ligand),
        "--center_x", str(cx),
        "--center_y", str(cy),
        "--center_z", str(cz),
        "--size_x", str(sx),
        "--size_y", str(sy),
        "--size_z", str(sz),
        "--exhaustiveness", str(settings["exhaustiveness"]),
        "--num_modes", str(settings["posesRequested"]),
        "--cnn", settings["cnnMode"],
        "--cnn_scoring", settings["cnnScoring"],
        "--no_gpu",
        "--seed", str(settings["seed"]),
        "-o", str(out),
    ]


@functools.cache
def gnina_version() -> str | None:
    """First line of `gnina --version`, read once per container. None if GNINA cannot say."""
    try:
        proc = subprocess.run(["gnina", "--version"], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        return None
    lines = [line.strip() for line in (proc.stdout + proc.stderr).splitlines() if line.strip()]
    return lines[0][:200] if proc.returncode == 0 and lines else None


def _dock_one(receptor_pdb: Path, box: dict, name: str, smiles: str, num_modes: int) -> dict:
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        lig_sdf = tmp / "ligand.sdf"
        out_sdf = tmp / "out.sdf.gz"

        _embed_ligand(smiles, lig_sdf)

        settings = run_settings(box, num_modes)
        cmd = gnina_command(receptor_pdb, lig_sdf, out_sdf, settings)
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=GNINA_TIMEOUT_SECONDS
        )
        if proc.returncode != 0:
            raise RuntimeError(f"gnina failed for {name}: {proc.stderr[-2000:]}")

        from rdkit import Chem

        poses = []
        with gzip.open(out_sdf) as gz:
            for mol in Chem.ForwardSDMolSupplier(gz):
                if mol is None:
                    continue
                poses.append(shape_pose(mol.GetPropsAsDict()))

        if not poses:
            raise RuntimeError(f"gnina produced no poses for {name}")

        return docked_result(name, poses, settings, gnina_version())


@app.function(cpu=2, memory=4096, timeout=DOCK_LIGAND_TIMEOUT_SECONDS)
def dock_ligand_task(
    protein_pdb_b64: str, name: str, smiles: str, samples_per_complex: int
) -> dict:
    """One ligand, one Modal container — invoked via .map() from
    run_docking_job so Modal autoscales a container per in-flight ligand,
    the same concurrency the old Next.js route got by firing one HTTP
    request per ligand. Never raises: failures come back as {"ok": False}
    so a single bad ligand can't take down the rest of the map()."""
    try:
        with tempfile.TemporaryDirectory() as tmp_dir:
            receptor_pdb = Path(tmp_dir) / "receptor.pdb"
            receptor_pdb.write_bytes(base64.b64decode(protein_pdb_b64))
            box = _determine_box(receptor_pdb)
            result = _dock_one(receptor_pdb, box, name, smiles, samples_per_complex)
            return {"ok": True, "result": result}
    except Exception as e:
        return {"ok": False, "name": name, "error": str(e)}


def _cancel_key(job_id: str) -> str:
    return f"{job_id}:cancelled"


def job_is_cancelled(jobs: Any, job_id: str) -> bool:
    """True once /cancel marked the job. `jobs` is the modal.Dict (any mapping with .get in tests). The flag lives
    under its OWN key, so an orchestrator's stale whole-entry write cannot erase it; the old `cancelled` field of
    the entry is read too, for a job cancelled by an earlier version of this worker."""
    return bool(jobs.get(_cancel_key(job_id))) or bool((jobs.get(job_id) or {}).get("cancelled"))


def cancel_job(jobs: Any, job_id: str, call_cancel: Callable[[str], None]) -> bool:
    """Mark the job cancelled and done, append one `cancelled` event, and cancel the orchestrator's call and every
    stored ligand call (Modal's cancel acts on one call's inputs only: nothing says it reaches the calls that
    function made, so the children are cancelled by id). False for an unknown job id. A second cancel changes
    nothing. The flag is written before any call is cancelled, so the orchestrator starts no new target.
    `call_cancel(call_id)` is injected: the real one is `_cancel_call`.
    shortcut: the modal.Dict read-modify-write is not atomic (as _append_job_event is not): an event the
    orchestrator appends between this read and write can be lost; upgrade with a lock if a lost event matters."""
    job = jobs.get(job_id)
    if job is None:
        return False
    if job_is_cancelled(jobs, job_id):
        return True
    # The flag first and on its own key: it is what the orchestrator reads, and no entry write can clear it.
    jobs[_cancel_key(job_id)] = True
    job["done"] = True
    job["events"].append({"type": "cancelled"})
    jobs[job_id] = job
    for call_id in [job.get("call_id"), *job.get("child_call_ids", [])]:
        if call_id:
            try:
                call_cancel(call_id)
            except Exception:
                # One call that is already finished or gone must not keep the others running.
                continue
    return True


def _cancel_call(call_id: str) -> None:
    modal.FunctionCall.from_id(call_id).cancel(terminate_containers=True)


def _set_job_field(job_id: str, key: str, value: Any) -> None:
    job = jobs_dict.get(job_id) or {"events": [], "done": False}
    job[key] = value
    jobs_dict[job_id] = job


def _append_job_event(job_id: str, event: dict) -> None:
    job = jobs_dict.get(job_id) or {"events": [], "done": False}
    # Once cancelled the job's log is closed: the orchestrator may still be finishing a ligand.
    if job_is_cancelled(jobs_dict, job_id):
        return
    job["events"].append(event)
    jobs_dict[job_id] = job


def _mark_job_done(job_id: str) -> None:
    job = jobs_dict.get(job_id) or {"events": [], "done": False}
    job["done"] = True
    jobs_dict[job_id] = job


def _as_finished(job_id: str, calls: list, names: list[str]):
    """Each ligand call's output as it finishes (not in order). A call that raised (a terminated or timed-out
    container) is a failed ligand, not a failed job. Stops early when the job is cancelled."""
    pending = list(zip(calls, names))
    while pending and not job_is_cancelled(jobs_dict, job_id):
        for item in list(pending):
            call, name = item
            try:
                out = call.get(timeout=0)
            except Exception as e:
                # Only a poll that did not finish within its tiny wait is "pending": a plain TimeoutError. Modal's
                # FunctionTimeoutError and OutputExpiredError subclass TimeoutError, but they mean this ligand is over.
                if type(e).__name__ == "TimeoutError":
                    continue
                out = {"ok": False, "name": name, "error": str(e) or type(e).__name__}
            pending.remove(item)
            yield out
        if pending:
            time.sleep(POLL_FINISHED_SECONDS)


@app.function(cpu=0.25, memory=512, timeout=JOB_TIMEOUT_SECONDS)
def run_docking_job(job_id: str, targets: list[dict], round: int) -> None:
    """Background orchestrator, spawned (fire-and-forget) from /submit.
    Mirrors the old app/api/dock/route.ts loop: targets processed one at a
    time, ligands within a target docked concurrently. Progress is written
    to jobs_dict as it happens so /status can return partial results."""
    all_results: list[dict] = []
    try:
        for target in targets:
            # No new target starts once /cancel marked the job.
            if job_is_cancelled(jobs_dict, job_id):
                return
            protein = target["protein"]
            pdb_id = target.get("pdbId")
            pdb_b64 = target.get("pdbContentB64")
            ligands = [lig for lig in target["ligands"] if lig.get("smiles")]

            if not pdb_b64:
                _append_job_event(job_id, {
                    "type": "error",
                    "message": f"No PDB data for {protein}, skipping",
                })
                continue
            if not ligands:
                _append_job_event(job_id, {
                    "type": "error",
                    "message": f"No valid ligands for {protein}, skipping",
                })
                continue

            _append_job_event(job_id, {
                "type": "progress",
                "protein": protein,
                "drugIndex": 0,
                "drugTotal": len(ligands),
                "message": f"Starting docking for {protein} ({len(ligands)} ligands)",
            })

            ligands_by_name = {lig["name"]: lig for lig in ligands}
            # spawn, not starmap: the call ids are stored so a cancel can stop each ligand's container by id.
            calls = [dock_ligand_task.spawn(pdb_b64, lig["name"], lig["smiles"], 10) for lig in ligands]
            job = jobs_dict.get(job_id) or {"events": [], "done": False}
            job["child_call_ids"] = [*job.get("child_call_ids", []), *[c.object_id for c in calls]]
            jobs_dict[job_id] = job
            # A cancel that landed between the spawns and this write did not know these calls: stop them here.
            if job_is_cancelled(jobs_dict, job_id):
                for call in calls:
                    try:
                        _cancel_call(call.object_id)
                    except Exception:
                        continue
                return

            target_results: list[dict] = []
            completed = 0
            for out in _as_finished(job_id, calls, [lig["name"] for lig in ligands]):
                completed += 1
                if out["ok"]:
                    r = out["result"]
                    orig = ligands_by_name.get(r["name"], {})
                    target_results.append(result_event_fields(r, orig, protein, pdb_id, round))
                    _append_job_event(job_id, {
                        "type": "progress",
                        "protein": protein,
                        "drugIndex": completed,
                        "drugTotal": len(ligands),
                        "message": f"Completed {r['name']} against {protein} ({completed}/{len(ligands)})",
                    })
                else:
                    _append_job_event(job_id, {
                        "type": "error",
                        "message": f"Docking failed for {out['name']} against {protein}: {out['error']}",
                    })

            if job_is_cancelled(jobs_dict, job_id):
                return
            target_results.sort(key=lambda r: r["poseScore"], reverse=True)
            all_results.extend(target_results)
            _append_job_event(job_id, {
                "type": "target_complete",
                "protein": protein,
                "results": target_results,
            })

        all_results.sort(key=lambda r: r["poseScore"], reverse=True)
        _append_job_event(job_id, {"type": "complete", "allResults": all_results})
    except Exception as e:
        _append_job_event(job_id, {"type": "error", "message": str(e)})
    finally:
        _mark_job_done(job_id)


@app.function(cpu=0.25, memory=512, timeout=30)
@modal.asgi_app()
def job_api():
    """Submit/poll endpoints for the async docking job queue. 
    Unauthenticated by request — anyone with the URL can submit/poll jobs.
    MAX_TARGETS_PER_JOB / MAX_LIGANDS_PER_JOB / JOB_TIMEOUT_SECONDS above are
    the only backstop against abuse."""
    import fastapi

    web_app = fastapi.FastAPI()

    # Plain `def`, not `async def` — every call in here (jobs_dict get/set,
    # run_docking_job.spawn) is Modal's blocking interface. Starlette runs
    # sync route handlers in a thread pool, so this keeps the event loop
    # free instead of triggering Modal's AsyncUsageWarning.
    @web_app.post("/submit")
    def submit(req: SubmitRequest):
        if len(req.targets) > MAX_TARGETS_PER_JOB:
            raise fastapi.HTTPException(
                status_code=400,
                detail=f"job requests {len(req.targets)} targets, max is {MAX_TARGETS_PER_JOB}",
            )
        total_ligands = sum(len(t.ligands) for t in req.targets)
        if total_ligands == 0:
            raise fastapi.HTTPException(status_code=400, detail="no ligands provided")
        if total_ligands > MAX_LIGANDS_PER_JOB:
            raise fastapi.HTTPException(
                status_code=400,
                detail=f"job requests {total_ligands} ligands, max is {MAX_LIGANDS_PER_JOB}",
            )

        job_id = uuid.uuid4().hex
        jobs_dict[job_id] = {"events": [], "done": False}
        call = run_docking_job.spawn(
            job_id,
            [t.model_dump() for t in req.targets],
            req.round,
        )
        # The orchestrator's call id, so /cancel can address the job.
        _set_job_field(job_id, "call_id", call.object_id)
        return {"jobId": job_id}

    @web_app.post("/cancel/{job_id}")
    def cancel(job_id: str):
        if not cancel_job(jobs_dict, job_id, _cancel_call):
            raise fastapi.HTTPException(status_code=404, detail="job not found")
        return {"status": "cancelled"}

    @web_app.get("/status/{job_id}")
    def status(job_id: str, since: int = 0):
        job = jobs_dict.get(job_id)
        if job is None:
            raise fastapi.HTTPException(status_code=404, detail="job not found")

        return {
            "events": job["events"][since:],
            "nextIndex": len(job["events"]),
            "done": job["done"],
        }

    return web_app
