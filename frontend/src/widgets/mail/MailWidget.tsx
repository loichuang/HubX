import { useEffect, useRef, useState } from "react";

import { fetchMail } from "../../api/client";
import type { Mail, MailInbox } from "../../types";
import common from "../common.module.css";
import { Switch } from "../Switch";
import { MailList, type Filter, type View } from "./MailList";
import MailPanel from "./MailPanel";

// A new mail shows up within a minute: close enough to real time for mail, about a second of work.
const REFRESH_MS = 60_000;
// Coming back to the window right after a reload asks for nothing more.
const MIN_GAP_MS = 5_000;

// A Gmail id is unique within its mailbox only.
const keyOf = (mailbox: string, id: string) => `${mailbox}/${id}`;

export default function MailWidget() {
  const [inbox, setInbox] = useState<MailInbox | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Unread mails, all mailboxes mixed: what needs attention comes first.
  const [filter, setFilter] = useState<Filter>("unread");
  const [view, setView] = useState<View>("list");
  // The mail clicked: the reading panel is open as long as there is one.
  const [opened, setOpened] = useState<Mail | null>(null);

  // Kept between displays without causing one: a ref, not a state.
  // Each read or unread state Gmail saved, with the moment its answer came back.
  const marks = useRef(new Map<string, { unread: boolean; at: number }>());
  const loading = useRef(false); // a reload is on its way: never two at once
  const lastStart = useRef(0);

  // The whole inbox again, on opening, every minute, and on coming back to the window.
  // Switching filter or view never waits for the server: it only filters what is already here.
  useEffect(() => {
    function reload() {
      if (loading.current || Date.now() - lastStart.current < MIN_GAP_MS) return;
      loading.current = true;
      const started = Date.now();
      lastStart.current = started;
      fetchMail()
        .then((fresh) => {
          // A mark saved before this reload left is already in its answer: forgotten.
          // One saved after may be missing from it: it wins over the answer, so a mail
          // just read never turns bold again for a minute.
          for (const [key, mark] of marks.current) {
            if (mark.at <= started) marks.current.delete(key);
          }
          const mails = fresh.mails.map((mail) => {
            const mark = marks.current.get(keyOf(mail.mailbox, mail.id));
            return mark ? { ...mail, unread: mark.unread } : mail;
          });
          setInbox({ ...fresh, mails });
          setError(null);
        })
        // The mails already shown stay: only the first load has nothing else to show.
        .catch(() => setError("Server unreachable"))
        .finally(() => {
          loading.current = false;
        });
    }

    reload();
    // A hidden window skips its turn: coming back reloads at once anyway.
    const timer = setInterval(() => !document.hidden && reload(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && reload();
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVisible);
    // The widget gone, nothing keeps asking the server for it.
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // One mail changed state in Gmail. There is a single copy of the inbox, here:
  // the widget and the panel both draw from it, so they never disagree.
  function updateUnread(mailbox: string, id: string, unread: boolean) {
    marks.current.set(keyOf(mailbox, id), { unread, at: Date.now() });
    setInbox((previous) => previous && {
      ...previous,
      mails: previous.mails.map((mail) => (mail.mailbox === mailbox && mail.id === id ? { ...mail, unread } : mail)),
    });
  }

  const shown = (inbox?.mails ?? []).filter((mail) => filter === "all" || mail.unread);
  const unreadCount = (inbox?.mails ?? []).filter((mail) => mail.unread).length;

  return (
    // The whole height of the card: the head stays, only the mails scroll.
    <section className={common.widget}>
      <header className={common.head}>
        <div>
          <div className={common.label}>
            Mail
            {/* The last mails received stay on screen, but they may be out of date. */}
            {error && inbox && <span style={{ marginLeft: 6, textTransform: "none" }}>· offline</span>}
          </div>
          <div className={`${common.big} ${common.accent}`}>{unreadCount}</div>
        </div>
        <span className={common.sub}>unread</span>
        <span className={common.spacer} />
        <Switch<Filter> value={filter} onChange={setFilter}
          options={[{ value: "unread", label: "Unread" }, { value: "all", label: "All" }]} />
        <Switch<View> value={view} onChange={setView}
          options={[{ value: "list", label: "List" }, { value: "mailbox", label: "By mailbox" }]} />
      </header>

      <div className={common.scroll}>
        {error && !inbox && <p className={common.error}>{error}</p>}
        {!inbox && !error && <p className={common.muted}>Loading…</p>}
        {inbox && (
          <MailList inbox={inbox} mails={shown} view={view}
            emptyText={filter === "unread" ? "No unread mail" : "No mail"} onOpen={setOpened} />
        )}
      </div>

      {inbox && opened && (
        <MailPanel inbox={inbox} opened={opened} filter={filter} view={view}
          onUnreadChange={updateUnread} onClose={() => setOpened(null)} />
      )}
    </section>
  );
}
