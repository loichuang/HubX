"""Save and reload where the widgets sit on the board."""

import json
import os

from fastapi import APIRouter

from hubx.models import LayoutEntry
from hubx.settings import settings

router = APIRouter()

LAYOUT_FILE = "layout.json"

# Until 20 December 2026 a widget had one of three sizes, saved as "size": "large".
# The cells each one took, to read a layout.json written in that old format.
OLD_SIZES = {"small": (1, 1), "medium": (2, 1), "large": (2, 2)}


def _from_old_format(entry: dict) -> dict:
    """An entry saved with "size" becomes the same entry with w and h. A new one is left as is."""
    if "size" not in entry:
        return entry
    w, h = OLD_SIZES[entry["size"]]
    # Everything but "size", plus the two numbers that replace it.
    return {**{k: v for k, v in entry.items() if k != "size"}, "w": w, "h": h}


@router.get("/layout")
def read_layout() -> list[LayoutEntry]:
    path = settings.data_dir / LAYOUT_FILE
    # Nothing saved yet: an empty list tells the interface to use its default places.
    if not path.exists():
        return []
    # Read only: the file takes the new format at the next save, when a widget moves.
    return [LayoutEntry(**_from_old_format(entry)) for entry in json.loads(path.read_text())]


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
