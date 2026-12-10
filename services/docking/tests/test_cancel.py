"""008c: a cancel stops running docking work (the pure helpers; Modal is replaced, see conftest.py).

`cancel_job(jobs_dict, job_id, call_cancel)` marks a job cancelled, asks Modal to cancel the orchestrator's call
and every stored ligand call (Modal's cancel acts on one call's inputs only, so the children are cancelled by
id), appends one `cancelled` event and marks the job done. `jobs_dict` is a plain dict standing in for
`modal.Dict`; `call_cancel` records what would have been sent to Modal. What stops the real containers is
verified after the user's `modal deploy`, not here.
Run: uv run --python 3.11 --with pytest --with pydantic pytest services/docking/tests -q
"""

import gnina_worker as w


def job(**extra):
    entry = {"events": [{"type": "progress", "message": "a"}], "done": False, "call_id": "fc-orchestrator", "child_call_ids": ["fc-1", "fc-2", "fc-3"]}
    entry.update(extra)
    return entry


class Recorder:
    """A stand-in for FunctionCall.from_id(id).cancel(terminate_containers=True)."""

    def __init__(self):
        self.ids = []

    def __call__(self, call_id):
        self.ids.append(call_id)


def test_cancel_of_a_known_job_cancels_the_orchestrator_and_every_stored_child_call_once():
    jobs = {"j1": job()}
    call_cancel = Recorder()
    assert w.cancel_job(jobs, "j1", call_cancel) is True
    # Cancelling only the orchestrator would leave its ligand containers running (and billed).
    assert call_cancel.ids[0] == "fc-orchestrator"
    assert sorted(call_cancel.ids[1:]) == ["fc-1", "fc-2", "fc-3"]
    assert len(call_cancel.ids) == 4


def test_cancel_marks_the_job_cancelled_and_done_and_appends_exactly_one_cancelled_event():
    jobs = {"j1": job()}
    w.cancel_job(jobs, "j1", Recorder())
    entry = jobs["j1"]
    assert w.job_is_cancelled(jobs, "j1") is True
    assert entry["done"] is True
    assert entry["events"][-1] == {"type": "cancelled"}
    assert [e for e in entry["events"] if e["type"] == "cancelled"] == [{"type": "cancelled"}]
    assert entry["events"][0] == {"type": "progress", "message": "a"}, "earlier events are kept, not rewritten"


def test_cancel_of_an_unknown_job_does_nothing_and_cancels_no_call():
    jobs = {"j1": job()}
    call_cancel = Recorder()
    assert w.cancel_job(jobs, "no-such-job", call_cancel) is False
    assert call_cancel.ids == []
    assert "no-such-job" not in jobs, "an unknown job id must not be created by asking to cancel it"
    assert w.job_is_cancelled(jobs, "no-such-job") is False
    assert w.job_is_cancelled(jobs, "j1") is False, "another job is untouched"


def test_a_second_cancel_changes_nothing_and_sends_no_second_cancel():
    jobs = {"j1": job()}
    call_cancel = Recorder()
    w.cancel_job(jobs, "j1", call_cancel)
    snapshot = {k: (list(v) if k == "events" else v) for k, v in jobs["j1"].items()}
    assert w.cancel_job(jobs, "j1", call_cancel) is True
    assert len(call_cancel.ids) == 4
    assert jobs["j1"]["events"] == snapshot["events"]


def test_a_job_with_no_child_calls_yet_still_cancels_its_orchestrator():
    # The orchestrator may be cancelled before it launched its first ligand.
    entry = job()
    del entry["child_call_ids"]
    jobs = {"j1": entry}
    call_cancel = Recorder()
    assert w.cancel_job(jobs, "j1", call_cancel) is True
    assert call_cancel.ids == ["fc-orchestrator"]
    assert w.job_is_cancelled(jobs, "j1") is True


def test_events_from_the_orchestrator_after_a_cancel_are_ignored(monkeypatch):
    jobs = {"j1": job()}
    w.cancel_job(jobs, "j1", Recorder())
    before = list(jobs["j1"]["events"])
    # The real function writes to the module's jobs_dict (the Modal Dict): point it at the test's dict.
    monkeypatch.setattr(w, "jobs_dict", jobs)
    w._append_job_event("j1", {"type": "target_complete", "protein": "EGFR", "results": []})
    w._append_job_event("j1", {"type": "complete", "allResults": []})
    assert jobs["j1"]["events"] == before, "a result that arrives after the cancel must not reopen the job"
    assert jobs["j1"]["done"] is True


def test_an_event_before_any_cancel_is_still_appended(monkeypatch):
    # The guard above must not swallow normal progress.
    jobs = {"j1": job()}
    monkeypatch.setattr(w, "jobs_dict", jobs)
    w._append_job_event("j1", {"type": "progress", "message": "b"})
    assert jobs["j1"]["events"][-1] == {"type": "progress", "message": "b"}
    assert w.job_is_cancelled(jobs, "j1") is False


def test_job_is_cancelled_is_false_until_the_job_is_cancelled():
    jobs = {"j1": job(), "j2": job(cancelled=False)}
    assert w.job_is_cancelled(jobs, "j1") is False
    assert w.job_is_cancelled(jobs, "j2") is False
    w.cancel_job(jobs, "j2", Recorder())
    assert w.job_is_cancelled(jobs, "j2") is True
    assert w.job_is_cancelled(jobs, "j1") is False


# ---------- the orchestrator starts no further target once the flag is set ----------


class FakeCall:
    """A FunctionCall whose ligand failed: the orchestrator reports it as an error event, nothing else."""

    def __init__(self, call_id, name):
        self.object_id = call_id
        self.name = name

    def get(self, *args, **kwargs):
        return {"ok": False, "name": self.name, "error": "stub"}


class FakeLigandTask:
    def __init__(self, on_first_spawn=None):
        self.spawned = []
        self.on_first_spawn = on_first_spawn

    def spawn(self, *args, **kwargs):
        name = args[1]
        self.spawned.append(name)
        if len(self.spawned) == 1 and self.on_first_spawn:
            self.on_first_spawn()
        return FakeCall(f"fc-{len(self.spawned)}", name)


TARGETS = [
    {"protein": "EGFR", "pdbId": "1ABC", "pdbContentB64": "AAAA", "ligands": [{"name": "d1", "smiles": "C"}, {"name": "d2", "smiles": "CC"}]},
    {"protein": "KRAS", "pdbId": "2DEF", "pdbContentB64": "AAAA", "ligands": [{"name": "d3", "smiles": "CCC"}, {"name": "d4", "smiles": "CCCC"}]},
]


def test_an_orchestrator_started_after_the_cancel_launches_no_ligand_and_writes_no_result(monkeypatch):
    jobs = {"j1": {"events": [], "done": False, "call_id": "fc-orchestrator"}}
    task = FakeLigandTask()
    monkeypatch.setattr(w, "jobs_dict", jobs)
    monkeypatch.setattr(w, "dock_ligand_task", task)
    w.cancel_job(jobs, "j1", Recorder())
    w.run_docking_job("j1", TARGETS, 1)
    assert task.spawned == [], "a container started after the cancel is money spent after the stop"
    assert [e["type"] for e in jobs["j1"]["events"]] == ["cancelled"]


def test_a_cancel_during_the_first_target_stops_the_second_target_from_starting(monkeypatch):
    jobs = {"j1": {"events": [], "done": False, "call_id": "fc-orchestrator"}}
    cancel_calls = Recorder()
    task = FakeLigandTask(on_first_spawn=lambda: w.cancel_job(jobs, "j1", cancel_calls))
    monkeypatch.setattr(w, "jobs_dict", jobs)
    monkeypatch.setattr(w, "dock_ligand_task", task)
    w.run_docking_job("j1", TARGETS, 1)
    assert "d3" not in task.spawned and "d4" not in task.spawned, f"the second target started: {task.spawned}"
    events = jobs["j1"]["events"]
    assert events.count({"type": "cancelled"}) == 1
    assert [e for e in events if e["type"] == "complete"] == [], "a cancelled job never reports complete"
    assert jobs["j1"]["done"] is True
