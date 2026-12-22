import { useEffect, useRef } from "react";

import type { Mail, MailInbox } from "../../types";

// What the widget and the panel share: the list of mails and the switches above it.
// Kept apart so that neither file imports the other for it.

// Two independent settings: which mails (unread only, or all), and how they are laid out.
export type Filter = "unread" | "all";
export type View = "list" | "mailbox";

// "10:32" for a mail of today, "21 Dec" for an older one, in the language of the Mac.
function formatReceived(iso: string): string {
  const received = new Date(iso);
  const today = new Date();
  if (received.toDateString() === today.toDateString()) {
    return received.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return received.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// "pro" -> "Pro", for titles and labels.
function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// One mail of the list, on two lines: who and when, then what it is about.
// The mailbox label is only useful when mailboxes are mixed.
function MailRow({ mail, showMailbox, selected, onOpen }: {
  mail: Mail;
  showMailbox: boolean;
  selected: boolean;
  onOpen: (mail: Mail) => void;
}) {
  // The row chosen with the arrow keys may be out of sight: bring it back, scrolling as little as possible.
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  // Cut with "…" instead of widening the column. minWidth 0 lets a flex child shrink below its text.
  const oneLine = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;
  return (
    <li ref={ref} style={{ borderBottom: "1px solid #e4e4e8" }}>
      {/* A button: clickable with the keyboard too, and the grid never starts a drag from a button. */}
      <button
        onClick={() => onOpen(mail)}
        style={{
          all: "unset",
          display: "block",
          boxSizing: "border-box",
          width: "100%",
          padding: "6px 4px",
          borderRadius: 4,
          cursor: "pointer",
          background: selected ? "#dde6ff" : undefined,
        }}
      >
        <span style={{ display: "flex", gap: 8, fontWeight: mail.unread ? 600 : 400 }}>
          {showMailbox && <small style={{ color: "#888", minWidth: 56 }}>{capitalize(mail.mailbox)}</small>}
          <span style={{ ...oneLine, flex: 1 }}>{mail.sender}</span>
          <small style={{ color: "#888" }}>{formatReceived(mail.received)}</small>
        </span>
        <span style={{ ...oneLine, display: "block" }}>
          <span style={{ fontWeight: mail.unread ? 600 : 400 }}>{mail.subject}</span>
          {mail.snippet && <span style={{ color: "#888" }}> · {mail.snippet}</span>}
        </span>
      </button>
    </li>
  );
}

// A two-choice switch: the selected button is the dark one.
export function Switch<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <span style={{ display: "inline-flex", gap: 2 }}>
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          style={{
            border: "none",
            borderRadius: 6,
            padding: "2px 8px",
            cursor: "pointer",
            background: option.value === value ? "#333" : "#ddd",
            color: option.value === value ? "#fff" : "#333",
          }}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

// The mails already chosen by the caller, in one list or one section per mailbox.
// Which mails to show is the caller's business: the panel keeps those read meanwhile, the widget does not.
export function MailList({ inbox, mails, view, emptyText, selected, onOpen }: {
  inbox: MailInbox;
  mails: Mail[];
  view: View;
  emptyText: string;
  selected?: Mail; // highlighted in the panel; none in the widget
  onOpen: (mail: Mail) => void;
}) {
  const isSelected = (mail: Mail) => selected?.mailbox === mail.mailbox && selected?.id === mail.id;
  const row = (mail: Mail, showMailbox: boolean) => (
    // A Gmail id is unique within its mailbox only: the key carries both.
    <MailRow key={`${mail.mailbox}/${mail.id}`} mail={mail} showMailbox={showMailbox}
      selected={isSelected(mail)} onOpen={onOpen} />
  );

  if (view === "list") {
    return (
      <>
        {inbox.errors.map((e) => (
          <p key={e.mailbox} style={{ color: "#b00" }}>{capitalize(e.mailbox)}: {e.message}</p>
        ))}
        {mails.length === 0 && <p>{emptyText}</p>}
        <ul style={{ listStyle: "none", paddingLeft: 0, margin: 0 }}>{mails.map((mail) => row(mail, true))}</ul>
      </>
    );
  }

  // Every mailbox known to the server, in alphabetical order: those read, and those that failed.
  const mailboxes = [...new Set([...Object.keys(inbox.addresses), ...inbox.errors.map((e) => e.mailbox)])].sort();
  return (
    <>
      {mailboxes.map((name) => {
        const failure = inbox.errors.find((e) => e.mailbox === name);
        const inBox = mails.filter((mail) => mail.mailbox === name);
        return (
          <div key={name} style={{ marginBottom: 12 }}>
            <h3 style={{ margin: "4px 0" }}>
              {capitalize(name)} <small style={{ fontWeight: 400, color: "#888" }}>{inbox.addresses[name]}</small>
            </h3>
            {failure && <p style={{ color: "#b00" }}>{failure.message}</p>}
            {!failure && inBox.length === 0 && <p style={{ color: "#888" }}>{emptyText}</p>}
            <ul style={{ listStyle: "none", paddingLeft: 0, margin: 0 }}>{inBox.map((mail) => row(mail, false))}</ul>
          </div>
        );
      })}
    </>
  );
}
