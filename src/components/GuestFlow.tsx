import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import { DemoRepository } from "../demo";
import {
  dateLabel,
  decodeInvite,
  money,
  timeLabel,
  type Repository,
  type EventRecord,
  type GuestRecord,
} from "../domain";
import Pitch from "./Pitch";
export function go(url: string) {
  history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
export default function GuestFlow({
  repo,
  demo,
}: {
  repo: Repository;
  demo: boolean;
}) {
  const params = new URLSearchParams(location.search),
    eventId = params.get("event"),
    token = params.get("checkout") || params.get("payment");
  const [event, setEvent] = useState<EventRecord | null>(null),
    [guest, setGuest] = useState<GuestRecord | null>(null),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setGuest(null);
    setEvent(null);
    (async () => {
      try {
        if (eventId) {
          const snapshot = params.get("demo");
          if (snapshot && demo && repo instanceof DemoRepository) {
            const decoded = decodeInvite(snapshot);
            if (decoded.id !== eventId) throw new Error("Invalid invitation.");
            await repo.importEvent(decoded);
          }
          const e = await repo.event(eventId);
          if (active) setEvent(e);
        } else if (token) {
          const g = await repo.guest(token);
          const e = await repo.event(g.event_id);
          if (active) {
            setGuest(g);
            setEvent(e);
          }
        }
      } catch (e) {
        if (active)
          setError(
            e instanceof Error ? e.message : "Invitation could not be opened.",
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [eventId, token, repo, demo]);
  useEffect(() => {
    if (demo || !guest || guest.status === "paid") return;
    const timer = setInterval(async () => {
      try {
        const next = await repo.guest(guest.token);
        setGuest(next);
      } catch {
        /* Keep the current status; retry next poll. */
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [guest?.token, guest?.status, repo, demo]);
  async function reserve(e: FormEvent) {
    e.preventDefault();
    if (!event) return;
    setBusy(true);
    setError("");
    try {
      const g = await repo.reserve(event.id, name, email);
      if (demo) go(`/?checkout=${g.token}`);
      else {
        setGuest(g);
        go(`/?payment=${g.token}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reserve a place.");
    } finally {
      setBusy(false);
    }
  }
  async function pay() {
    if (!guest) return;
    setBusy(true);
    setError("");
    try {
      if (demo && repo instanceof DemoRepository) {
        await repo.simulatePayment(guest.token);
        setGuest(await repo.guest(guest.token));
      } else location.assign(await repo.checkout(guest.token));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Payment could not be started.",
      );
    } finally {
      setBusy(false);
    }
  }
  const reservationsClosed =
    event &&
    !demo &&
    new Date(event.event_date).getTime() <= Date.now() + 35 * 60000;
  const confirmed = guest?.status === "paid",
    expired =
      guest?.status === "expired" ||
      (guest?.status === "reserved" &&
        new Date(guest.expires_at).getTime() <= Date.now());
  return (
    <div className="guest-shell">
      <header className="guest-header">
        <a href="/" className="brand">
          <span className="brand-mark">
            <Check size={21} />
          </span>
          sharematch<span className="brand-dot">.</span>
        </a>
        <span className={`mode-pill ${demo ? "" : "stripe"}`}>
          {demo ? "Demo · no real charges" : "Stripe test mode"}
        </span>
      </header>
      <main className="guest-main">
        {loading ? (
          <div className="loading">Opening your invitation…</div>
        ) : !event ? (
          <div className="guest-card">
            <h1>We couldn’t open this invitation</h1>
            <p className="error" role="alert">
              {error}
            </p>
            <a href="/" className="button secondary">
              Go to ShareMatch
            </a>
          </div>
        ) : (
          <>
            <div className="guest-art">
              <Pitch />
              <span className="pitch-caption">Good people. Great plans.</span>
            </div>
            <div className="guest-card">
              {confirmed ? (
                <>
                  <span className="success-icon">
                    <CheckCircle2 size={35} />
                  </span>
                  <h1>Your place is confirmed</h1>
                  <p className="muted">
                    You’re in for {event.title}. See you there!
                  </p>
                  <div className="receipt">
                    <div>
                      <span>Your share</span>
                      <strong>{money(guest.amount_pence)}</strong>
                    </div>
                    <div>
                      <span>Payment</span>
                      <span className="status paid">
                        <Check size={13} />
                        {demo ? "Simulated" : "Test payment confirmed"}
                      </span>
                    </div>
                    <div>
                      <span>Guest</span>
                      <strong>{guest.name}</strong>
                    </div>
                  </div>
                  {demo && (
                    <div className="notice">
                      This was a simulated payment. No card was charged.
                    </div>
                  )}
                  <a className="button secondary full" href="/">
                    {demo ? "Back to demo dashboard" : "Go to ShareMatch"}
                  </a>
                </>
              ) : (
                <>
                  <span className="event-type">
                    {event.sport} with your people
                  </span>
                  <h1>{event.title}</h1>
                  <div className="guest-meta">
                    <span>
                      <CalendarDays size={18} />
                      {dateLabel(event.event_date)} at{" "}
                      {timeLabel(event.event_date)}
                    </span>
                    <span>
                      <MapPin size={18} />
                      {event.location}
                    </span>
                    <span>
                      <Users size={18} />
                      {event.capacity} places ·{" "}
                      {Math.max(
                        0,
                        event.capacity - (event.reserved_count || 0),
                      )}{" "}
                      available
                    </span>
                  </div>
                  {event.description && (
                    <p className="guest-description">{event.description}</p>
                  )}
                  <div className="guest-price">
                    <span>
                      Your share
                      <strong>
                        {money(
                          guest?.amount_pence ??
                            Math.floor(event.total_pence / event.capacity),
                        )}
                      </strong>
                    </span>
                    <small>
                      of {money(event.total_pence)} total
                      <br />
                      split between {event.capacity} people
                    </small>
                  </div>
                  {guest ? (
                    <>
                      <p className="reservation-note">
                        <Clock size={16} />
                        {expired
                          ? "Your reservation has expired."
                          : guest.status === "checkout"
                            ? "Waiting for payment confirmation. A checkout return alone does not confirm payment."
                            : `A place is reserved for ${guest.name}.`}
                      </p>
                      {!expired && (
                        <button
                          className="button primary full"
                          disabled={busy}
                          onClick={pay}
                        >
                          {busy
                            ? "Processing…"
                            : demo
                              ? "Simulate successful payment"
                              : guest.status === "checkout"
                                ? "Reopen test checkout"
                                : "Continue to Stripe test checkout"}
                          <ArrowRight size={17} />
                        </button>
                      )}
                      {expired && (
                        <button
                          className="button secondary full"
                          onClick={() => go(`/?event=${event.id}`)}
                        >
                          Reserve a new place
                        </button>
                      )}
                      {params.get("cancelled") && (
                        <p className="fine-print">
                          Checkout was cancelled. No payment has been confirmed.
                        </p>
                      )}
                    </>
                  ) : (
                    <form className="form-stack" onSubmit={reserve}>
                      <label>
                        Your name
                        <input
                          required
                          autoComplete="name"
                          maxLength={80}
                          placeholder="Alex Morgan"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </label>
                      <label>
                        Email address
                        <input
                          required
                          autoComplete="email"
                          type="email"
                          maxLength={254}
                          placeholder="alex@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </label>
                      <button
                        className="button primary full"
                        disabled={
                          busy ||
                          Boolean(reservationsClosed) ||
                          (event.reserved_count || 0) >= event.capacity ||
                          new Date(event.event_date).getTime() <= Date.now()
                        }
                      >
                        {busy
                          ? "Reserving…"
                          : reservationsClosed
                            ? "Reservations have closed"
                            : (event.reserved_count || 0) >= event.capacity
                              ? "This event is full"
                              : new Date(event.event_date).getTime() <=
                                  Date.now()
                                ? "This event has started"
                                : `Reserve and pay ${money(Math.floor(event.total_pence / event.capacity))}`}
                        <ArrowRight size={17} />
                      </button>
                      {event.total_pence % event.capacity !== 0 && (
                        <p className="fine-print">
                          Your exact share is assigned when you reserve; it may
                          differ by 1p.
                        </p>
                      )}
                    </form>
                  )}
                  {error && (
                    <p role="alert" className="error">
                      {error}
                    </p>
                  )}
                  <div className="secure-note">
                    <LockKeyhole size={14} />
                    {demo
                      ? "Simulation only. No card details needed."
                      : "Card details are handled securely by Stripe."}
                  </div>
                  {demo && (
                    <div className="notice">
                      This is a demo invitation. Payments are simulated and
                      saved in this browser.
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
        <p className="guest-footer">
          <ShieldCheck size={16} />A little less chasing. A lot more getting
          together.
        </p>
      </main>
    </div>
  );
}
