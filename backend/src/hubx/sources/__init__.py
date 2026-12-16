"""Pick the data source named in the settings."""

from hubx.settings import settings
from hubx.sources.base import Source


def get_source() -> Source:
    if settings.source == "eventkit":
        from hubx.sources.eventkit import EventKitSource  # macOS only
        return EventKitSource()
    from hubx.sources.fake import FakeSource
    return FakeSource()
