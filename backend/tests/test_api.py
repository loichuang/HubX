from datetime import date

import pytest
from fastapi.testclient import TestClient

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


def test_tasks_follow_the_contract():
    response = client.get("/api/tasks")
    assert response.status_code == 200
    tasks = response.json()
    assert len(tasks) == 3
    assert set(tasks[0]) == {"id", "title", "list_title", "due", "completed", "notes"}


def test_task_due_is_a_day_never_a_time():
    for task in client.get("/api/tasks").json():
        if task["due"] is not None:
            assert len(task["due"]) == len("2027-01-10")


def test_calendar_stays_in_the_window():
    events = client.get("/api/calendar", params={"days": 1}).json()
    assert [e["id"] for e in events] == ["e1"]
    assert all(date.fromisoformat(e["start"][:10]) >= date.today() for e in events)


def use_temporary_folder(monkeypatch, tmp_path):
    # The real layout.json must never be touched by a test.
    monkeypatch.setattr(layout, "settings", Settings(data_dir=tmp_path))


def test_layout_is_empty_before_any_save(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    assert client.get("/api/layout").json() == []


def test_layout_comes_back_after_a_save(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    board = [
        {"id": "tasks", "x": 5, "y": 3, "size": "small"},
        {"id": "calendar", "x": 2, "y": 0, "size": "medium"},
    ]
    assert client.put("/api/layout", json=board).status_code == 200
    assert client.get("/api/layout").json() == board
    assert (tmp_path / "layout.json").exists()


def test_layout_refuses_an_unknown_size(monkeypatch, tmp_path):
    use_temporary_folder(monkeypatch, tmp_path)
    board = [{"id": "tasks", "x": 0, "y": 0, "size": "huge"}]
    assert client.put("/api/layout", json=board).status_code == 422
    assert not (tmp_path / "layout.json").exists()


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
