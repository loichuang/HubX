"""The real Reminders and Calendar of this Mac, read through EventKit (macOS only).

EventKit is Apple's own interface to those two apps, the one they use themselves.
PyObjC lets Python call it: each Apple object becomes a Python object whose methods
carry the Apple names (title(), startDate()...).
"""

import threading
from datetime import date, datetime, time, timedelta

from EventKit import EKEventStore, EKReminder
from Foundation import NSDate, NSDateComponentUndefined

from hubx.models import Event, Task

# Opening the store costs time: open it once, on first use, and keep it.
_store: EKEventStore | None = None


def _ask(request) -> bool:
    """Ask macOS for one access and wait for its answer, at most 10 seconds."""
    done = threading.Event()
    answer = {"granted": False}

    def on_answer(granted, _error):
        answer["granted"] = bool(granted)
        done.set()

    request(on_answer)
    done.wait(timeout=10)
    return answer["granted"]


def _get_store() -> EKEventStore:
    global _store
    if _store is None:
        store = EKEventStore.alloc().init()
        # Without access, EventKit raises nothing: it shows an empty local calendar instead,
        # which would look like an empty week. Check first, and fail loudly.
        # Already granted: macOS answers yes at once, without showing anything.
        for name, request in [
            ("Calendars", store.requestFullAccessToEventsWithCompletion_),
            ("Reminders", store.requestFullAccessToRemindersWithCompletion_),
        ]:
            if not _ask(request):
                raise PermissionError(
                    f"No access to {name}: System Settings > Privacy & Security > {name}, "
                    "give full access to the app that starts the server, then restart it."
                )
        _store = store
    return _store


def _to_datetime(moment: NSDate) -> datetime:
    """Apple date -> Python datetime, in the time zone of the Mac."""
    return datetime.fromtimestamp(moment.timeIntervalSince1970()).astimezone()


def _to_nsdate(day: date) -> NSDate:
    """Midnight of that day, as an Apple date."""
    return NSDate.dateWithTimeIntervalSince1970_(datetime.combine(day, time()).timestamp())


def _due_day(reminder) -> date | None:
    """The due day of a reminder, ignoring any time: the contract wants a day."""
    parts = reminder.dueDateComponents()
    if parts is None or parts.day() == NSDateComponentUndefined:
        return None
    return date(parts.year(), parts.month(), parts.day())


def _to_task(reminder) -> Task:
    """Apple reminder -> Task of the contract."""
    return Task(
        id=reminder.calendarItemIdentifier(),
        title=reminder.title() or "",
        list_title=reminder.calendar().title(),
        due=_due_day(reminder),
        completed=bool(reminder.isCompleted()),
        notes=reminder.notes(),
    )


class EventKitSource:
    def list_tasks(self) -> list[Task]:
        store = _get_store()
        predicate = store.predicateForIncompleteRemindersWithDueDateStarting_ending_calendars_(
            None, None, None  # any due date, or none, in every list
        )
        # Apple answers later, on another thread: wait for the answer, at most 10 seconds.
        done = threading.Event()
        found = []

        def on_result(reminders):
            found.extend(reminders or [])
            done.set()

        store.fetchRemindersMatchingPredicate_completion_(predicate, on_result)
        if not done.wait(timeout=10):
            raise TimeoutError("Reminders did not answer within 10 seconds")

        return [_to_task(reminder) for reminder in found]

    def set_task_completed(self, task_id: str, completed: bool) -> Task:
        store = _get_store()
        reminder = store.calendarItemWithIdentifier_(task_id)
        # Calendar events have ids too: only a reminder can be checked.
        if not isinstance(reminder, EKReminder):
            raise LookupError(f"No reminder with id {task_id!r}")
        # Apple fills in the completion date when checked, and clears it when unchecked.
        reminder.setCompleted_(completed)
        # commit=True: written to Reminders now, then iCloud carries it to the other devices.
        saved, error = store.saveReminder_commit_error_(reminder, True, None)
        if not saved:
            raise RuntimeError(f"Reminders refused the change: {error}")
        return _to_task(reminder)

    def list_events(self, start: date, end: date) -> list[Event]:
        store = _get_store()
        # From midnight of the start day to midnight after the end day: both days included.
        predicate = store.predicateForEventsWithStartDate_endDate_calendars_(
            _to_nsdate(start), _to_nsdate(end + timedelta(days=1)), None  # every calendar
        )
        events = store.eventsMatchingPredicate_(predicate) or []
        return [
            Event(
                id=event.eventIdentifier(),
                title=event.title() or "",
                start=_to_datetime(event.startDate()),
                end=_to_datetime(event.endDate()),
                all_day=bool(event.isAllDay()),
                calendar_title=event.calendar().title(),
                location=event.location() or None,
            )
            for event in events
        ]
