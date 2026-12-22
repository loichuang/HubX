"""Google sign-in for the Gmail widget: one token file per mailbox.

Connecting a mailbox is done once, by hand, from the terminal:

    .venv/bin/python -m hubx.sources.gmail_auth <name>

The server itself never opens a browser: it only loads the saved tokens,
refreshes them when they expire, and reports a mailbox that must be reconnected.
"""

import os
import re
import sys
from pathlib import Path

from google.auth.exceptions import RefreshError
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow

from hubx.settings import settings

# Read, and change labels: enough to mark a mail as read. HubX can neither send a mail
# nor delete one for good (gmail.modify has no permanent deletion).
SCOPES = ["https://www.googleapis.com/auth/gmail.modify"]

# A mailbox name becomes part of a file name, so only plain characters are accepted.
VALID_NAME = re.compile(r"[a-z0-9_]{1,30}")


class MailboxNotConnected(Exception):
    """The mailbox has no usable token, or one with too few permissions: it must be connected again by hand."""


def credentials_path() -> Path:
    # The identity of the HubX app at Google, downloaded from the Cloud console.
    return settings.data_dir / "credentials.json"


def token_path(mailbox: str) -> Path:
    if not VALID_NAME.fullmatch(mailbox):
        raise ValueError(f"Invalid mailbox name: {mailbox!r} (lowercase letters, digits, _)")
    return settings.data_dir / f"token_{mailbox}.json"


def _save(path: Path, creds: Credentials) -> None:
    # The token file also holds the app secret: readable by its owner only (600).
    # Written to a temporary file first, then swapped in, so a crash never leaves half a file.
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.tmp")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as file:
        file.write(creds.to_json())
    os.replace(temporary, path)


def load_credentials(mailbox: str) -> Credentials:
    """Return valid credentials for a connected mailbox, refreshing them if needed."""
    path = token_path(mailbox)
    if not path.exists():
        raise MailboxNotConnected(mailbox)

    # Read with the permissions the token was really granted, saved in its file.
    creds = Credentials.from_authorized_user_file(str(path))
    # A token granted before a permission was added (gmail.readonly, before gmail.modify)
    # would read fine and then fail on the first mail marked as read: refused now instead.
    if not creds.has_scopes(SCOPES):
        raise MailboxNotConnected(mailbox)
    if creds.valid:
        return creds

    # The access token lasts one hour; the refresh token gets a new one silently.
    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
        except RefreshError as error:
            # Access revoked, or the 7 days of testing mode are over.
            raise MailboxNotConnected(mailbox) from error
        _save(path, creds)
        return creds

    raise MailboxNotConnected(mailbox)


def connect(mailbox: str) -> Credentials:
    """Open the Google consent page in the browser and save the tokens. Run by hand only."""
    path = token_path(mailbox)
    if not credentials_path().exists():
        raise FileNotFoundError(f"Missing {credentials_path()}: download it from the Google Cloud console")

    flow = InstalledAppFlow.from_client_secrets_file(str(credentials_path()), SCOPES)
    # port=0: the system picks a free port for the redirect to http://localhost.
    # prompt="consent": Google always returns a refresh token, even on a second connection.
    creds = flow.run_local_server(port=0, prompt="consent")
    _save(path, creds)
    return creds


def _connected_address(creds: Credentials) -> str:
    # Asks Gmail which address was actually chosen in the browser, to catch a wrong account.
    from googleapiclient.discovery import build

    gmail = build("gmail", "v1", credentials=creds, cache_discovery=False)
    return gmail.users().getProfile(userId="me").execute()["emailAddress"]


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python -m hubx.sources.gmail_auth <mailbox name>")
    name = sys.argv[1]
    credentials = connect(name)
    print(f"Mailbox '{name}' connected to {_connected_address(credentials)}")
    print(f"Token saved in {token_path(name)}")
