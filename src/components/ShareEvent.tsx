import { useState } from "react";
import { Check, Copy, Mail, MessageCircle, ExternalLink } from "lucide-react";
import { dateLabel, money, type EventRecord } from "../domain";
import Modal from "./Modal";
export default function ShareEvent({
  event,
  demo,
  onClose,
}: {
  event: EventRecord;
  demo: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  const origin = new URL(location.origin);
  const host = origin.hostname.toLowerCase();
  const privateHost =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "[::1]" ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
      host,
    ) ||
    /^\[(fc|fd|fe80)/.test(host);
  const shareable = !demo && origin.protocol === "https:" && !privateHost;
  const link = `${origin.origin}/?event=${encodeURIComponent(event.id)}`;
  const message = `You’re invited to ${event.title}!\n${dateLabel(event.event_date)} at ${event.location}.\nYour share is from ${money(Math.floor(event.total_pence / event.capacity))}.\n\nJoin and pay here:\n${link}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setError("");
    } catch {
      setError("Select and copy the link below.");
    }
  }
  return (
    <Modal
      title={shareable ? "Get the group together" : "Preview your invitation"}
      onClose={onClose}
    >
      <p className="muted modal-intro">
        {shareable ? (
          <>
            One invitation link. Send it to everyone joining{" "}
            <strong>{event.title}</strong>.
          </>
        ) : (
          <>
            Try the guest experience for <strong>{event.title}</strong> on this
            computer.
          </>
        )}
      </p>
      {!shareable && (
        <div className="notice" role="status">
          <strong>
            {privateHost || origin.protocol !== "https:"
              ? "Friends cannot open this local address."
              : "This demo does not share guest data between devices."}
          </strong>
          <p>
            {demo
              ? "This preview works in the same browser where you created the event. To invite friends, connect the shared workspace and publish the app at a public HTTPS address."
              : "Publish the app at a public HTTPS address before sending invitations. WhatsApp and email sharing will be available there."}
          </p>
        </div>
      )}
      <div className="invite-preview">
        <span className="mini-ball">⚽</span>
        <div>
          <strong>{event.title}</strong>
          <p>
            {dateLabel(event.event_date)} · {event.location}
          </p>
        </div>
      </div>
      <label className="link-label" htmlFor="invitation-link">
        {shareable ? "Invitation link" : "Local preview link"}
      </label>
      <div className="copy-row">
        <input
          id="invitation-link"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
        />
        <button className="button secondary" onClick={copy}>
          {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div
        className={`share-actions ${shareable ? "" : "sharing-unavailable"}`}
      >
        {shareable ? (
          <>
            <a
              className="button whatsapp"
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={19} />
              Share on WhatsApp
            </a>
            <a
              className="button secondary"
              href={`mailto:?subject=${encodeURIComponent(`Join ${event.title}`)}&body=${encodeURIComponent(message)}`}
            >
              <Mail size={19} />
              Invite by email
            </a>
          </>
        ) : (
          <>
            <button className="button whatsapp" disabled>
              <MessageCircle size={19} />
              Share on WhatsApp
            </button>
            <button className="button secondary" disabled>
              <Mail size={19} />
              Invite by email
            </button>
          </>
        )}
      </div>
      <a
        className="button secondary full invitation-open"
        href={link}
        target="_blank"
        rel="noreferrer"
      >
        {shareable ? "Preview guest invitation" : "Open local guest preview"}
        <ExternalLink size={15} />
      </a>
      <p className="fine-print">
        {shareable
          ? "Your messaging app opens with an invitation ready to send."
          : "Preview only. No messages are sent and no real payment is taken."}
      </p>
    </Modal>
  );
}
