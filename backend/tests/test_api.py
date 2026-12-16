from datetime import date

from fastapi.testclient import TestClient

from hubx.main import app

client = TestClient(app)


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
