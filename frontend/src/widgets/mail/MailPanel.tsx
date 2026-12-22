import { useEffect, useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";

import type { Mail, MailInbox } from "../../types";
import { MailList, Switch, type Filter, type View } from "./MailList";
import MailReader from "./MailReader";

// The reading panel, over the whole board: the mails on the left, the one opened on the right,
// as in Gmail or Mail. Going from one mail to the next never closes it.

// One mail, named by its mailbox and its id: a Gmail id is unique within its mailbox only.
type MailRef = { mailbox: string; id: string };
const same = (a: MailRef, b: MailRef) => a.mailbox === b.mailbox && a.id === b.id;

// The order of the "By mailbox" view: sections in alphabetical order, newest first inside each.
// sort keeps the order of equal elements, so "newest first" survives.
const byMailbox = (a: Mail, b: Mail) => (a.mailbox < b.mailbox ? -1 : a.mailbox > b.mailbox ? 1 : 0);

// The grid starts a drag on any mouse press inside a widget, and React passes the events of a
// portal up to the component that drew it, here the widget. Stopped at the panel's edge.
const stop = (event: SyntheticEvent) => event.stopPropagation();

export default function MailPanel({ inbox, opened, filter: firstFilter, view: firstView, onUnreadChange, onClose }: {
  inbox: MailInbox; // the widget's copy, so both always agree on what is read
  opened: Mail; // the mail clicked in the widget, shown first
  filter: Filter; // the widget's settings at the moment of opening; changed here, they stay here
  view: View;
  onUnreadChange: (mailbox: string, id: string, unread: boolean) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState(firstFilter);
  const [view, setView] = useState(firstView);
  const [selected, setSelected] = useState<MailRef>(opened);
  // A copy of each mail opened in this panel. Under "Unread" they stay listed once read, so the list
  // never shifts under the mouse while reading one mail after another. A copy, not just a name:
  // the widget reloads the latest 20 mails of each mailbox every minute, and new mails may push
  // an opened one out of them; the panel then shows its copy instead of losing the mail on screen.
  // Forgotten on a filter change or on close.
  const [kept, setKept] = useState<Mail[]>([opened]);

  // The widget's version when it still has the mail, for its read state is the freshest; the copy otherwise.
  const find = (ref: MailRef) => inbox.mails.find((mail) => same(mail, ref)) ?? kept.find((mail) => same(mail, ref));
  const gone = kept.filter((copy) => !inbox.mails.some((mail) => same(mail, copy)));
  const shown = [
    ...inbox.mails.filter((mail) => filter === "all" || mail.unread || kept.some((k) => same(k, mail))),
    ...gone,
  ].sort((a, b) => Date.parse(b.received) - Date.parse(a.received)); // newest first, the copies at their place
  const ordered = view === "list" ? shown : [...shown].sort(byMailbox);
  const current = find(selected);
  const unreadCount = inbox.mails.filter((mail) => mail.unread).length;

  function open(mail: Mail) {
    setSelected(mail);
    setKept((previous) => (previous.some((k) => same(k, mail)) ? previous : [...previous, mail]));
  }

  function changeFilter(next: Filter) {
    setFilter(next);
    setKept(current ? [current] : []); // the mail on screen stays in the list, the others follow the filter again
  }

  // The widget updates its own list; a copy the list no longer has is updated here, or it would stay bold.
  function updateUnread(mailbox: string, id: string, unread: boolean) {
    setKept((previous) => previous.map((mail) => (same(mail, { mailbox, id }) ? { ...mail, unread } : mail)));
    onUnreadChange(mailbox, id, unread);
  }

  // Escape closes, the arrows go to the previous or next mail of the list as shown.
  // No dependency list: subscribed again after every display, so it always sees the current list.
  // Once the mail itself has the focus (a click inside the frame), its keys stay in the frame.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault(); // no scrolling of the list as well
      const index = ordered.findIndex((mail) => same(mail, selected));
      const next = ordered[index + (event.key === "ArrowDown" ? 1 : -1)];
      if (next) open(next);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Drawn in <body>, out of the grid: the grid moves its widgets with CSS transforms, and inside a
  // transformed box "position: fixed" covers that box only, not the window.
  return createPortal(
    <div
      onMouseDown={stop}
      onTouchStart={stop}
      onClick={(event) => event.target === event.currentTarget && onClose()} // a click on the dark edge
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(0, 0, 0, 0.35)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mail"
        style={{
          width: "92vw",
          height: "88vh",
          background: "#fff",
          borderRadius: 12,
          boxShadow: "0 12px 40px rgba(0, 0, 0, 0.25)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <header style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderBottom: "1px solid #e4e4e8" }}>
          <h2 style={{ margin: 0, flex: 1 }}>Mail {unreadCount > 0 && <small>({unreadCount})</small>}</h2>
          <Switch<Filter> value={filter} onChange={changeFilter}
            options={[{ value: "unread", label: "Unread" }, { value: "all", label: "All" }]} />
          <Switch<View> value={view} onChange={setView}
            options={[{ value: "list", label: "List" }, { value: "mailbox", label: "By mailbox" }]} />
          <button onClick={onClose} aria-label="Close" style={{ marginLeft: 8 }}>✕</button>
        </header>

        <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
          {/* Fixed width on the left, the rest for the mail. Each column scrolls on its own. */}
          <nav style={{ width: 340, flexShrink: 0, overflowY: "auto", padding: "0 12px", borderRight: "1px solid #e4e4e8" }}>
            <MailList inbox={inbox} mails={shown} view={view}
              emptyText={filter === "unread" ? "No unread mail" : "No mail"} selected={current} onOpen={open} />
          </nav>
          <div style={{ flex: 1, minWidth: 0 }}>
            {current && (
              <MailReader mail={current} address={inbox.addresses[current.mailbox]} onUnreadChange={updateUnread} />
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
