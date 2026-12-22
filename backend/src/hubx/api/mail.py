from collections.abc import Callable, Iterator
from contextlib import contextmanager

from fastapi import APIRouter, Body, Depends, HTTPException
from googleapiclient.errors import HttpError

from hubx.models import MailDetail, MailInbox
from hubx.sources.gmail import read_inbox, read_message, set_unread
from hubx.sources.gmail_auth import MailboxNotConnected

router = APIRouter()


# Each route gets its Gmail function from a dependency. Tests replace them, so they never reach Google.
def get_mail_reader() -> Callable[[], MailInbox]:
    return read_inbox


def get_message_reader() -> Callable[[str, str], MailDetail]:
    return read_message


def get_unread_setter() -> Callable[[str, str, bool], bool]:
    return set_unread


@contextmanager
def gmail_errors(mailbox: str, message_id: str) -> Iterator[None]:
    """Turn what can go wrong with one mail into an HTTP answer the widget can explain."""
    try:
        yield
    except ValueError:
        # token_path refused the name: it could have pointed outside the data folder.
        raise HTTPException(status_code=400, detail=f"Invalid mailbox name {mailbox!r}")
    except MailboxNotConnected:
        raise HTTPException(status_code=409, detail=f"Mailbox {mailbox!r} is not connected")
    except HttpError as error:
        if error.status_code == 404:
            raise HTTPException(status_code=404, detail=f"No mail {message_id!r} in {mailbox!r}")
        # Google failed, not HubX: 502 means "the server behind me answered badly".
        raise HTTPException(status_code=502, detail=f"Gmail answered {error.status_code}")
    except OSError:
        raise HTTPException(status_code=502, detail="Gmail could not be reached (network)")


# Plain def, not async def: reading Gmail blocks while waiting for Google, so FastAPI
# runs these routes in a worker thread and the server keeps answering the other widgets.
@router.get("/mail")
def list_mail(read: Callable[[], MailInbox] = Depends(get_mail_reader)) -> MailInbox:
    """The latest mails of every connected mailbox, newest first, and the mailboxes that failed."""
    return read()


@router.get("/mail/{mailbox}/{message_id}")
def open_mail(
    mailbox: str,
    message_id: str,
    read: Callable[[str, str], MailDetail] = Depends(get_message_reader),
) -> MailDetail:
    """One mail in full. Reading changes nothing: marking it as read is the PATCH below."""
    with gmail_errors(mailbox, message_id):
        return read(mailbox, message_id)


@router.patch("/mail/{mailbox}/{message_id}")
def mark_mail(
    mailbox: str,
    message_id: str,
    # The body is {"unread": false} to mark as read, {"unread": true} to mark as unread again.
    unread: bool = Body(embed=True),
    set_state: Callable[[str, str, bool], bool] = Depends(get_unread_setter),
) -> dict[str, bool]:
    """Mark one mail as read or unread, and answer with the state Gmail saved."""
    with gmail_errors(mailbox, message_id):
        return {"unread": set_state(mailbox, message_id, unread)}
