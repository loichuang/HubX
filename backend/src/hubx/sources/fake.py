"""Invented data: tests and screenshots without touching personal data."""

from datetime import date, datetime, time, timedelta

from hubx.models import Event, Task


class FakeSource:
    def list_tasks(self) -> list[Task]:
        today = date.today()
        return [
            Task(id="t1", title="Read chapter 3", list_title="Study", due=today),
            Task(id="t2", title="Send the report (Jan 10)", list_title="Personal",
                 due=today + timedelta(days=2), notes="About 2 hours"),
            Task(id="t3", title="Renew the gym card", list_title="Personal"),
        ]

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
