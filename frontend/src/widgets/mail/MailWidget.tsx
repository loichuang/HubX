import { useEffect, useState } from "react";

import { fetchMail } from "../../api/client";
import type { Mail, MailInbox } from "../../types";
import { MailList, Switch, type Filter, type View } from "./MailList";
import MailPanel from "./MailPanel";

export default function MailWidget() {
  const [inbox, setInbox] = useState<MailInbox | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Unread mails, all mailboxes mixed: what needs attention comes first.
  const [filter, setFilter] = useState<Filter>("unread");
  const [view, setView] = useState<View>("list");
  // The mail clicked: the reading panel is open as long as there is one.
  const [opened, setOpened] = useState<Mail | null>(null);

  // Everything is fetched once: switching filter or view never waits for the server.
  useEffect(() => {
    fetchMail()
      .then(setInbox)
      .catch(() => setError("Server unreachable"));
  }, []);

  // One mail changed state in Gmail. There is a single copy of the inbox, here:
  // the widget and the panel both draw from it, so they never disagree.
  function updateUnread(mailbox: string, id: string, unread: boolean) {
    setInbox((previous) => previous && {
      ...previous,
      mails: previous.mails.map((mail) => (mail.mailbox === mailbox && mail.id === id ? { ...mail, unread } : mail)),
    });
  }

  const shown = (inbox?.mails ?? []).filter((mail) => filter === "all" || mail.unread);
  const unreadCount = (inbox?.mails ?? []).filter((mail) => mail.unread).length;

  return (
    // The whole height of the cell: the header stays, only the mails scroll.
    <section style={{ height: "100%", display: "flex", flexDirection: "column", padding: "0 12px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 0" }}>
        <h2 style={{ margin: 0, flex: 1 }}>Mail {unreadCount > 0 && <small>({unreadCount})</small>}</h2>
        <Switch<Filter> value={filter} onChange={setFilter}
          options={[{ value: "unread", label: "Unread" }, { value: "all", label: "All" }]} />
        <Switch<View> value={view} onChange={setView}
          options={[{ value: "list", label: "List" }, { value: "mailbox", label: "By mailbox" }]} />
      </header>

      <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
        {error && <p>{error}</p>}
        {!inbox && !error && <p>Loading…</p>}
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
