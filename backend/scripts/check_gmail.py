"""Check the Gmail connection: list the 5 latest unread mails of each mailbox.

    .venv/bin/python scripts/check_gmail.py

Only reads headers (sender, subject, date), never the body of a mail.
"""

from googleapiclient.discovery import build

from hubx.sources.gmail_auth import MailboxNotConnected, load_credentials

MAILBOXES = ["etudiant", "pro", "perso"]
LATEST = 5


def unread(mailbox: str) -> list[dict[str, str]]:
    gmail = build("gmail", "v1", credentials=load_credentials(mailbox), cache_discovery=False)

    # First call: the ids of the latest unread mails in the inbox, nothing else.
    listing = gmail.users().messages().list(userId="me", q="is:unread in:inbox", maxResults=LATEST).execute()

    mails = []
    for message in listing.get("messages", []):
        # Second call, per mail: only the three headers the widget will need.
        detail = gmail.users().messages().get(
            userId="me", id=message["id"], format="metadata",
            metadataHeaders=["From", "Subject", "Date"],
        ).execute()
        headers = {h["name"]: h["value"] for h in detail["payload"]["headers"]}
        mails.append({
            "from": headers.get("From", "?"),
            "subject": headers.get("Subject", "(no subject)"),
            "date": headers.get("Date", "?"),
        })
    return mails


if __name__ == "__main__":
    for name in MAILBOXES:
        print(f"\n== {name}")
        try:
            mails = unread(name)
        except MailboxNotConnected:
            print(f"   not connected: run  .venv/bin/python -m hubx.sources.gmail_auth {name}")
            continue
        if not mails:
            print("   no unread mail")
        for mail in mails:
            print(f"   {mail['date'][:25]:25}  {mail['from'][:35]:35}  {mail['subject'][:60]}")
