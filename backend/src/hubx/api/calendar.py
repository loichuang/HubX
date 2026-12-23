from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query

from hubx.models import Event
from hubx.sources import Source, get_source

router = APIRouter()


# A month on screen is six weeks: a wider window is never needed, and EventKit is slow on large ones.
MAX_DAYS = 62


@router.get("/calendar")
def list_events(
    days: int = Query(7, ge=0, le=MAX_DAYS),
    start: date | None = None,
    source: Source = Depends(get_source),
) -> list[Event]:
    """From `start` (today if not given) and the following `days` days.

    The month view starts on the Monday before the 1st, in the past: hence `start`.
    """
    first = start or date.today()
    return source.list_events(first, first + timedelta(days=days))
