"""Deadlines, the one thing Reminders cannot hold.

A deadline is the last day a task can be done. Reminders only knows the day
the task is worked on (Task.due), so the deadline lives here, in a small
SQLite database on this Mac, tied to the reminder by its id. Reminders is
never touched: a deadline is visible in HubX only.
"""

import sqlite3
from contextlib import closing
from datetime import date

from hubx.settings import settings

DB_FILE = "hubx.db"


def _connect() -> sqlite3.Connection:
    path = settings.data_dir / DB_FILE
    # The folder does not exist on first launch.
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    # Created on first use, left alone afterwards.
    connection.execute(
        "CREATE TABLE IF NOT EXISTS deadlines ("
        " task_id TEXT PRIMARY KEY,"  # the id of the reminder
        " deadline TEXT NOT NULL"  # a day written 2027-01-05
        ")"
    )
    return connection


def read_deadlines() -> dict[str, date]:
    """Every saved deadline, keyed by the id of its reminder."""
    with closing(_connect()) as connection:
        rows = connection.execute("SELECT task_id, deadline FROM deadlines").fetchall()
    return {task_id: date.fromisoformat(day) for task_id, day in rows}


def set_deadline(task_id: str, deadline: date | None) -> None:
    """Save the deadline of one task, or remove it when deadline is None."""
    with closing(_connect()) as connection:
        # Commits when the block ends, or undoes everything if it fails halfway.
        with connection:
            if deadline is None:
                connection.execute("DELETE FROM deadlines WHERE task_id = ?", (task_id,))
            else:
                # A task has one deadline at most: a new one replaces the old.
                connection.execute(
                    "INSERT OR REPLACE INTO deadlines (task_id, deadline) VALUES (?, ?)",
                    (task_id, deadline.isoformat()),
                )
