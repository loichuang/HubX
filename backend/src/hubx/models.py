"""The contract between the server and the interface.

Each class describes one object as it travels in JSON from the API to the
widgets. frontend/src/types.ts describes the same objects on the other side:
the two files must always change together.
"""

from datetime import date, datetime

from pydantic import BaseModel


class Task(BaseModel):
    """A reminder, read from the reminders source."""

    id: str
    title: str
    list_title: str
    # A day, never a time: a due date is the day the task is worked on.
    due: date | None = None
    completed: bool = False
    notes: str | None = None


class Event(BaseModel):
    """A calendar event, read from the calendar source."""

    id: str
    title: str
    start: datetime
    end: datetime
    all_day: bool = False
    calendar_title: str
    location: str | None = None
