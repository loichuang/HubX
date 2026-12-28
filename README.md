# HubX

A personal dashboard for macOS. Your reminders, calendar and mail sit side by side in widgets
you arrange on a grid, in a window of their own. HubX runs on your Mac: it has no account and
no server of its own. Gmail is optional; if you connect it, your Mac talks directly to Google.

**Status: the three widgets work on real data. There is no AI in HubX yet.** Next: an assistant
that proposes actions you approve one by one, then a finance tab.

## What works today

- **Tasks**: what to do today, late tasks included, with a panel for the rest. Checking a task
  checks it in the Reminders app. A task can also have a deadline, kept by HubX only
- **Calendar**: the day, the week or the month, picked from the size of the widget or by hand
- **Mail**: the latest mails of one or several Gmail mailboxes, and a panel to read them.
  With an optional model that runs on your Mac, mails of no interest are folded.
  Opening a mail marks it as read. HubX cannot send a mail, nor delete one for good
- **Always up to date**: each widget reloads every minute and when you come back to the window
- **A fixed 6×4 grid**: drag a widget from anywhere on it, resize it to any number of whole
  cells. No overlap, gaps allowed
- **The layout is saved** and comes back on the next launch
- **A Mac window** (Tauri), or a browser tab during development
- **Invented data by default**, so the project runs and its tests pass without touching
  anyone's reminders

## How it fits together

```
Tauri window ──> React page ──/api──> Vite proxy ──> FastAPI server ──> Reminders, Calendar
                 (frontend/)                          (backend/)    ├──> Gmail
                                                                    └──> layout.json, hubx.db
```

Two programs talk in JSON. The **server** (Python, FastAPI) reads the data sources and writes
what HubX keeps itself: the layout and the deadlines. The **interface** (React, TypeScript, react-grid-layout) draws the widgets.
A **contract** fixes the shape of everything that travels between them: `backend/src/hubx/models.py`
on one side, `frontend/src/types.ts` on the other, always changed together.

| Folder | Content |
|---|---|
| `backend/src/hubx/api/` | one file per route: `/api/tasks`, `/api/calendar`, `/api/mail`, `/api/layout` |
| `backend/src/hubx/sources/` | where data comes from. Tasks and events: `fake.py` (invented) or `eventkit.py` (real), behind one interface, `base.py`. Mail: `gmail.py` |
| `backend/src/hubx/deadlines.py` | the deadlines, in a small SQLite database |
| `backend/src/hubx/settings.py` | the only place settings are read |
| `frontend/src/api/client.ts` | the only file of the interface that talks to the server |
| `frontend/src/widgets/registry.ts` | every widget, its smallest size and default place |
| `frontend/src/layout/Grid.tsx` | the board: loads the layout, applies the rules, saves each move |
| `frontend/src/styles/` | the look: shared values in `tokens.css`, the glass in `glass.css` |
| `frontend/src-tauri/` | the Mac window |

## Privacy and security

- The server listens on `127.0.0.1` only: no other machine can reach it
- It answers only requests addressed to `127.0.0.1` or `localhost`, which blocks web pages
  that try to reach it under another name (DNS rebinding)
- Mails are fetched from Google to your Mac, shown, and not stored. Remote images are blocked
  until you ask for them. Details in the [privacy policy](PRIVACY.md)
- Personal files, Google sign-in tokens included, live in `~/Library/Application Support/HubX/`, outside the repository
- The window gets the minimum rights from Tauri (`core:default`)

## Run it

Requirements: macOS, Python 3.12+, Node.js, and Rust for the window
([rustup.rs](https://rustup.rs)).

**1. The server**, in a first terminal:

```
cd backend
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/python -m hubx.main
```

It starts on invented data. For your own reminders and calendar:

```
HUBX_SOURCE=eventkit .venv/bin/python -m hubx.main
```

While working on the code, add `HUBX_RELOAD=1` to restart the server whenever a file of
`src/hubx` changes:

```
HUBX_RELOAD=1 HUBX_SOURCE=eventkit .venv/bin/python -m hubx.main
```

**2. The interface**, in a second terminal:

```
cd frontend
npm install
npm run tauri dev
```

A HubX window opens. Without Rust, `npm run dev` serves the same page at
http://127.0.0.1:5173.

## macOS permissions (EventKit)

macOS grants access to Reminders and Calendar to the **app that starts the server**, such as
Terminal or Visual Studio Code, not to Python itself.

- On first use with `HUBX_SOURCE=eventkit`, macOS asks for access. Accept both.
- If an access was refused once, macOS **never asks again**. The server then stops with a
  `PermissionError` naming the missing access. Open System Settings > Privacy & Security >
  Calendars (or Reminders), give **full access** to the app that starts the server, then quit
  that app completely (Cmd+Q) and open it again.
- If `npm run tauri dev` cannot find `cargo`, Rust is not on your `PATH`: add
  `. "$HOME/.cargo/env"` to your shell profile (`~/.bash_profile` or `~/.zshrc`).

## Connect Gmail (optional)

Without this step, the Mail widget stays empty and everything else works.

1. In the [Google Cloud console](https://console.cloud.google.com), create a project, enable the
   Gmail API and create an OAuth client of type **Desktop app**.
2. Save its file as `~/Library/Application Support/HubX/credentials.json`.
3. Connect each mailbox once, under a short name of your choice:

```
cd backend
.venv/bin/python -m hubx.sources.gmail_auth perso
```

While the Google app is in testing mode, access expires after 7 days: run the command again, or
publish the app.

The Mail widget always reads your real mailboxes, even when tasks and events are invented.

## Sort the mails (optional)

Without this step, the Mail widget lists every mail the same way.

A model gives each mail a score, from which `backend/src/hubx/sorting.py` puts it in one of three
zones: shown, "To check", or folded behind a button. It averages two logistic regressions, one on
the words (TF-IDF), one on the meaning (a multilingual MiniLM). It runs in a separate program,
started only when a new mail arrives, so its 640 MB of memory are given back right after.

The model is not in this repository: it learned from personal mails. To use your own, install the
libraries with `.venv/bin/pip install -e ".[sorting]"` and put two files in
`~/Library/Application Support/HubX/mail_model/`: `modele.joblib`, the pair of trained pipelines,
and `fiche.json`, with its SHA-256 and the MiniLM revision. MiniLM must already be in the local
Hugging Face cache: HubX never downloads it.

## Tests

```
cd backend
.venv/bin/python -m pytest
```

The tests run on invented data, never reach Google, and write only in a temporary folder.

## License

MIT

The background picture is a photo by [Ethan Hansen](https://unsplash.com/photos/a-long-exposure-photo-of-a-street-at-night-2-zOLUPhH8Q)
on Unsplash, under the [Unsplash License](https://unsplash.com/license), darkened so that only its red light trails remain.
