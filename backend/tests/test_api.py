import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from hubx import deadlines
from hubx.api import layout
from hubx.main import app
from hubx.settings import Settings
from hubx.sources import fake

# The server answers only to its own name, see main.py.
client = TestClient(app, base_url="http://127.0.0.1")


@pytest.fixture(autouse=True)
def fresh_invented_tasks():
    # The invented tasks live as long as the server: start every test from the same three.
    fake.reset()


@pytest.fixture(autouse=True)
def temporary_database(monkeypatch, tmp_path):
    # Every test reads the deadlines, so every test gets its own empty database:
    # the real hubx.db must never be touched, and no test sees another's deadlines.
    monkeypatch.setattr(deadlines, "settings", Settings(data_dir=tmp_path))


def test_tasks_follow_the_contract():
    response = client.get("/api/tasks")
    assert response.status_code == 200
    tasks = response.json()
    assert len(tasks) == 3
    assert set(tasks[0]) == {"id", "title", "list_title", "due", "deadline", "completed", "notes"}


def test_task_due_is_a_day_never_a_time():
    for task in client.get("/api/tasks").json():
        if task["due"] is not None:
            assert len(task["due"]) == len("2027-01-10")


def test_calendar_stays_in_the_window():
    events = client.get("/api/calendar", params={"days": 1}).json()
    assert [e["id"] for e in events] == ["e1"]
    assert all(date.fromisoformat(e["start"][:10]) >= date.today() for e in events)


def test_calendar_can_start_in_the_past():
    # The month view asks from the Monday before the 1st: the events of today are inside that window.
    week_ago = date.fromordinal(date.today().toordinal() - 7)
    events = client.get("/api/calendar", params={"start": week_ago.isoformat(), "days": 8}).json()
    assert [e["id"] for e in events] == ["e1"]


@pytest.mark.parametrize("days", [-1, 63])
def test_calendar_refuses_a_window_out_of_bounds(days):
    assert client.get("/api/calendar", params={"days": days}).status_code == 422


def use_temporary_folder(monkeypatch, tmp_path):
    # The real layout.json must never be touched by a test.
    monkeypatch.setattr(layout, "settings", Settings(data_dir=tmp_path))


def test_layout_is_empty_before_any_save(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    assert client.get("/api/layout").json() == []


def test_layout_comes_back_after_a_save(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    board = [
        {"id": "tasks", "x": 5, "y": 3, "w": 1, "h": 1},
        # Any number of whole cells, no longer one of three sizes.
        {"id": "calendar", "x": 0, "y": 0, "w": 4, "h": 3},
    ]
    assert client.put("/api/layout", json=board).status_code == 200
    assert client.get("/api/layout").json() == board
    assert (tmp_path / "layout.json").exists()


def test_layout_refuses_a_widget_of_no_width(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    board = [{"id": "tasks", "x": 0, "y": 0, "w": 0, "h": 2}]
    assert client.put("/api/layout", json=board).status_code == 422
    assert not (tmp_path / "layout.json").exists()


def test_layout_refuses_half_a_cell(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    board = [{"id": "tasks", "x": 0, "y": 0, "w": 1.5, "h": 2}]
    assert client.put("/api/layout", json=board).status_code == 422
    assert not (tmp_path / "layout.json").exists()


def test_a_layout_saved_with_the_old_sizes_still_loads(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    # A layout.json written before 20 December 2026, with "size" instead of w and h.
    old = [
        {"id": "tasks", "x": 0, "y": 0, "size": "large"},
        {"id": "calendar", "x": 3, "y": 0, "size": "medium"},
    ]
    (tmp_path / "layout.json").write_text(json.dumps(old))
    assert client.get("/api/layout").json() == [
        {"id": "tasks", "x": 0, "y": 0, "w": 2, "h": 2},
        {"id": "calendar", "x": 3, "y": 0, "w": 2, "h": 1},
    ]
    # Reading never rewrites the file: it keeps the old format until the next save.
    assert json.loads((tmp_path / "layout.json").read_text()) == old


def open_ids():
    return [task["id"] for task in client.get("/api/tasks").json()]


def test_checking_a_task_takes_it_off_the_list():
    response = client.patch("/api/tasks/t1", json={"completed": True})
    assert response.status_code == 200
    assert response.json()["completed"] is True
    assert open_ids() == ["t2", "t3"]


def test_unchecking_brings_the_task_back():
    client.patch("/api/tasks/t1", json={"completed": True})
    response = client.patch("/api/tasks/t1", json={"completed": False})
    assert response.json()["completed"] is False
    assert open_ids() == ["t1", "t2", "t3"]


def test_checking_an_unknown_task_is_a_404():
    response = client.patch("/api/tasks/nope", json={"completed": True})
    assert response.status_code == 404
    assert open_ids() == ["t1", "t2", "t3"]


def deadline_of(task_id):
    tasks = client.get("/api/tasks").json()
    return next(task["deadline"] for task in tasks if task["id"] == task_id)


def test_a_task_has_no_deadline_until_one_is_set():
    assert deadline_of("t1") is None


def test_a_deadline_comes_back_with_the_task():
    response = client.put("/api/tasks/t1/deadline", json={"deadline": "2027-01-05"})
    assert response.status_code == 200
    assert response.json()["deadline"] == "2027-01-05"
    assert deadline_of("t1") == "2027-01-05"
    # The other tasks keep no deadline.
    assert deadline_of("t2") is None


def test_a_new_deadline_replaces_the_old_one():
    client.put("/api/tasks/t1/deadline", json={"deadline": "2027-01-05"})
    client.put("/api/tasks/t1/deadline", json={"deadline": "2027-01-12"})
    assert deadline_of("t1") == "2027-01-12"


def test_null_removes_the_deadline():
    client.put("/api/tasks/t1/deadline", json={"deadline": "2027-01-05"})
    response = client.put("/api/tasks/t1/deadline", json={"deadline": None})
    assert response.json()["deadline"] is None
    assert deadline_of("t1") is None


def test_checking_a_task_keeps_its_deadline():
    client.put("/api/tasks/t1/deadline", json={"deadline": "2027-01-05"})
    response = client.patch("/api/tasks/t1", json={"completed": True})
    assert response.json()["deadline"] == "2027-01-05"


def test_a_deadline_for_an_unknown_task_is_a_404():
    response = client.put("/api/tasks/nope/deadline", json={"deadline": "2027-01-05"})
    assert response.status_code == 404
    assert deadlines.read_deadlines() == {}


def test_a_deadline_must_be_a_real_day():
    response = client.put("/api/tasks/t1/deadline", json={"deadline": "2027-02-30"})
    assert response.status_code == 422
    assert deadline_of("t1") is None
