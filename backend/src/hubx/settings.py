"""The single place where settings are read."""

import os
from dataclasses import dataclass
from pathlib import Path

# Where macOS expects an app to keep its files, inside the home folder of whoever runs it.
DEFAULT_DATA_DIR = Path.home() / "Library" / "Application Support" / "HubX"


@dataclass(frozen=True)
class Settings:
    # "fake" for invented data, "eventkit" for the real Reminders and Calendar.
    source: str = os.environ.get("HUBX_SOURCE", "fake")
    # Never exposed to the network: only this Mac can reach the server.
    host: str = "127.0.0.1"
    port: int = 8000
    # HUBX_RELOAD=1 restarts the server whenever a source file changes, for development.
    # Off by default: the finished app has no reason to watch its own files.
    reload: bool = os.environ.get("HUBX_RELOAD") == "1"
    # Personal files (the saved layout, later more), kept out of the repository.
    # Tests point it to a temporary folder so they never touch the real files.
    data_dir: Path = Path(os.environ.get("HUBX_DATA_DIR", DEFAULT_DATA_DIR))


settings = Settings()
