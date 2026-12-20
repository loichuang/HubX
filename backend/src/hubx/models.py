"""The contract between the server and the interface.

Each class describes one object as it travels in JSON from the API to the
widgets. frontend/src/types.ts describes the same objects on the other side:
the two files must always change together.
"""

from datetime import date, datetime

from pydantic import BaseModel, Field


class Task(BaseModel):
    """A reminder, read from the reminders source."""

    id: str
    title: str
    list_title: str
    # A day, never a time: a due date is the day the task is worked on.
    due: date | None = None
    # The last day the task can be done. Reminders has no such field: it comes
    # from the local database (deadlines.py), never from the reminders source.
    deadline: date | None = None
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


class LayoutEntry(BaseModel):
    """Where one widget sits on the board, and how big it is."""

    id: str
    # A cell of the board, counted from the top left corner.
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    # Width and height in whole cells: a widget never stops halfway through a cell.
    w: int = Field(ge=1)
    h: int = Field(ge=1)
