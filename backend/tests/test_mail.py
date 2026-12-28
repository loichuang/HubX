"""The Mail widget's backend, tested without ever reaching Google.

The real reading is replaced by invented mails, or by a fake Gmail client.
To check the real mailboxes by hand: .venv/bin/python scripts/check_gmail.py
"""

import base64
from datetime import UTC, datetime, timedelta

import httplib2
import pytest
from fastapi.testclient import TestClient
from googleapiclient.errors import HttpError

from hubx import sorting
from hubx.api import mail
from hubx.main import app
from hubx.models import Attachment, Mail, MailboxError, MailDetail, MailInbox
from hubx.settings import Settings
from hubx.sources import gmail
from hubx.sources.gmail_auth import MailboxNotConnected, token_path

# The server answers only to its own name, see main.py.
client = TestClient(app, base_url="http://127.0.0.1")

NOW = datetime(2026, 12, 22, 10, 0, tzinfo=gmail.PARIS)


def invented_mail(mailbox: str, minutes_ago: int, unread: bool = True) -> Mail:
    return Mail(id=f"{mailbox}-{minutes_ago}", mailbox=mailbox, sender="Someone",
                subject="Hello", received=NOW - timedelta(minutes=minutes_ago), unread=unread,
                snippet="First words")


@pytest.fixture(autouse=True)
def no_real_mailbox(monkeypatch, tmp_path):
    # An empty data folder: no test can find, let alone use, the real tokens.
    monkeypatch.setattr(gmail, "settings", Settings(data_dir=tmp_path))
    # No sorting model either, and nothing remembered from the previous test.
    monkeypatch.setattr(sorting, "settings", Settings(data_dir=tmp_path))
    monkeypatch.setattr(gmail, "_zones", {})
    monkeypatch.setattr(gmail, "_waiting", {})
    monkeypatch.setattr(gmail, "_model_failed", False)
    yield
    app.dependency_overrides.clear()


def serve(inbox: MailInbox) -> None:
    # The route reads whatever get_mail_reader gives it: here, a fixed answer.
    app.dependency_overrides[mail.get_mail_reader] = lambda: (lambda: inbox)


# --- 1 to 3: the route ---------------------------------------------------------

def test_mail_route_answers_with_the_contract():
    serve(MailInbox(mails=[invented_mail("pro", 5)], errors=[]))
    response = client.get("/api/mail")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"mails", "errors", "addresses"}
    assert set(body["mails"][0]) == {"id", "mailbox", "sender", "subject", "received", "unread", "snippet", "zone"}
    # The date keeps its time zone, so the interface never guesses it.
    assert body["mails"][0]["received"].endswith("+01:00")


def test_a_broken_mailbox_does_not_hide_the_others():
    serve(MailInbox(mails=[invented_mail("pro", 5)],
                    errors=[MailboxError(mailbox="perso", message="Gmail answered 500")]))
    body = client.get("/api/mail").json()
    assert [m["mailbox"] for m in body["mails"]] == ["pro"]
    assert body["errors"] == [{"mailbox": "perso", "message": "Gmail answered 500"}]


def test_no_connected_mailbox_gives_an_empty_inbox():
    # The real reading, with an empty data folder: nothing to read, and no error either.
    body = client.get("/api/mail").json()
    assert body == {"mails": [], "errors": [], "addresses": {}}


# --- 4 and 5: reading every mailbox at once ------------------------------------

def test_mailboxes_are_merged_newest_first(monkeypatch):
    monkeypatch.setattr(gmail, "connected_mailboxes", lambda: ["etudiant", "pro"])
    by_mailbox = {
        "etudiant": [invented_mail("etudiant", 30), invented_mail("etudiant", 1)],
        "pro": [invented_mail("pro", 10)],
    }
    # read_mailbox gives a pair: the address of the mailbox, then its mails.
    monkeypatch.setattr(gmail, "read_mailbox", lambda name: (f"{name}@x.fr", by_mailbox[name]))

    inbox = gmail.read_inbox()
    assert [m.id for m in inbox.mails] == ["etudiant-1", "pro-10", "etudiant-30"]
    assert inbox.errors == []
    # Each address is filed under its own mailbox, whatever order the threads finished in.
    assert inbox.addresses == {"etudiant": "etudiant@x.fr", "pro": "pro@x.fr"}


def test_a_mailbox_without_token_is_reported_with_the_fix(monkeypatch):
    monkeypatch.setattr(gmail, "connected_mailboxes", lambda: ["perso", "pro"])

    def read(name: str) -> tuple[str, list[Mail]]:
        if name == "perso":
            raise MailboxNotConnected(name)
        return "pro@x.fr", [invented_mail("pro", 5)]

    monkeypatch.setattr(gmail, "read_mailbox", read)
    inbox = gmail.read_inbox()
    assert [m.mailbox for m in inbox.mails] == ["pro"]
    assert inbox.errors[0].mailbox == "perso"
    # The message says how to repair it, not only that it failed.
    assert "gmail_auth perso" in inbox.errors[0].message
    # The broken mailbox has no address: the widget shows its name only.
    assert inbox.addresses == {"pro": "pro@x.fr"}


# --- 6 and 7: turning Google's answer into a Mail, finding the mailboxes -------

def google_detail(message_id: str, sender: str, received_utc: datetime,
                  subject: str | None = "Hi", unread: bool = True, snippet: str = "First words") -> dict:
    headers = [{"name": "From", "value": sender}]
    if subject is not None:
        headers.append({"name": "Subject", "value": subject})
    # Google gives internalDate as a string of milliseconds since 1970.
    # Gmail says a mail is unread by giving it the UNREAD label.
    labels = ["INBOX", "UNREAD"] if unread else ["INBOX"]
    return {"id": message_id, "internalDate": str(int(received_utc.timestamp() * 1000)),
            "labelIds": labels, "snippet": snippet, "payload": {"headers": headers}}


def test_google_answer_becomes_a_mail():
    winter = datetime(2026, 12, 22, 9, 32, 59, tzinfo=UTC)

    named = gmail._to_mail("perso", google_detail("1", "Kraken <noreply@kraken.com>", winter))
    assert named.sender == "Kraken"
    # 9:32 UTC is 10:32 in Paris in winter.
    assert named.received.isoformat() == "2026-12-22T10:32:59+01:00"
    assert named.unread is True

    opened = gmail._to_mail("perso", google_detail("4", "a@b.fr", winter, unread=False))
    assert opened.unread is False

    # Gmail writes the snippet as HTML: its entities are turned back into characters.
    escaped = gmail._to_mail("perso", google_detail("5", "a@b.fr", winter, snippet="l&#39;offre &amp; vous"))
    assert escaped.snippet == "l'offre & vous"

    bare = gmail._to_mail("perso", google_detail("2", "noreply@kraken.com", winter))
    assert bare.sender == "noreply@kraken.com"

    no_subject = gmail._to_mail("perso", google_detail("3", "a@b.fr", winter, subject=None))
    assert no_subject.subject == "(no subject)"


def test_connected_mailboxes_come_from_the_token_files(tmp_path):
    for name in ["token_pro.json", "token_etudiant.json", "credentials.json"]:
        (tmp_path / name).write_text("{}")
    # credentials.json is the app's identity, not a mailbox: it must not appear.
    assert gmail.connected_mailboxes() == ["etudiant", "pro"]


# --- 8 and 9: one mailbox read through a fake Gmail, a mailbox name that is not allowed ---

class FakeGmail:
    """Imitates read_mailbox's two round trips: a batch of the profile and two lists, then a batch of get."""

    def __init__(self, address: str, details: dict[str, dict | None], refusals: dict[str, int] | None = None):
        self.address = address
        # None stands for a mail deleted between the lists and the details.
        self.details = details
        # How many times Gmail refuses each mail with a 429 before giving it.
        self.refusals = dict(refusals or {})
        self.queries: list[str] = []  # what read_mailbox searched for, in order
        self.get_batches: list[list[str]] = []  # the mails asked in each batch of details

    def users(self):
        return self

    def messages(self):
        return self

    # A request is only described here; the batch answers it when executed.
    def getProfile(self, userId):
        return ("profile", None)

    def list(self, userId, q, maxResults):
        self.queries.append(q)
        return ("list", q)

    def get(self, userId, id, **_):
        return ("get", id)

    def _answer_list(self, query: str) -> dict:
        ids = []
        for message_id, detail in self.details.items():
            # The deleted mail was still in the inbox when listed.
            is_unread = detail is not None and "UNREAD" in detail["labelIds"]
            if query == "in:inbox" or is_unread:
                ids.append(message_id)
        return {"messages": [{"id": i} for i in ids]}

    def new_batch_http_request(self, callback):
        fake = self

        class Batch:
            def __init__(self):
                self.requests = []

            def add(self, request, request_id=None):
                # Like Google: without a request_id of its own, a request is numbered.
                self.requests.append((request_id or str(len(self.requests)), request))

            def execute(self):
                asked = [argument for _, (kind, argument) in self.requests if kind == "get"]
                if asked:
                    fake.get_batches.append(asked)
                # Like Google: one answer per request, with its request_id, and either its result or its error.
                for request_id, (kind, argument) in self.requests:
                    if kind == "profile":
                        callback(request_id, {"emailAddress": fake.address}, None)
                    elif kind == "list":
                        callback(request_id, fake._answer_list(argument), None)
                    elif fake.refusals.get(argument, 0) > 0:
                        fake.refusals[argument] -= 1
                        error = HttpError(httplib2.Response({"status": 429}), b"Too many concurrent requests for user")
                        callback(request_id, None, error)
                    elif fake.details[argument] is None:
                        error = HttpError(httplib2.Response({"status": 404}), b"Not Found")
                        callback(request_id, None, error)
                    else:
                        callback(request_id, fake.details[argument], None)

        return Batch()


def test_lists_are_merged_and_a_deleted_mail_is_skipped(monkeypatch):
    when = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
    fake = FakeGmail("pro@x.fr", {
        "a": google_detail("a", "A <a@x.fr>", when, unread=True),
        "b": None,
        "c": google_detail("c", "C <c@x.fr>", when, unread=False),
    })
    monkeypatch.setattr(gmail, "load_credentials", lambda name: None)
    monkeypatch.setattr(gmail, "build", lambda *args, **kwargs: fake)

    address, found = gmail.read_mailbox("pro")
    assert address == "pro@x.fr"
    mails = {m.id: m for m in found}
    # "a" is in both lists but comes back once; "b" is gone; "c" comes from the second list only.
    assert sorted(mails) == ["a", "c"]
    assert mails["a"].unread is True
    assert mails["c"].unread is False
    assert all(m.mailbox == "pro" for m in mails.values())


def test_old_unread_mails_are_left_out(monkeypatch):
    # Years of mails never opened must not come up one by one as the recent ones are read.
    fake = FakeGmail("pro@x.fr", {})
    monkeypatch.setattr(gmail, "load_credentials", lambda name: None)
    monkeypatch.setattr(gmail, "build", lambda *args, **kwargs: fake)

    gmail.read_mailbox("pro")
    unread_query, all_query = fake.queries
    assert "is:unread" in unread_query and "newer_than:30d" in unread_query
    assert all_query == "in:inbox"


def test_mails_refused_for_now_are_asked_again_until_the_list_is_whole(monkeypatch):
    # Gmail refuses part of a batch when the mailboxes are read at once: the list must not
    # come back short, or mails vanish from the widget and come back a minute later.
    when = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
    fake = FakeGmail("perso@x.fr", {
        "a": google_detail("a", "a@x.fr", when),
        "b": google_detail("b", "b@x.fr", when),
        "c": google_detail("c", "c@x.fr", when),
    }, refusals={"b": 1, "c": 2})
    pauses: list[float] = []
    monkeypatch.setattr(gmail, "load_credentials", lambda name: None)
    monkeypatch.setattr(gmail, "build", lambda *args, **kwargs: fake)
    monkeypatch.setattr(gmail, "sleep", pauses.append)  # no real waiting in a test

    _, found = gmail.read_mailbox("perso")
    assert sorted(m.id for m in found) == ["a", "b", "c"]
    # Each new try asks only for the mails still refused, after a longer pause.
    assert [sorted(batch) for batch in fake.get_batches] == [["a", "b", "c"], ["b", "c"], ["c"]]
    assert [p for p in pauses if p > 0] == gmail.RETRY_PAUSES[:2]


def test_a_mailbox_still_refused_after_every_try_shows_an_error(monkeypatch):
    when = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
    fake = FakeGmail("perso@x.fr", {"a": google_detail("a", "a@x.fr", when)}, refusals={"a": 99})
    monkeypatch.setattr(gmail, "connected_mailboxes", lambda: ["perso"])
    monkeypatch.setattr(gmail, "load_credentials", lambda name: None)
    monkeypatch.setattr(gmail, "build", lambda *args, **kwargs: fake)
    monkeypatch.setattr(gmail, "sleep", lambda seconds: None)

    inbox = gmail.read_inbox()
    # An error the widget shows, never a list quietly missing mails.
    assert inbox.mails == []
    assert inbox.errors == [MailboxError(mailbox="perso", message="Gmail answered 429")]
    assert len(fake.get_batches) == 1 + len(gmail.RETRY_PAUSES)


@pytest.mark.parametrize("name", ["../secrets", "Pro", "my box", ""])
def test_a_mailbox_name_that_could_escape_the_folder_is_refused(name):
    # The name becomes part of a file name: anything but a-z, 0-9 and _ is refused.
    with pytest.raises(ValueError):
        token_path(name)


# --- 10 to 15: one mail opened, through invented MIME trees ---------------------

def encoded(text: str, charset: str = "utf-8") -> str:
    """Text as Gmail sends a body: base64url, without the "=" padding at the end."""
    return base64.urlsafe_b64encode(text.encode(charset)).decode().rstrip("=")


def part(mime_type: str, text: str | None = None, charset: str = "utf-8", filename: str = "",
         headers: dict[str, str] | None = None, children: list[dict] | None = None) -> dict:
    """One node of the tree Gmail gives with format="full"."""
    all_headers = {"Content-Type": f'{mime_type}; charset="{charset}"', **(headers or {})}
    node = {"mimeType": mime_type, "filename": filename,
            "headers": [{"name": k, "value": v} for k, v in all_headers.items()], "body": {"size": 0}}
    if filename:
        # A file: Gmail gives a reference to fetch it later, never its content.
        node["body"] = {"attachmentId": f"att-{filename}", "size": 1234}
    elif text is not None:
        node["body"] = {"data": encoded(text, charset), "size": len(text)}
    if children:
        node["parts"] = children
    return node


def walk(tree: dict) -> tuple[dict[str, str], list[Attachment]]:
    bodies: dict[str, str] = {}
    attachments: list[Attachment] = []
    gmail._walk(tree, bodies, attachments)
    return bodies, attachments


def test_a_plain_text_mail():
    bodies, attachments = walk(part("text/plain", "Bonjour"))
    assert bodies == {"text": "Bonjour"}
    assert attachments == []


def test_both_versions_are_found_in_an_alternative():
    bodies, _ = walk(part("multipart/alternative", children=[
        part("text/plain", "Bonjour"),
        part("text/html", "<p>Bonjour</p>"),
    ]))
    assert bodies == {"text": "Bonjour", "html": "<p>Bonjour</p>"}


def test_an_attachment_is_listed_and_the_body_still_found():
    _, attachments = walk(part("multipart/mixed", children=[
        part("multipart/alternative", children=[part("text/plain", "Ci-joint"), part("text/html", "<p>Ci-joint</p>")]),
        part("application/pdf", filename="facture.pdf"),
    ]))
    assert attachments == [Attachment(filename="facture.pdf", mime_type="application/pdf", size=1234)]


def test_pictures_of_the_html_are_not_attachments():
    bodies, attachments = walk(part("multipart/mixed", children=[
        part("multipart/related", children=[
            part("text/html", '<img src="cid:logo">'),
            # A logo drawn in the HTML: it has a Content-ID for the HTML to point at.
            part("image/png", filename="logo.png", headers={"Content-ID": "<logo>"}),
        ]),
        # A real file sent from a mail app that gives a Content-ID to everything.
        part("image/jpeg", filename="photo.jpg",
             headers={"Content-ID": "<photo>", "Content-Disposition": 'attachment; filename="photo.jpg"'}),
    ]))
    assert "html" in bodies
    assert [a.filename for a in attachments] == ["photo.jpg"]


def test_an_old_french_character_set_is_decoded():
    # Windows and old French systems still send latin-1: "é" is one byte, not two.
    bodies, _ = walk(part("text/plain", "Réunion à 10h", charset="iso-8859-1"))
    assert bodies["text"] == "Réunion à 10h"


def test_a_part_gmail_already_converted_to_utf8_is_not_decoded_twice():
    # Seen on a real mail: the header still says iso-8859-1, the bytes Gmail sends are utf-8.
    # Read as declared, "postulé" would become "postulÃ©".
    node = part("text/plain", charset="iso-8859-1")
    node["body"] = {"data": encoded("Merci d'avoir postulé", "utf-8"), "size": 22}
    bodies, _ = walk(node)
    assert bodies["text"] == "Merci d'avoir postulé"


def test_the_first_html_wins_over_a_forwarded_one():
    bodies, _ = walk(part("multipart/mixed", children=[
        part("text/html", "<p>Mon message</p>"),
        part("message/rfc822", children=[part("text/html", "<p>Le mail transféré</p>")]),
    ]))
    assert bodies["html"] == "<p>Mon message</p>"


# --- 16 and 17: read_message and set_unread, through a fake Gmail -----------------

class FakeGmailForOne:
    """Imitates the single calls of read_message (get) and set_unread (modify)."""

    def __init__(self, detail: dict | None = None):
        self.detail = detail
        self.modified_with: dict | None = None

    def users(self):
        return self

    def messages(self):
        return self

    def get(self, userId, id, format):
        assert format == "full"
        return type("Call", (), {"execute": lambda _self: self.detail})()

    def modify(self, userId, id, body):
        self.modified_with = body
        labels = ["INBOX", "UNREAD"] if "addLabelIds" in body else ["INBOX"]
        return type("Call", (), {"execute": lambda _self: {"id": id, "labelIds": labels}})()


def use_fake(monkeypatch, fake: FakeGmailForOne) -> None:
    monkeypatch.setattr(gmail, "load_credentials", lambda name: None)
    monkeypatch.setattr(gmail, "build", lambda *args, **kwargs: fake)


def test_read_message_builds_the_whole_mail(monkeypatch):
    tree = part("multipart/mixed", children=[
        part("multipart/alternative", children=[part("text/plain", "Texte"), part("text/html", "<b>HTML</b>")]),
        part("application/pdf", filename="releve.pdf"),
    ])
    tree["headers"] += [{"name": "From", "value": "Boursobank <alerte@boursobank.com>"},
                        {"name": "To", "value": "moi@x.fr"}, {"name": "Subject", "value": "Relevé"}]
    when = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
    use_fake(monkeypatch, FakeGmailForOne({
        "id": "m1", "internalDate": str(int(when.timestamp() * 1000)),
        "labelIds": ["INBOX"], "snippet": "Votre relevé", "payload": tree,
    }))

    opened = gmail.read_message("perso", "m1")
    assert isinstance(opened, MailDetail)
    # The name for the list, the address to check who really sent it.
    assert (opened.sender, opened.sender_address) == ("Boursobank", "alerte@boursobank.com")
    assert opened.to == "moi@x.fr"
    # The HTML version is chosen when there is one.
    assert (opened.body_type, opened.body) == ("html", "<b>HTML</b>")
    assert [a.filename for a in opened.attachments] == ["releve.pdf"]
    assert opened.unread is False


@pytest.mark.parametrize("unread, sent", [
    (False, {"removeLabelIds": ["UNREAD"]}),
    (True, {"addLabelIds": ["UNREAD"]}),
])
def test_set_unread_changes_only_the_unread_label(monkeypatch, unread, sent):
    fake = FakeGmailForOne()
    use_fake(monkeypatch, fake)
    assert gmail.set_unread("perso", "m1", unread) is unread
    # Nothing but the UNREAD label is ever touched.
    assert fake.modified_with == sent


# --- 18 to 20: the two routes of one mail -----------------------------------------

def an_opened_mail() -> MailDetail:
    return MailDetail(**invented_mail("pro", 5).model_dump(), sender_address="a@x.fr", to="moi@x.fr",
                      body="<p>Hi</p>", body_type="html")


def test_open_route_answers_with_the_whole_mail():
    app.dependency_overrides[mail.get_message_reader] = lambda: (lambda box, mid: an_opened_mail())
    response = client.get("/api/mail/pro/pro-5")
    assert response.status_code == 200
    assert response.json()["body_type"] == "html"
    assert response.json()["attachments"] == []


@pytest.mark.parametrize("problem, status", [
    (ValueError("bad name"), 400),
    (MailboxNotConnected("pro"), 409),
    (HttpError(httplib2.Response({"status": 404}), b"Not Found"), 404),
    (HttpError(httplib2.Response({"status": 500}), b"Oops"), 502),
    (OSError("no network"), 502),
])
def test_each_failure_gets_its_own_status(problem, status):
    def failing(box: str, mid: str) -> MailDetail:
        raise problem

    app.dependency_overrides[mail.get_message_reader] = lambda: failing
    assert client.get("/api/mail/pro/m1").status_code == status


def test_mark_route_passes_the_state_and_answers_with_gmails_one():
    asked = []

    def setter(box: str, mid: str, unread: bool) -> bool:
        asked.append((box, mid, unread))
        return unread

    app.dependency_overrides[mail.get_unread_setter] = lambda: setter
    response = client.patch("/api/mail/pro/m1", json={"unread": False})
    assert response.json() == {"unread": False}
    assert asked == [("pro", "m1", False)]
