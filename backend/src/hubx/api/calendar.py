from datetime import date, timedelta

from fastapi import APIRouter, Depends

from hubx.models import Event
from hubx.sources import Source, get_source

router = APIRouter()


@router.get("/calendar")
def list_events(days: int = 7, source: Source = Depends(get_source)) -> list[Event]:
    """Today and the following `days` days."""
    today = date.today()
    return source.list_events(today, today + timedelta(days=days))
