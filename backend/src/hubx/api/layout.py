"""Save and reload where the widgets sit on the board."""

import json
import os

from fastapi import APIRouter

from hubx.models import LayoutEntry
from hubx.settings import settings

router = APIRouter()

LAYOUT_FILE = "layout.json"


@router.get("/layout")
def read_layout() -> list[LayoutEntry]:
    path = settings.data_dir / LAYOUT_FILE
    # Nothing saved yet: an empty list tells the interface to use its default places.
    if not path.exists():
        return []
    return [LayoutEntry(**entry) for entry in json.loads(path.read_text())]


@router.put("/layout")
def save_layout(layout: list[LayoutEntry]) -> list[LayoutEntry]:
    path = settings.data_dir / LAYOUT_FILE
    # The folder does not exist on first launch.
    path.parent.mkdir(parents=True, exist_ok=True)
    # Write the new version beside the old one, then swap them in one step: if the Mac
    # stops halfway through the writing, layout.json still holds the previous layout.
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps([entry.model_dump() for entry in layout], indent=2))
    os.replace(tmp, path)
    return layout
