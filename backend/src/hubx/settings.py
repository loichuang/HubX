"""The single place where settings are read."""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    # "fake" for invented data, "eventkit" for the real Reminders and Calendar.
    source: str = os.environ.get("HUBX_SOURCE", "fake")
    # Never exposed to the network: only this Mac can reach the server.
    host: str = "127.0.0.1"
    port: int = 8000


settings = Settings()
