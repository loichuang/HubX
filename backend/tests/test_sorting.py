"""The sorting of the mails, tested without the real model nor Google: the scores are invented."""

import json
import subprocess
from datetime import UTC, datetime

import pytest

from hubx import sorting
from hubx.sources import gmail
from test_mail import FakeGmail, google_detail, no_real_mailbox, part  # noqa: F401 (a fixture)

WHEN = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)


@pytest.mark.parametrize("score, body, expected", [
    (0.9, "text", "show"),
    (sorting.SHOW_FROM, "text", "show"),
    (0.283, "text", "check"),
    (sorting.CHECK_FROM, "text", "check"),
    (0.179, "text", "fold"),
    # Nothing to judge: never hidden, whatever the score.
    (0.0, "", "show"),
])
def test_zone(score, body, expected):
    assert sorting.zone(score, body) == expected


def test_the_text_is_laid_out_as_in_training():
    # A plain text of a few words is often "see the HTML version": the HTML is read instead.
    body = sorting.body_text("See online", "<style>p{}</style><p>Ta\u00a0convention</p><p>est  l&agrave;</p>")
    assert body == "Ta convention\nest là"
    assert sorting.body_text("a" * 81, "<p>HTML</p>") == "a" * 81
    assert len(sorting.body_text("a" * 9000, "")) == 3000
    assert sorting.model_input("Marie <Marie@Ecole.fr>", "=?utf-8?q?R=C3=A9ponse?=", "Oui") == (
        "Marie marie@ecole.fr\nRéponse\nOui")


def test_every_text_of_the_mail_is_read_but_not_the_files():
    tree = part("multipart/mixed", children=[
        part("text/plain", "un"), part("text/plain", "deux"), part("text/plain", "file", filename="a.txt"),
    ])
    assert gmail._all_texts(tree, "text/plain") == ["un", "deux"]


class RecordingGmail(FakeGmail):
    """Also remembers in which format each mail was asked."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.formats: dict[str, str] = {}

    def get(self, userId, id, format, **_):
        self.formats[id] = format
        return super().get(userId, id)


def mail_with_text(message_id: str, text: str) -> dict:
    detail = google_detail(message_id, "a@x.fr", WHEN)
    tree = part("text/plain", text)
    tree["headers"] += detail["payload"]["headers"]
    return {**detail, "payload": tree}


@pytest.fixture
def mailbox(monkeypatch):
    fake = RecordingGmail("pro@x.fr", {"a": mail_with_text("a", "good"), "b": mail_with_text("b", "bad")})
    monkeypatch.setattr(gmail, "connected_mailboxes", lambda: ["pro"])
    monkeypatch.setattr(gmail, "load_credentials", lambda name: None)
    monkeypatch.setattr(gmail, "build", lambda *args, **kwargs: fake)
    monkeypatch.setattr(gmail, "is_installed", lambda: True)
    return fake


def zones() -> dict:
    return {mail.id: mail.zone for mail in gmail.read_inbox().mails}


def test_the_model_runs_for_new_mails_only(monkeypatch, mailbox):
    runs = []

    def score(inputs):
        runs.append(len(inputs))
        return [0.9 if "good" in text else 0.01 for text in inputs]

    monkeypatch.setattr(gmail, "score_apart", score)
    # The zone is there from the first answer.
    assert zones() == {"a": "show", "b": "fold"}
    assert mailbox.formats == {"a": "full", "b": "full"}

    # Nothing new: the model is not started, and no body is downloaded again.
    assert zones() == {"a": "show", "b": "fold"}
    assert mailbox.formats == {"a": "metadata", "b": "metadata"}
    assert runs == [2]

    mailbox.details["c"] = mail_with_text("c", "good")
    assert zones() == {"a": "show", "b": "fold", "c": "show"}
    assert mailbox.formats == {"a": "metadata", "b": "metadata", "c": "full"}
    assert runs == [2, 1]
    assert gmail._waiting == {}  # no text is kept


def test_a_mail_sorted_meanwhile_is_not_sorted_twice(monkeypatch):
    # Two requests at once download the same mails: the second finds them already sorted.
    gmail._zones["pro", "a"] = "show"
    gmail._waiting["pro", "a"] = ("body", "text")
    monkeypatch.setattr(gmail, "score_apart", lambda inputs: pytest.fail("already sorted"))
    gmail._sort_new_mails()
    assert gmail._waiting == {}


def test_a_failing_model_never_takes_the_mails_away(monkeypatch, mailbox):
    runs = []

    def fail(inputs):
        runs.append(len(inputs))
        raise subprocess.CalledProcessError(1, "python")

    monkeypatch.setattr(gmail, "score_apart", fail)
    assert zones() == {"a": None, "b": None}
    # Not started again every minute, and the bodies are no longer downloaded.
    assert zones() == {"a": None, "b": None}
    assert runs == [2]
    assert mailbox.formats == {"a": "metadata", "b": "metadata"}


def test_without_a_model_no_body_is_downloaded(monkeypatch, mailbox):
    monkeypatch.setattr(gmail, "is_installed", sorting.is_installed)  # the real one, on an empty folder
    monkeypatch.setattr(gmail, "score_apart", lambda inputs: pytest.fail("no model to start"))
    assert zones() == {"a": None, "b": None}
    assert mailbox.formats == {"a": "metadata", "b": "metadata"}


def test_a_model_other_than_the_frozen_one_is_refused(tmp_path):
    folder = tmp_path / "mail_model"
    folder.mkdir()
    (folder / "modele.joblib").write_bytes(b"something else")
    (folder / "fiche.json").write_text(json.dumps({"sha256": "0" * 64}))
    with pytest.raises(ValueError, match="frozen"):
        sorting.Sorter()
