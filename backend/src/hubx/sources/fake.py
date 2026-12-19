"""Invented data: tests and screenshots without touching personal data."""

from datetime import date, datetime, time, timedelta

from hubx.models import Event, Task


def _invented_tasks() -> dict[str, Task]:
    today = date.today()
    tasks = [
        Task(id="t1", title="Read chapter 3", list_title="Study", due=today),
        Task(id="t2", title="Send the report (Jan 10)", list_title="Personal",
             due=today + timedelta(days=2), notes="About 2 hours"),
        Task(id="t3", title="Renew the gym card", list_title="Personal"),
    ]
    return {task.id: task for task in tasks}


# Kept at file level, not in the object: get_source() makes a new FakeSource for every
# request, so a task checked in one request must still be checked in the next one.
_tasks = _invented_tasks()


def reset() -> None:
    """Back to the three unchecked tasks. Tests call it so they never depend on each other."""
    global _tasks
    _tasks = _invented_tasks()


class FakeSource:
    def list_tasks(self) -> list[Task]:
        # Like Reminders through EventKit: only the tasks still to do.
        return [task for task in _tasks.values() if not task.completed]

    def set_task_completed(self, task_id: str, completed: bool) -> Task:
        if task_id not in _tasks:
            raise LookupError(f"No task with id {task_id!r}")
        # Pydantic objects are not edited in place: a copy with the one field changed.
        _tasks[task_id] = _tasks[task_id].model_copy(update={"completed": completed})
        return _tasks[task_id]

    def list_events(self, start: date, end: date) -> list[Event]:
        today = date.today()
        events = [
            Event(id="e1", title="Team meeting", calendar_title="Work",
                  start=datetime.combine(today, time(10, 0)),
                  end=datetime.combine(today, time(11, 0)), location="Room B"),
            Event(id="e2", title="Holiday", calendar_title="Personal", all_day=True,
                  start=datetime.combine(today + timedelta(days=3), time(0, 0)),
                  end=datetime.combine(today + timedelta(days=4), time(0, 0))),
        ]
        return [e for e in events if start <= e.start.date() <= end]
