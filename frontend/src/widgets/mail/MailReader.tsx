import { useEffect, useState } from "react";

import { fetchMailDetail, markMail } from "../../api/client";
import type { Mail, MailDetail } from "../../types";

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
  const grey = { color: "#888" };

  return (
    // The whole height of the column: the header stays, only the body scrolls.
    <article style={{ height: "100%", display: "flex", flexDirection: "column", minWidth: 0 }}>
      <header style={{ padding: "12px 16px", borderBottom: "1px solid #e4e4e8" }}>
        <h2 style={{ margin: "0 0 6px" }}>{mail.subject || "(no subject)"}</h2>

        <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
          <strong>{mail.sender}</strong>
          {detail && detail.sender_address !== mail.sender && <span style={grey}>&lt;{detail.sender_address}&gt;</span>}
          <span style={{ flex: 1 }} />
          <small style={grey}>{received}</small>
        </div>
        {detail?.to && <small style={grey}>To: {detail.to}</small>}

        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
          <small style={{ background: "#eee", borderRadius: 6, padding: "1px 6px", textTransform: "capitalize" }}>
            {mail.mailbox}
          </small>
          <button onClick={toggleUnread}>{mail.unread ? "Mark as read" : "Mark as unread"}</button>
          {address && (
            <a href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(address)}#all/${mail.id}`}
              target="_blank" rel="noreferrer">
              Open in Gmail
            </a>
          )}
          {notice && <small style={{ color: "#b00" }}>{notice}</small>}
        </div>

        {detail && detail.attachments.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {detail.attachments.map((file, index) => (
              <small key={index} style={{ border: "1px solid #ddd", borderRadius: 6, padding: "2px 8px" }}>
                📎 {file.filename} · {formatSize(file.size)}
              </small>
            ))}
          </div>
        )}
      </header>

      {hasRemote && !showImages && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 16px", background: "#fff8e1" }}>
          <small style={{ flex: 1 }}>Remote images are blocked: the sender cannot tell you opened this mail.</small>
          <button onClick={() => setShowImages(true)}>Show images</button>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
        {error ? (
          <p style={{ padding: "0 16px" }}>
            {error} <button onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </p>
        ) : !detail ? (
          // The preview from the list while the body arrives: the panel is never empty.
          <p style={{ ...grey, padding: "0 16px" }}>{mail.snippet || "Loading…"}</p>
        ) : detail.body_type === "html" ? (
          // No permission but popups: no script, an unknown origin, no form sent.
          // Links leave the sandbox, so the page they open behaves as in any tab.
          <iframe
            title={mail.subject}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            srcDoc={frameDocument(detail.body, showImages)}
            style={{ flex: 1, border: "none", background: "#fff" }}
          />
        ) : (
          // React writes it as text: a "<" in the mail stays a "<", never a tag.
          <pre style={{ flex: 1, margin: 0, padding: 16, overflow: "auto", whiteSpace: "pre-wrap", fontFamily: "inherit" }}>
            {detail.body}
          </pre>
        )}
      </div>
    </article>
  );
}
