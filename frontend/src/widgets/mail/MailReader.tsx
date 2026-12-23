import { useEffect, useState } from "react";

import { fetchMailDetail, markMail } from "../../api/client";
import type { Mail, MailDetail } from "../../types";
import common from "../common.module.css";
import styles from "./MailReader.module.css";

// The right-hand column of the mail panel: one mail, opened in full.
// It shows at once what the list already knows, loads the rest, then marks the mail as read.

// The rules the browser applies inside the frame. Blocked: only images embedded in the mail
// (data:) and its own styles, so no request ever reaches the sender and a tracking pixel learns nothing.
const BLOCKED = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
const ALLOWED =
  "default-src 'none'; img-src data: http: https:; style-src 'unsafe-inline' http: https:; font-src http: https:";

// An image or a background fetched from the Internet: only then is the banner worth showing.
const REMOTE = /(?:src|background)\s*=\s*["']?\s*https?:|url\(\s*["']?\s*https?:/i;

// The mail's HTML, preceded by what HubX imposes on it. Placed first, before anything the mail writes:
// the rule is read before the first image, and the first <base> of a page is the one that counts,
// so every link opens in a new tab instead of inside the frame.
function frameDocument(body: string, showImages: boolean): string {
  const head =
    `<meta http-equiv="Content-Security-Policy" content="${showImages ? ALLOWED : BLOCKED}">` +
    `<meta name="referrer" content="no-referrer">` +
    `<base target="_blank">` +
    `<style>body{margin:16px;font-family:-apple-system,sans-serif;overflow-wrap:break-word}` +
    `img{max-width:100%;height:auto}</style>`;
  return head + body;
}

// 84 213 -> "82 KB".
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MailReader({ mail, address, onUnreadChange }: {
  mail: Mail; // the row chosen in the list, kept up to date by the panel
  address?: string; // the address of its mailbox, to open the same mail in Gmail; none if unknown
  onUnreadChange: (mailbox: string, id: string, unread: boolean) => void; // the state Gmail saved
}) {
  const [detail, setDetail] = useState<MailDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showImages, setShowImages] = useState(false);
  // Raised by "Retry": a new value runs the loading again.
  const [attempt, setAttempt] = useState(0);

  // Runs for each mail opened. "current" turns false as soon as another mail is chosen,
  // so a slow answer for the previous one never overwrites the mail on screen.
  useEffect(() => {
    let current = true;
    setDetail(null);
    setError(null);
    setNotice(null);
    setShowImages(false); // images are allowed for one mail, never for the next
    fetchMailDetail(mail.mailbox, mail.id).then(
      (loaded) => {
        if (!current) return;
        setDetail(loaded);
        // Marked only once the mail is really shown, and only if Gmail still sees it unread.
        // The list follows even if another mail is chosen meanwhile: in Gmail, it is read.
        if (loaded.unread) {
          markMail(loaded.mailbox, loaded.id, false)
            .then((saved) => onUnreadChange(loaded.mailbox, loaded.id, saved))
            .catch(() => current && setNotice("Could not mark as read"));
        }
      },
      () => current && setError("This mail could not be loaded"),
    );
    return () => {
      current = false;
    };
  }, [mail.mailbox, mail.id, attempt]);

  function toggleUnread() {
    setNotice(null);
    markMail(mail.mailbox, mail.id, !mail.unread)
      .then((saved) => onUnreadChange(mail.mailbox, mail.id, saved))
      .catch(() => setNotice("Gmail did not save the change"));
  }

  const hasRemote = detail?.body_type === "html" && REMOTE.test(detail.body);
  const received = new Date(mail.received).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });

  return (
    // The whole height of the column: the head stays, only the body scrolls.
    <article className={styles.reader}>
      <header className={styles.header}>
        <h2 className={styles.subject}>{mail.subject || "(no subject)"}</h2>

        <div className={styles.from}>
          <strong>{mail.sender}</strong>
          {detail && detail.sender_address !== mail.sender && (
            <span className={common.muted}>&lt;{detail.sender_address}&gt;</span>
          )}
          <span className={common.spacer} />
          <span className={styles.date}>{received}</span>
        </div>
        {detail?.to && <div className={styles.to}>To: {detail.to}</div>}

        <div className={styles.actions}>
          <span className={`${common.chip} ${styles.mailbox}`}>{mail.mailbox}</span>
          <button onClick={toggleUnread} className={common.button}>
            {mail.unread ? "Mark as read" : "Mark as unread"}
          </button>
          {address && (
            <a href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(address)}#all/${mail.id}`}
              target="_blank" rel="noreferrer" className={styles.link}>
              Open in Gmail
            </a>
          )}
          {notice && <span className={styles.notice}>{notice}</span>}
        </div>

        {detail && detail.attachments.length > 0 && (
          <div className={styles.attachments}>
            {detail.attachments.map((file, index) => (
              <span key={index} className={common.chip}>📎 {file.filename} · {formatSize(file.size)}</span>
            ))}
          </div>
        )}
      </header>

      {hasRemote && !showImages && (
        <div className={styles.banner}>
          <span>Remote images are blocked: the sender cannot tell you opened this mail.</span>
          <button onClick={() => setShowImages(true)} className={common.button}>Show images</button>
        </div>
      )}

      <div className={styles.body}>
        {error ? (
          <p className={common.error}>
            {error} <button onClick={() => setAttempt((n) => n + 1)} className={common.button}>Retry</button>
          </p>
        ) : !detail ? (
          // The preview from the list while the body arrives: the panel is never empty.
          <p className={styles.placeholder}>{mail.snippet || "Loading…"}</p>
        ) : detail.body_type === "html" ? (
          // No permission but popups: no script, an unknown origin, no form sent.
          // Links leave the sandbox, so the page they open behaves as in any tab.
          <iframe
            title={mail.subject}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            srcDoc={frameDocument(detail.body, showImages)}
            className={styles.sheet}
          />
        ) : (
          // React writes it as text: a "<" in the mail stays a "<", never a tag.
          <pre className={styles.text}>{detail.body}</pre>
        )}
      </div>
    </article>
  );
}
