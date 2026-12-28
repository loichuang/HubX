# Privacy policy

*Last updated: 28 December 2026*

HubX is a personal dashboard that runs entirely on your own Mac. It has no server, no account
and no analytics. This page explains what it reads and where that data goes.

## What HubX reads

- **Gmail**, only if you connect a mailbox yourself, with the scope
  `https://www.googleapis.com/auth/gmail.modify`:
  - HubX lists the sender, subject, date and short preview of your latest messages.
  - It downloads the full body of a message when you open that message in HubX, to show it.
    Attachments are listed by name, not downloaded.
  - If you installed the optional sorting model, it also downloads the body of each listed
    message once, to sort it. The sorting runs on your Mac. The text is kept in memory only
    while it is being sorted, and is never written to disk.
  - The only change it makes to your mailbox is marking a message as read when you open it,
    which removes Gmail's `UNREAD` label.
  - It cannot send mail, and it never deletes, archives or moves a message.
  - Remote images in a message are blocked until you choose to show them, so opening a mail in
    HubX does not tell the sender that you read it.
- **Reminders and Calendar**, through Apple's EventKit, only if you grant macOS access.

## Where the data goes

- Mails are fetched directly from Google to your Mac, shown in the window, and not stored. Nothing is sent to the developer or to any third party.
- Google sign-in tokens are saved on your Mac only, in
  `~/Library/Application Support/HubX/`, readable by your user account alone. They never leave
  the machine and are never committed to this repository.
- HubX does not sell, share or transfer Google user data, and does not use it for advertising
  or to train any model. The optional sorting model is trained outside HubX, by you, and only
  read by HubX. It is not part of this repository.

## Google API Services

HubX's use and transfer of information received from Google APIs adheres to the
[Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
including the Limited Use requirements.

## Revoking access

You can remove HubX's access at any time from your Google account, under
[Third-party apps & services](https://myaccount.google.com/connections), and delete the token
files from `~/Library/Application Support/HubX/`.

## Changes

If a future version sends any data off your Mac (for example to a language model for the
assistant feature), this page will say so before that version is released.

## Contact

Questions can be asked by opening an issue on
[github.com/loichuang/HubX](https://github.com/loichuang/HubX/issues).
