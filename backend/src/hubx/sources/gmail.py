"""The latest mails of every connected mailbox, for the Mail widget.

Two ideas keep it fast:
- the mailboxes are read at the same time, one thread each, since none needs another;
- inside a mailbox, requests are grouped in batches, instead of one round trip
  to Google per request.

The widget shows the unread mails by default and the read ones on demand, so both
are fetched at once: switching between them never waits for Google.

Each mail also gets a zone (shown, to check, folded) from sorting.py, when the model is
installed. It needs the whole text, so a mail is downloaded in full once, the first time
it is seen. Its text never changes: the zone is kept, the text is not.
"""

import base64
import logging
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from email.message import Message
from email.utils import parseaddr
from html import unescape
from threading import Lock
from time import sleep
from zoneinfo import ZoneInfo

from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from hubx.models import Attachment, Mail, MailboxError, MailDetail, MailInbox, Zone
from hubx.settings import settings
from hubx.sorting import body_text, is_installed, model_input, score_apart, zone
from hubx.sources.gmail_auth import MailboxNotConnected, load_credentials

logger = logging.getLogger(__name__)

# Per mailbox: the latest unread mails, and the latest mails whether read or not.
# Together at most 40 details in one batch; Gmail advises at most 50 requests per batch.
LATEST = 20
# Unread mails of the last 30 days only. Mailboxes hold hundreds of mails never opened, some
# years old: without a limit, every mail read lets an older one come up, back to 2022.
# They stay unread in Gmail, HubX just leaves them out. The second list has no limit:
# it is the 20 latest anyway.
UNREAD_DAYS = 30
QUERIES = [f"is:unread in:inbox newer_than:{UNREAD_DAYS}d", "in:inbox"]
PARIS = ZoneInfo("Europe/Paris")
# Gmail runs the requests of a batch at the same time, and refuses some of them (429, "too many
# concurrent requests for user") when the three mailboxes are read at once. A refused mail is
# asked again after a pause that doubles. Measured on 22 December: up to 14 mails of 39 refused,
# all of them given on the next try.
RETRY_PAUSES = [0.5, 1.0, 2.0]


def connected_mailboxes() -> list[str]:
    """Every mailbox with a token file: connecting one is enough to make it appear."""
    return sorted(path.stem.removeprefix("token_") for path in settings.data_dir.glob("token_*.json"))


# --- The zone of each mail ------------------------------------------------------

# The zones already found, by mailbox and mail id. Kept in memory only: lost when HubX stops.
_zones: dict[tuple[str, str], Zone] = {}
# The new mails, waiting for their zone: the body, and the text the model reads.
_waiting: dict[tuple[str, str], tuple[str, str]] = {}
# Two windows can ask for the mails together: only one at a time starts the model.
_model_lock = Lock()
# Set when the model fails, so that HubX does not start it again every minute for nothing.
_model_failed = False


def _all_texts(part: dict, mime_type: str) -> list[str]:
    """Every text of one type in the mail, files left out.

    Not _walk, which keeps the first text only, for display: the model learned on all of them,
    read as utf-8. See sorting.py: the text must be made the same way as in training.
    """
    if part.get("mimeType") == mime_type and not part.get("filename"):
        data = part.get("body", {}).get("data", "")
        return [base64.urlsafe_b64decode(data + "==").decode("utf-8", errors="replace")]
    return [text for child in part.get("parts", []) for text in _all_texts(child, mime_type)]


def _keep_text(mailbox: str, detail: dict) -> None:
    """Put a mail downloaded in full among those waiting for a zone."""
    payload = detail["payload"]
    body = body_text("\n".join(_all_texts(payload, "text/plain")), "\n".join(_all_texts(payload, "text/html")))
    text = model_input(_header(payload, "From") or "", _header(payload, "Subject") or "", body)
    _waiting[mailbox, detail["id"]] = (body, text)


def _sort_new_mails() -> None:
    """Give a zone to every waiting mail, all mailboxes together: the model starts once, or not at all."""
    global _model_failed
    with _model_lock:
        new = {}
        while _waiting:
            key, texts = _waiting.popitem()
            # Another request may have sorted it while this one waited for its turn.
            if key not in _zones:
                new[key] = texts
        if not new or _model_failed:
            return
        try:
            scores = score_apart([text for _, text in new.values()])
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            # The mails are still listed, without a zone. Restarting HubX tries again.
            # Only the kind of error is logged: its details could quote a mail.
            logger.warning("Mails are not sorted: the model failed (%s)", type(error).__name__)
            _model_failed = True
            return
        for (key, (body, _)), score in zip(new.items(), scores, strict=True):
            _zones[key] = zone(score, body)


# --- The list of mails ----------------------------------------------------------

def _to_mail(mailbox: str, detail: dict) -> Mail:
    headers = {h["name"]: h["value"] for h in detail["payload"]["headers"]}
    # "Kraken <noreply@kraken.com>" gives ("Kraken", "noreply@kraken.com").
    name, address = parseaddr(headers.get("From", ""))
    return Mail(
        id=detail["id"],
        mailbox=mailbox,
        sender=name or address or "?",
        subject=headers.get("Subject", "(no subject)"),
        # internalDate: when Gmail received the mail, in milliseconds since 1970, UTC.
        received=datetime.fromtimestamp(int(detail["internalDate"]) / 1000, PARIS),
        # Gmail marks an unopened mail with the UNREAD label.
        unread="UNREAD" in detail.get("labelIds", []),
        # Given with every answer, at no extra cost, but written as HTML: "l&#39;offre" becomes "l'offre".
        snippet=unescape(detail.get("snippet", "")),
        # None for a mail not sorted yet, or when the model is not installed.
        zone=_zones.get((mailbox, detail["id"])),
    )


def read_mailbox(mailbox: str) -> tuple[str, list[Mail]]:
    """The address of one mailbox and its latest mails, unread and read.

    Two round trips to Google, whatever the number of mails.
    """
    # Each thread builds its own client: the underlying connection is not safe to share between threads.
    gmail = build("gmail", "v1", credentials=load_credentials(mailbox), cache_discovery=False)

    # Round trip 1: in one batch, the address of the mailbox and the two lists, which only give ids.
    # An unread mail older than the 20 latest mails still comes through the first list.
    ids: list[str] = []
    profile: dict = {}

    def on_first(request_id: str, answer: dict, error: HttpError | None) -> None:
        if error is not None:
            raise error
        # The request_id given to batch.add tells which request this answer belongs to.
        if request_id == "profile":
            profile.update(answer)
            return
        for message in answer.get("messages", []):
            # A recent unread mail is in both lists: kept once.
            if message["id"] not in ids:
                ids.append(message["id"])

    first = gmail.new_batch_http_request(callback=on_first)
    first.add(gmail.users().getProfile(userId="me"), request_id="profile")
    for number, query in enumerate(QUERIES):
        first.add(gmail.users().messages().list(userId="me", q=query, maxResults=LATEST), request_id=f"list-{number}")
    first.execute()
    address = profile["emailAddress"]
    if not ids:
        return address, []

    # Round trip 2: one batch carrying a request per mail. Google answers them all at once,
    # and calls on_answer once per mail, with either its details or the error it got.
    # The mails Gmail refused for now are asked again, so the list sent back is always whole:
    # a partial one would make mails vanish from the widget and come back a minute later.
    #
    # A mail without a zone yet is asked in full, the others without their body. Same number of
    # requests either way, and a minute later only the new mails are still downloaded.
    can_sort = is_installed() and not _model_failed
    to_sort = {i for i in ids if (mailbox, i) not in _zones} if can_sort else set()
    details: list[dict] = []
    waiting = ids
    for pause in [0.0, *RETRY_PAUSES]:
        sleep(pause)
        refused: list[str] = []
        last_refusal: list[HttpError] = []

        def on_answer(request_id: str, detail: dict, error: HttpError | None) -> None:
            if error is None:
                details.append(detail)
            elif error.status_code == 429 or error.status_code >= 500:
                # A refusal for now, not an answer about the mail: asked again.
                refused.append(request_id)
                last_refusal[:] = [error]
            # Any other error, mostly 404 for a mail deleted in between: skipped, the others are kept.

        batch = gmail.new_batch_http_request(callback=on_answer)
        for message_id in waiting:
            if message_id in to_sort:
                what = {"format": "full"}
            else:
                what = {"format": "metadata", "metadataHeaders": ["From", "Subject"]}
            # The mail's id as request_id: the refused ones are known by it.
            batch.add(gmail.users().messages().get(userId="me", id=message_id, **what), request_id=message_id)
        batch.execute()
        if not refused:
            for detail in details:
                if detail["id"] in to_sort:
                    _keep_text(mailbox, detail)
            return address, [_to_mail(mailbox, detail) for detail in details]
        waiting = refused

    # Still refused after every try: the mailbox shows an error rather than a list missing mails.
    raise last_refusal[0]


def _read_or_explain(mailbox: str) -> tuple[str, list[Mail]] | MailboxError:
    # Runs inside a thread: an error is returned as a value, so one broken mailbox never hides the others.
    try:
        return read_mailbox(mailbox)
    except MailboxNotConnected:
        return MailboxError(mailbox=mailbox, message="Not connected: run python -m hubx.sources.gmail_auth " + mailbox)
    except HttpError as error:
        return MailboxError(mailbox=mailbox, message=f"Gmail answered {error.status_code}")
    except OSError:
        return MailboxError(mailbox=mailbox, message="Gmail could not be reached (network)")


def read_inbox() -> MailInbox:
    """Every connected mailbox read at the same time, merged into one list, newest first, with their addresses."""
    mailboxes = connected_mailboxes()
    inbox = MailInbox(mails=[], errors=[])
    if not mailboxes:
        return inbox

    # One thread per mailbox. The total time is that of the slowest mailbox, not the sum.
    # map keeps the order of the mailboxes, whatever the order they finish in.
    with ThreadPoolExecutor(max_workers=len(mailboxes)) as pool:
        for mailbox, result in zip(mailboxes, pool.map(_read_or_explain, mailboxes)):
            if isinstance(result, MailboxError):
                inbox.errors.append(result)
            else:
                address, mails = result
                inbox.addresses[mailbox] = address
                inbox.mails.extend(mails)

    # Once every mailbox is read. A minute without a new mail starts nothing.
    _sort_new_mails()
    for mail in inbox.mails:
        # The new mails were built before their zone was known.
        mail.zone = _zones.get((mail.mailbox, mail.id))
    inbox.mails.sort(key=lambda mail: mail.received, reverse=True)
    return inbox


# --- One mail, opened -----------------------------------------------------------

def _header(part: dict, name: str) -> str | None:
    """One header of a part. Header names are case-insensitive: Content-Type, content-type."""
    for header in part.get("headers", []):
        if header["name"].lower() == name.lower():
            return header["value"]
    return None


def _charset(part: dict) -> str:
    """The character set a part declares in its Content-Type header, utf-8 if it says nothing."""
    content_type = _header(part, "Content-Type")
    if content_type is None:
        return "utf-8"
    # The standard library reads 'text/html; charset="iso-8859-1"' for us.
    parsed = Message()
    parsed["Content-Type"] = content_type
    return parsed.get_content_charset() or "utf-8"


def _is_inline_image(part: dict) -> bool:
    """A picture drawn inside the HTML (<img src="cid:logo">), not a file sent to the reader.

    It carries a Content-ID for the HTML to point at. Some mail apps also give a Content-ID
    to real attachments, so a part explicitly declared "attachment" stays an attachment.
    """
    disposition = (_header(part, "Content-Disposition") or "").lower()
    return _header(part, "Content-ID") is not None and not disposition.startswith("attachment")


def _decode(data: str, charset: str) -> str:
    """Gmail's base64url, then text: utf-8 first, the declared character set only if that fails.

    Gmail converts text parts to utf-8 before sending them, but leaves the header as the sender
    wrote it: a mail that says iso-8859-1 arrives in utf-8, and reading it as declared turns
    "é" into "Ã©". Valid utf-8 is almost never an accident, so it is tried first; the declared
    set stays as a fallback in case a part ever arrives unconverted.
    """
    # Gmail drops the "=" padding at the end; the decoder needs it back.
    raw = base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        pass
    try:
        return raw.decode(charset, errors="replace")
    except LookupError:
        # A character set Python does not know: utf-8 is the most likely guess.
        return raw.decode("utf-8", errors="replace")


def _walk(part: dict, bodies: dict[str, str], attachments: list[Attachment]) -> None:
    """Visit a part and all its children, keeping the first HTML body, the first text body,
    and every attachment."""
    mime_type = part.get("mimeType", "")
    body = part.get("body", {})

    # A part with a file name and an attachmentId is a file: Gmail did not send its content.
    if part.get("filename") and body.get("attachmentId"):
        # Logos and pictures of the HTML have a file name too, but are not files for the reader.
        if not _is_inline_image(part):
            attachments.append(Attachment(filename=part["filename"], mime_type=mime_type, size=body.get("size", 0)))
        return

    # The first one found wins: a later text/html is a forwarded or quoted mail, not this one.
    if mime_type in ("text/html", "text/plain") and body.get("data"):
        kind = "html" if mime_type == "text/html" else "text"
        bodies.setdefault(kind, _decode(body["data"], _charset(part)))

    # multipart/... parts hold no body of their own, only children: go down into each.
    for child in part.get("parts", []):
        _walk(child, bodies, attachments)


def read_message(mailbox: str, message_id: str) -> MailDetail:
    """One mail in full: its body and the list of its attachments, never their content.

    Raises MailboxNotConnected, or HttpError (404 if no mail has this id).
    """
    gmail = build("gmail", "v1", credentials=load_credentials(mailbox), cache_discovery=False)
    # format="full": every header and the tree of parts, attachments as references only.
    detail = gmail.users().messages().get(userId="me", id=message_id, format="full").execute()

    bodies: dict[str, str] = {}
    attachments: list[Attachment] = []
    _walk(detail["payload"], bodies, attachments)

    headers = {h["name"]: h["value"] for h in detail["payload"].get("headers", [])}
    _, address = parseaddr(headers.get("From", ""))
    # The HTML version when there is one: it is the mail as its sender meant it to look.
    body_type = "html" if "html" in bodies else "text"

    return MailDetail(
        # Everything a Mail of the list has, read the same way.
        **_to_mail(mailbox, detail).model_dump(),
        sender_address=address,
        to=headers.get("To", ""),
        body=bodies.get(body_type, ""),
        body_type=body_type,
        attachments=attachments,
    )


def set_unread(mailbox: str, message_id: str, unread: bool) -> bool:
    """Mark one mail as read (unread=False) or unread again (True). Returns its state as Gmail saved it.

    The only change HubX makes to a mailbox: adding or removing Gmail's UNREAD label.
    Raises MailboxNotConnected, or HttpError (404 if no mail has this id).
    """
    gmail = build("gmail", "v1", credentials=load_credentials(mailbox), cache_discovery=False)
    labels = {"addLabelIds": ["UNREAD"]} if unread else {"removeLabelIds": ["UNREAD"]}
    # Gmail answers with the mail's labels after the change: the truth, not what was asked.
    changed = gmail.users().messages().modify(userId="me", id=message_id, body=labels).execute()
    return "UNREAD" in changed.get("labelIds", [])
