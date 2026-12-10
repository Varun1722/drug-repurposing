"""008c: the orchestrator (`run_docking_job`) with fake ligand calls (Modal is replaced, see conftest.py).

A ligand call that raises is a failed ligand, and a cancel that lands while the orchestrator is between spawning its
ligand calls and storing their ids still stops every child. What `.get()` and `FunctionCall.cancel` do in Modal's
cloud is not testable here: the fakes only record what the worker asked for.
Run: uv run --python 3.11 --with pytest --with pydantic pytest services/docking/tests -q
"""

import pytest

import gnina_worker as w


class StillPending(BaseException):
    """Raised by a fake call that has been polled too often: a worker that never gives up on it fails here, not by hanging."""


class FakeCall:
    """A ligand call. `script` is what each .get(timeout=0) does in turn: an exception to raise, or a value to return."""

    def __init__(self, object_id, script):
        self.object_id = object_id
        self.script = list(script)
        self.polls = 0
        self.cancelled_with = []

    def get(self, *args, **kwargs):
        self.polls += 1
        if self.polls > 60:
            raise StillPending(self.object_id)
        step = self.script.pop(0) if self.script else TimeoutError()
        if isinstance(step, BaseException):
            raise step
        return step


class FakeTask:
    """Stands in for dock_ligand_task: .spawn(...) returns the next scripted call and runs `on_spawn` after it."""

    def __init__(self, scripts, on_spawn=None):
        self.scripts = scripts
        self.calls = []
        self.on_spawn = on_spawn

    def spawn(self, pdb_b64, name, smiles, num_modes):
        call = FakeCall(f"fc-{name}", self.scripts[name])
        self.calls.append(call)
        if self.on_spawn:
            self.on_spawn(self, call)
        return call


class FakeModal:
    """Records every FunctionCall.from_id(id).cancel(terminate_containers=...) the worker sends."""

    def __init__(self):
        self.cancels = []
        outer = self

        class FunctionCall:
            @staticmethod
            def from_id(call_id):
                class Handle:
                    def cancel(self, **kwargs):
                        outer.cancels.append((call_id, kwargs))

                return Handle()

        self.FunctionCall = FunctionCall


def ok_result(name):
    settings = {"bindingSite": {"method": "blind_docking"}}
    pose = {"poseScore": 0.9, "cnnAffinity": 6.0, "vinaAffinity": -7.0}
    return {"ok": True, "result": w.docked_result(name, [pose], settings, None)}


def target(names):
    return {"protein": "EGFR", "pdbId": "1ABC", "pdbContentB64": "UERC", "ligands": [{"name": n, "smiles": "C"} for n in names]}


@pytest.fixture()
def worker(monkeypatch):
    jobs = {"j1": {"events": [], "done": False}}
    modal = FakeModal()
    monkeypatch.setattr(w, "jobs_dict", jobs)
    monkeypatch.setattr(w, "modal", modal)
    monkeypatch.setattr(w, "POLL_FINISHED_SECONDS", 0)
    return jobs, modal


def run(monkeypatch, scripts, on_spawn=None):
    task = FakeTask(scripts, on_spawn)
    monkeypatch.setattr(w, "dock_ligand_task", task)
    w.run_docking_job("j1", [target(list(scripts))], 1)
    return task


def events_of(jobs, kind):
    return [e for e in jobs["j1"]["events"] if e["type"] == kind]


class FunctionTimeoutError(TimeoutError):
    """Named like Modal's: a ligand that ran past its function timeout."""


class OutputExpiredError(TimeoutError):
    """Named like Modal's: a ligand whose output expired."""


@pytest.mark.parametrize("error_type", [FunctionTimeoutError, OutputExpiredError])
def test_a_ligand_call_that_raises_a_modal_timeout_is_a_failed_ligand_and_the_target_completes(worker, monkeypatch, error_type):
    jobs, _ = worker
    run(monkeypatch, {"slow": [error_type("function timed out")], "fast": [ok_result("fast")]})
    errors = events_of(jobs, "error")
    assert len(errors) == 1 and "slow" in errors[0]["message"], "the timed-out ligand is reported failed by name"
    complete = events_of(jobs, "complete")
    assert len(complete) == 1 and [r["name"] for r in complete[0]["allResults"]] == ["fast"], "the other ligand still completes the target"
    assert jobs["j1"]["done"] is True


def test_a_ligand_call_that_raises_any_other_error_is_a_failed_ligand(worker, monkeypatch):
    jobs, _ = worker
    run(monkeypatch, {"bad": [RuntimeError("container terminated")], "good": [ok_result("good")]})
    errors = events_of(jobs, "error")
    assert len(errors) == 1 and "bad" in errors[0]["message"] and "container terminated" in errors[0]["message"]
    assert [r["name"] for r in events_of(jobs, "complete")[0]["allResults"]] == ["good"]


def test_a_call_that_has_not_finished_is_pending_for_a_poll_and_then_completes(worker, monkeypatch):
    jobs, _ = worker
    task = run(monkeypatch, {"late": [TimeoutError(), TimeoutError(), ok_result("late")]})
    assert task.calls[0].polls == 3, "pending is a plain TimeoutError from a poll that did not finish: polled again, not failed"
    assert events_of(jobs, "error") == []
    assert [r["name"] for r in events_of(jobs, "complete")[0]["allResults"]] == ["late"]


def test_a_cancel_between_the_spawns_and_the_stored_child_ids_cancels_every_spawned_child(worker, monkeypatch):
    jobs, modal = worker

    def cancel_lands_after_the_last_spawn(task, call):
        if len(task.calls) == 3:
            # /cancel ran now: it marked the job, but the children's ids were not stored yet, so it did not know them
            jobs["j1:cancelled"] = True

    scripts = {"a": [TimeoutError()], "b": [TimeoutError()], "c": [TimeoutError()]}
    task = run(monkeypatch, scripts, cancel_lands_after_the_last_spawn)
    cancelled = {call_id for call_id, _ in modal.cancels}
    assert cancelled == {c.object_id for c in task.calls}, "a child the cancel never knew was left running (and billed)"
    assert all(kwargs.get("terminate_containers") is True for _, kwargs in modal.cancels)
    assert events_of(jobs, "complete") == [] and events_of(jobs, "target_complete") == [], "a cancelled job completes nothing"
    assert all(c.polls == 0 for c in task.calls), "the orchestrator stopped, it did not poll the children it just cancelled"


def test_a_stale_whole_entry_write_after_a_cancel_does_not_clear_the_cancelled_state(monkeypatch):
    jobs = {"j1": {"events": [{"type": "progress"}], "done": False, "call_id": "fc-o", "child_call_ids": ["fc-1"]}}
    stale = {"events": [{"type": "progress"}], "done": False, "call_id": "fc-o", "child_call_ids": ["fc-1"]}  # read before the cancel
    assert w.cancel_job(jobs, "j1", lambda call_id: None) is True
    jobs["j1"] = stale  # an orchestrator's read-modify-write of the whole entry, from before the cancel
    assert w.job_is_cancelled(jobs, "j1") is True
    assert jobs["j1:cancelled"], "the flag lives under its own key"


def test_a_cancel_stored_the_old_way_inside_the_entry_is_still_read(monkeypatch):
    jobs = {"j1": {"events": [], "done": True, "cancelled": True}}
    assert w.job_is_cancelled(jobs, "j1") is True
    assert w.job_is_cancelled({"j1": {"events": [], "done": False}}, "j1") is False


def test_events_appended_after_a_cancel_are_dropped_even_when_the_entry_was_overwritten(worker):
    jobs, _ = worker
    w.cancel_job(jobs, "j1", lambda call_id: None)
    jobs["j1"] = {"events": [], "done": False}  # stale overwrite
    w._append_job_event("j1", {"type": "progress", "message": "late"})
    assert jobs["j1"]["events"] == [], "a log closed by a cancel stays closed"
