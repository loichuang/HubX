"""What every data source must offer.

The API only talks to this interface, so it never knows whether the data
comes from invented examples or from the real apps of the Mac.
"""

from datetime import date
from typing import Protocol

from hubx.models import Event, Task


class Source(Protocol):
    def list_tasks(self) -> list[Task]:
        """All reminders that are not completed."""
        ...

    def list_events(self, start: date, end: date) -> list[Event]:
        """Events from the start day to the end day, both included."""
        ...

    def set_task_completed(self, task_id: str, completed: bool) -> Task:
        """Check (True) or uncheck (False) one reminder, and return it as it is now.

        Never deletes: a checked reminder stays in its list, among the completed ones.
        Raises LookupError if no reminder has this id.
        """
        ...
