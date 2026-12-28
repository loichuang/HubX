// The contract between the server and the interface.
// Mirror of backend/src/hubx/models.py: the two files must always change together.
// Dates arrive from the JSON as text: "2027-01-10" for a day,
// "2027-01-10T09:30:00+01:00" for a moment.

export interface Task {
  id: string;
  title: string;
  list_title: string;
  due: string | null; // a day "YYYY-MM-DD", never a time
  deadline: string | null; // last possible day, kept by HubX only, not by Reminders
  completed: boolean;
  notes: string | null;
}

export interface Event {
  id: string;
  title: string;
  start: string; // date and time
  end: string;
  all_day: boolean;
  calendar_title: string;
  location: string | null;
}

// Where the Mail widget puts a mail: listed first, under "To check", or folded at the end.
export type Zone = "show" | "check" | "fold";

export interface Mail {
  id: string;
  mailbox: string; // short name given at connection: etudiant, pro, perso
  sender: string; // display name, or the address if there is none
  subject: string;
  received: string; // date and time Gmail received it, with its time zone
  unread: boolean; // not yet opened: shown by default, the read ones on demand
  snippet: string; // first words of the text, as in Gmail's own list; empty if there is no text
  zone: Zone | null; // given by the sorting model; null without it: shown like the others
}

// A file joined to a mail, listed by name only: its content is never downloaded.
export interface Attachment {
  filename: string;
  mime_type: string; // "application/pdf", "image/png"
  size: number; // in bytes
}

// One mail as opened in the widget: every field of Mail, plus what only an open mail needs.
export interface MailDetail extends Mail {
  sender_address: string; // the bare address behind the sender's name
  to: string; // the To header as written
  body: string; // a single version: the HTML one when the mail has it, else the text
  body_type: "html" | "text"; // HTML goes in an isolated frame, text is shown as it is
  attachments: Attachment[];
}

export interface MailboxError {
  mailbox: string;
  message: string;
}

// The answer of GET /api/mail.
export interface MailInbox {
  mails: Mail[]; // newest first, every mailbox mixed, unread and read
  errors: MailboxError[]; // mailboxes that could not be read; the others are still in mails
  addresses: Record<string, string>; // mailbox name -> its address, e.g. pro -> ...@gmail.com; none for a failed one
}

export interface LayoutEntry {
  id: string; // which widget
  x: number; // top left cell, counted from the top left corner
  y: number;
  w: number; // width in whole cells, at least 1
  h: number; // height in whole cells, at least 1
}
