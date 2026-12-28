"""Gives each mail a zone: shown, to check, or folded. The model runs on this Mac, nothing is sent.

mail -> TF-IDF -> logistic regression 1 -> p1
mail -> MiniLM -> logistic regression 2 -> p2        score = (p1 + p2) / 2

The model is trained elsewhere (tri-mails/version1.py) and only read here. It holds words from
personal mails, so it lives in the data folder, never in the repository.

Loaded, the model takes about 640 MB, for a few new mails a day. So the server never loads it:
it calls score_apart, which starts this file as a second program, python -m hubx.sorting.
That program loads the model, scores the mails and stops, and macOS gets all the memory back.
"""

import hashlib
import json
import os
import re
import subprocess
import sys
from email.header import decode_header, make_header
from email.utils import parseaddr
from html import unescape

from hubx.models import Zone
from hubx.settings import settings

# Measured on 479 useful mails: 6 fall below SHOW_FROM, none below CHECK_FROM.
SHOW_FROM = 0.284
CHECK_FROM = 0.18


# --- The text the model reads ---------------------------------------------------
# These steps must stay the same as in training. A model that learned on one layout
# and reads another gives wrong scores without any error.

def _decode(header: str) -> str:
    try:
        return str(make_header(decode_header(header)))
    except Exception:
        return header


def _html_to_text(html: str) -> str:
    html = re.sub(r"(?is)<(style|script|head)\b.*?</\1>", " ", html)
    html = re.sub(r"(?i)<br\s*/?>|</(p|div|tr|h\d|li)>", "\n", html)
    return unescape(re.sub(r"(?s)<[^>]+>", " ", html))


def _clean(text: str) -> str:
    # Invisible characters that newsletters use as padding.
    text = re.sub(r"[\u034f\u00ad\u200b-\u200f\u2060\ufeff\u00a0]", " ", text)
    lines = [" ".join(line.split()) for line in text.splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def body_text(text: str, html: str) -> str:
    """The plain text when there is a real one, else the text of the HTML version."""
    if len(text.strip()) <= 80:
        text = _html_to_text(html) or text
    return _clean(text)[:3000]


def model_input(sender: str, subject: str, body: str) -> str:
    """Name and address, then subject, then body: the layout seen in training."""
    name, address = parseaddr(_decode(sender))
    return f"{name} {address.lower()}\n{_decode(subject)}\n{body}"


# --- The score, in the second program -------------------------------------------

class Sorter:
    """Loads the model once, then scores as many mails as needed."""

    def __init__(self) -> None:
        folder = settings.data_dir / "mail_model"
        card = json.loads((folder / "fiche.json").read_text())
        path = folder / "modele.joblib"
        # Loading a joblib file can run code: only the exact file that was frozen is accepted.
        if hashlib.sha256(path.read_bytes()).hexdigest() != card["sha256"]:
            raise ValueError("The mail model is not the one that was frozen")

        # Imported here: they are heavy, and the server, which imports this file too, never needs them.
        import joblib
        from sentence_transformers import SentenceTransformer

        self.words, self.meaning = joblib.load(path)
        # The same revision of MiniLM as in training, from the local cache only.
        self.minilm = SentenceTransformer(
            card["MiniLM"], revision=card["révision MiniLM"], device="cpu", local_files_only=True,
        )

    def scores(self, inputs: list[str]) -> list[float]:
        if not inputs:
            return []
        p1 = self.words.predict_proba(inputs)[:, 1]
        p2 = self.meaning.predict_proba(self.minilm.encode(inputs, show_progress_bar=False))[:, 1]
        return [float(score) for score in (p1 + p2) / 2]


def main() -> None:
    """The second program: the texts come in as JSON on stdin, the scores go out on stdout."""
    inputs = json.load(sys.stdin)
    json.dump(Sorter().scores(inputs), sys.stdout)


# --- What the server calls ------------------------------------------------------

def is_installed() -> bool:
    return (settings.data_dir / "mail_model" / "modele.joblib").exists()


def score_apart(inputs: list[str]) -> list[float]:
    """Score the mails in a second program, which gives its memory back when it ends.

    About 5 seconds, mostly spent loading the model: call it once for all the new mails.
    The texts go through stdin: nothing is written to disk, nor visible in the list of programs.
    """
    done = subprocess.run(
        [sys.executable, "-m", "hubx.sorting"],
        input=json.dumps(inputs), capture_output=True, text=True, timeout=120, check=True,
        # The libraries must not even try to reach the network.
        env={**os.environ, "HF_HUB_OFFLINE": "1"},
    )
    return json.loads(done.stdout)


def zone(score: float, body: str) -> Zone:
    # A mail without readable text (a picture, say) gives the model nothing to judge: never hidden.
    if not body or score >= SHOW_FROM:
        return "show"
    return "check" if score >= CHECK_FROM else "fold"


if __name__ == "__main__":
    main()
