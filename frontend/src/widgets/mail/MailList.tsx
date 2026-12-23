import { useEffect, useRef, useState } from "react";

import type { Mail, MailInbox } from "../../types";
import common from "../common.module.css";
import styles from "./MailList.module.css";

// What the widget and the panel share: the list of mails.
// Kept apart so that neither file imports the other for it.

// Two independent settings: which mails (unread only, or all), and how they are laid out.
export type Filter = "unread" | "all";
export type View = "list" | "mailbox";

// "By mailbox" shows this many mails per mailbox, the rest behind a button: one scroll only, so
// the wheel always moves towards the other mailboxes instead of getting stuck inside one.
const PER_MAILBOX = 5;

// "10:32" for a mail of today, "21 Dec" for an older one, in the language of the Mac.
function formatReceived(iso: string): string {
  const received = new Date(iso);
  const today = new Date();
  if (received.toDateString() === today.toDateString()) {
    return received.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return received.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// "pro" -> "Pro", for messages written in the code.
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

  const classes = [styles.rowButton, mail.unread ? styles.unread : "", selected ? styles.selected : ""].join(" ");
  return (
    <li ref={ref}>
      {/* A button: clickable with the keyboard too, and the grid never starts a drag from a button. */}
      <button onClick={() => onOpen(mail)} className={classes}>
        <span className={styles.dot} />
        <span className={styles.body}>
          <span className={styles.line}>
            {showMailbox && <span className={`${common.chip} ${styles.mailbox}`}>{mail.mailbox}</span>}
            <span className={`${common.oneLine} ${styles.sender}`}>{mail.sender}</span>
            <span className={styles.time}>{formatReceived(mail.received)}</span>
          </span>
          <span className={`${common.oneLine} ${styles.preview}`}>
            <span className={styles.subject}>{mail.subject || "(no subject)"}</span>
            {mail.snippet && <span className={styles.snippet}> · {mail.snippet}</span>}
          </span>
        </span>
      </button>
    </li>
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
  // The mailboxes unfolded by "Show more". Forgotten when the list goes away.
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const toggle = (name: string) =>
    setUnfolded((previous) => (previous.includes(name) ? previous.filter((n) => n !== name) : [...previous, name]));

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
          <p key={e.mailbox} className={common.error}>{capitalize(e.mailbox)}: {e.message}</p>
        ))}
        {mails.length === 0 && <p className={styles.empty}>{emptyText}</p>}
        <ul className={common.list}>{mails.map((mail) => row(mail, true))}</ul>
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
        // Unfolded by the button, or because the arrow keys of the panel went past the fifth mail.
        const open = unfolded.includes(name) || inBox.findIndex(isSelected) >= PER_MAILBOX;
        const visible = open ? inBox : inBox.slice(0, PER_MAILBOX);
        const hidden = inBox.length - PER_MAILBOX;
        return (
          <div key={name} className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {name}<span className={styles.address}>{inbox.addresses[name]}</span>
            </h3>
            {failure && <p className={common.error}>{failure.message}</p>}
            {!failure && inBox.length === 0 && <p className={styles.empty}>{emptyText}</p>}
            <ul className={common.list}>{visible.map((mail) => row(mail, false))}</ul>
            {hidden > 0 && (
              <button className={styles.more} onClick={() => toggle(name)}>
                {open ? "Show less" : `Show ${hidden} more`}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
