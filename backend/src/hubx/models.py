"""The contract between the server and the interface.

Each class describes one object as it travels in JSON from the API to the
widgets. frontend/src/types.ts describes the same objects on the other side:
the two files must always change together.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class Task(BaseModel):
    """A reminder, read from the reminders source."""

    id: str
    title: str
    list_title: str
    # A day, never a time: a due date is the day the task is worked on.
    due: date | None = None
    # The last day the task can be done. Reminders has no such field: it comes
    # from the local database (deadlines.py), never from the reminders source.
    deadline: date | None = None
    completed: bool = False
    notes: str | None = None


class Event(BaseModel):
    """A calendar event, read from the calendar source."""

    id: str
    title: str
    start: datetime
    end: datetime
    all_day: bool = False
    calendar_title: str
    location: str | None = None


# Where the Mail widget puts a mail: listed first, under "To check", or folded at the end.
Zone = Literal["show", "check", "fold"]


class Mail(BaseModel):
    """A mail of the inbox, as the Mail widget shows it: headers only, never the body."""

    id: str
    # The short name given when the mailbox was connected: etudiant, pro, perso.
    mailbox: str
    # The display name if the sender has one ("Kraken"), else the address.
    sender: str
    subject: str
    # When Gmail received it, with its time zone. Not the Date header, which is
    # written by the sender's machine and can be off by hours.
    received: datetime
    # Not yet opened. The widget shows these by default, the read ones on demand.
    unread: bool
    # The first words of the text, as Gmail's own list shows them. Empty if the mail has no text.
    snippet: str
    # Given by the sorting model. None when it is not installed or failed: shown like the others.
    zone: Zone | None = None


class Attachment(BaseModel):
    """A file joined to a mail. Listed by name only: its content is never downloaded."""

    filename: str
    # What kind of file it is, as the mail declares it: "application/pdf", "image/png".
    mime_type: str
    # In bytes, as Gmail measures it.
    size: int


class MailDetail(Mail):
    """One mail as opened in the widget: everything of Mail, plus what only an open mail needs.

    Inherits id, mailbox, sender, subject, received, unread and snippet from Mail.
    """

    # The bare address behind the sender's name: "noreply@kraken.com".
    sender_address: str
    # The To header as written: one or several addresses.
    to: str
    # The body in a single version: the HTML one when the mail has it, else the plain text.
    body: str
    # Tells the widget how to show the body: HTML in an isolated frame, text as it is.
    body_type: Literal["html", "text"]
    attachments: list[Attachment] = []


class MailboxError(BaseModel):
    """A mailbox that could not be read. The other mailboxes are still shown."""

    mailbox: str
    message: str


class MailInbox(BaseModel):
    """The answer of GET /api/mail: the mails of every mailbox, newest first, and the mailboxes that failed."""

    mails: list[Mail]
    errors: list[MailboxError] = []
    # The address behind each mailbox name, for the titles of the widget: {"pro": "...@gmail.com"}.
    # A mailbox that failed has no address here.
    addresses: dict[str, str] = {}


class LayoutEntry(BaseModel):
    """Where one widget sits on the board, and how big it is."""

    id: str
    # A cell of the board, counted from the top left corner.
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    # Width and height in whole cells: a widget never stops halfway through a cell.
    w: int = Field(ge=1)
    h: int = Field(ge=1)
