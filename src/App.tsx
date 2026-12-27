import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  LayoutGrid,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { configError, isDemo, getRepository, signIn, supabase } from "./api";
import { DemoRepository } from "./demo";
import {
  activeGuest,
  dateLabel,
  money,
  timeLabel,
  type EventRecord,
  type GuestRecord,
  type Repository,
} from "./domain";
import CreateEvent from "./components/CreateEvent";
import ShareEvent from "./components/ShareEvent";
import GuestFlow, { go } from "./components/GuestFlow";
import Modal from "./components/Modal";
import Pitch from "./components/Pitch";

type View = "events" | "payments" | "people";
const initials = (name: string) =>
  name
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
function EventIcon({ sport, size = 20 }: { sport: string; size?: number }) {
  return sport === "Football" ? (
    <span className="football-icon" style={{ fontSize: size }}>
      ⚽
    </span>
  ) : sport === "Dinner" ? (
    <span style={{ fontSize: size }}>🍕</span>
  ) : sport === "Padel" || sport === "Tennis" ? (
    <span style={{ fontSize: size }}>🎾</span>
  ) : (
    <CalendarDays size={size} />
  );
}
function Avatar({ name, index = 0 }: { name: string; index?: number }) {
  return (
    <span className={`avatar color-${index % 5}`} title={name}>
      {initials(name)}
    </span>
  );
}
export default function App({
  repository: injectedRepository,
  demo = isDemo,
}: {
  repository?: Repository;
  demo?: boolean;
}) {
  const [repository] = useState(() => injectedRepository ?? getRepository());
  const [route, setRoute] = useState(location.search),
    [session, setSession] = useState<Session | null>(null),
    [authLoading, setAuthLoading] = useState(!demo && Boolean(supabase));
  useEffect(() => {
    const listener = () => setRoute(location.search);
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, []);
  useEffect(() => {
    if (demo || !supabase) return;
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (alive) {
          setSession(error ? null : data.session);
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (alive) setAuthLoading(false);
      });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAuthLoading(false);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [demo]);
  const params = new URLSearchParams(route);
  if (configError)
    return (
      <div className="configuration-error">
        <h1>Finish your workspace configuration</h1>
        <p>{configError}</p>
      </div>
    );
  if (params.has("event") || params.has("checkout") || params.has("payment"))
    return <GuestFlow repo={repository} demo={demo} />;
  if (authLoading)
    return <div className="loading">Opening your workspace…</div>;
  if (!demo && !session) return <SignIn />;
  return (
    <Dashboard repo={repository} demo={demo} email={session?.user.email} />
  );
}
function SignIn() {
  const [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signIn(email);
      setSent(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not send a sign-in link.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="signin-shell">
      <div className="signin-art">
        <a className="brand" href="/">
          <span className="brand-mark">
            <Check size={21} />
          </span>
          sharematch.
        </a>
        <div>
          <h1>
            Make the plan.
            <br />
            Share the cost.
            <br />
            Enjoy the game.
          </h1>
          <Pitch />
        </div>
        <p>More time together. Less time chasing payments.</p>
      </div>
      <div className="signin-form">
        <span className="mode-pill stripe">Stripe test mode</span>
        <h1>Welcome to your workspace</h1>
        <p className="muted">
          Sign in to organise your next event and keep everyone’s share in one
          place.
        </p>
        {sent ? (
          <div className="notice">
            <Mail size={22} />
            <strong>Check your inbox</strong>
            <p>We sent a sign-in link to {email}. Open it to continue.</p>
            <button className="text-button" onClick={() => setSent(false)}>
              Use a different email
            </button>
          </div>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <button className="button primary full" disabled={busy}>
              {busy ? "Sending…" : "Email me a sign-in link"}
              <ArrowRight size={17} />
            </button>
          </form>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
function Dashboard({
  repo,
  demo,
  email,
}: {
  repo: Repository;
  demo: boolean;
  email?: string;
}) {
  const [events, setEvents] = useState<EventRecord[]>([]),
    [allGuests, setAllGuests] = useState<GuestRecord[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [view, setView] = useState<View>("events"),
    [selected, setSelected] = useState<string | null>(null),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("upcoming"),
    [guestFilter, setGuestFilter] = useState("all"),
    [create, setCreate] = useState(false),
    [share, setShare] = useState<EventRecord | null>(null),
    [settings, setSettings] = useState(false),
    [help, setHelp] = useState(false),
    [mobile, setMobile] = useState(false),
    [notice, setNotice] = useState("");
  async function reload() {
    try {
      const es = await repo.list();
      const gs = (await Promise.all(es.map((e) => repo.guests(e.id)))).flat();
      setEvents(es);
      setAllGuests(gs);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load events.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    reload();
    const focus = () => reload();
    window.addEventListener("focus", focus);
    const storage = () => reload();
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("focus", focus);
      window.removeEventListener("storage", storage);
    };
  }, [repo]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const paid = allGuests.filter((g) => g.status === "paid"),
    collected = paid.reduce((n, g) => n + g.amount_pence, 0),
    outstanding = allGuests
      .filter((g) => g.status !== "paid")
      .reduce((n, g) => n + g.amount_pence, 0);
  const upcoming = events.filter(
    (e) => new Date(e.event_date).getTime() > Date.now(),
  );
  const visible = events.filter(
    (e) =>
      `${e.title} ${e.location}`.toLowerCase().includes(query.toLowerCase()) &&
      (filter === "all" ||
        (filter === "upcoming"
          ? new Date(e.event_date).getTime() > Date.now()
          : new Date(e.event_date).getTime() <= Date.now())),
  );
  const selectedEvent = events.find((e) => e.id === selected);
  const selectedGuests = allGuests.filter((g) => g.event_id === selected);
  const featured = visible[0];
  const nav = (v: View) => {
    setView(v);
    setSelected(null);
    setMobile(false);
    setQuery("");
  };
  return (
    <div className="app-shell">
      {mobile && (
        <div className="sidebar-shade" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a href="/" className="brand">
          <span className="brand-mark">
            <Check size={21} strokeWidth={3} />
          </span>
          sharematch<span className="brand-dot">.</span>
        </a>
        <button className="workspace-switch" onClick={() => setSettings(true)}>
          <span className="workspace-icon">R</span>
          <span>
            <strong>{demo ? "Your demo workspace" : "Your workspace"}</strong>
            <small>Personal organiser</small>
          </span>
          <ChevronRight size={14} />
        </button>
        <div className="nav-label">Workspace</div>
        <nav aria-label="Main navigation">
          <button
            className={view === "events" ? "active" : ""}
            onClick={() => nav("events")}
          >
            <LayoutGrid size={19} />
            My events<span className="nav-count">{events.length}</span>
          </button>
          <button
            className={view === "payments" ? "active" : ""}
            onClick={() => nav("payments")}
          >
            <Wallet size={19} />
            Payments
          </button>
          <button
            className={view === "people" ? "active" : ""}
            onClick={() => nav("people")}
          >
            <Users size={19} />
            People
          </button>
        </nav>
        <div className="sidebar-note">
          <div className="note-illustration">
            <Users size={26} />
            <span>+</span>
            <CheckCircle2 size={26} />
          </div>
          <strong>Good plans start here.</strong>
          <p>
            Bring your people together.
            <br />
            Leave the maths to us.
          </p>
          <button onClick={() => setCreate(true)}>
            Plan something
            <ArrowRight size={14} />
          </button>
        </div>
        <div className="sidebar-bottom">
          <button onClick={() => setSettings(true)}>
            <Settings size={18} />
            Settings
          </button>
          <button onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            How it works
          </button>
          <div className="profile">
            <Avatar name={email || "Rohit Prashar"} />
            <span>
              <strong>{email?.split("@")[0] || "Your workspace"}</strong>
              <small>{demo ? "Demo organiser" : "Organiser"}</small>
            </span>
            {!demo && (
              <button
                className="text-button"
                onClick={() => supabase?.auth.signOut()}
              >
                Sign out
              </button>
            )}
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div>
            <button
              className="icon-button mobile-menu"
              aria-label="Open menu"
              onClick={() => setMobile(true)}
            >
              <Menu size={22} />
            </button>
            <span className="breadcrumb">
              Workspace <ChevronRight size={13} />
              <strong>
                {selectedEvent
                  ? "Event details"
                  : view === "events"
                    ? "My events"
                    : view === "payments"
                      ? "Payments"
                      : "People"}
              </strong>
            </span>
          </div>
          <div className="top-actions">
            <span className="mode-pill">
              {demo ? "Demo workspace" : "Test workspace"}
              <span />
            </span>
            <button
              className="icon-button"
              aria-label="How it works"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={19} />
            </button>
            <Avatar name={email || "Rohit Prashar"} />
          </div>
        </header>
        <main className="workspace-main">
          {demo && (
            <div className="demo-banner">
              <span>
                <ShieldCheck size={16} />
                <strong>Try it out.</strong> Payments are simulated and saved in
                this browser.
              </span>
              <button onClick={() => setSettings(true)}>
                About this demo <ArrowRight size={14} />
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="error load-error">
              {error}
              <button className="text-button" onClick={reload}>
                Try again
              </button>
            </div>
          )}
          {loading ? (
            <div className="loading">Getting your plans together…</div>
          ) : selectedEvent ? (
            <>
              <button
                className="text-button back-link"
                onClick={() => setSelected(null)}
              >
                <ArrowLeft size={16} />
                Back to events
              </button>
              <div className="page-heading">
                <div>
                  <h1>{selectedEvent.title}</h1>
                  <p>
                    {dateLabel(selectedEvent.event_date)} at{" "}
                    {timeLabel(selectedEvent.event_date)} ·{" "}
                    {selectedEvent.location}
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setShare(selectedEvent)}
                >
                  <Plus size={18} />
                  Invite friends
                </button>
              </div>
              <Featured
                event={selectedEvent}
                guests={selectedGuests}
                onShare={() => setShare(selectedEvent)}
                onOpen={() => go(`/?event=${selectedEvent.id}`)}
                detail
              />
              <section className="section">
                <div className="section-heading">
                  <h2>
                    The guest list{" "}
                    <span className="count-label">
                      {selectedGuests.length}/{selectedEvent.capacity}
                    </span>
                  </h2>
                  <div className="segmented" aria-label="Filter guests">
                    {["all", "paid", "unpaid"].map((f) => (
                      <button
                        key={f}
                        className={guestFilter === f ? "active" : ""}
                        onClick={() => setGuestFilter(f)}
                      >
                        {f === "all"
                          ? "Everyone"
                          : f === "paid"
                            ? "Paid"
                            : "Unpaid"}
                      </button>
                    ))}
                  </div>
                </div>
                <GuestTable
                  guests={selectedGuests.filter(
                    (g) =>
                      guestFilter === "all" ||
                      (guestFilter === "paid"
                        ? g.status === "paid"
                        : g.status !== "paid"),
                  )}
                  demo={demo}
                />
              </section>
            </>
          ) : view === "events" ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>More playing. Less chasing.</h1>
                  <p>Make a plan, bring your people, and split the cost.</p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setCreate(true)}
                >
                  <Plus size={18} />
                  Create event
                </button>
              </div>
              <div className="stats-row">
                <Stat
                  icon={<CalendarDays size={21} />}
                  label="Upcoming events"
                  value={String(upcoming.length)}
                  sub="Something to look forward to"
                />
                <Stat
                  icon={<ArrowDownLeft size={21} />}
                  label={
                    demo ? "Simulated collection" : "Test payments collected"
                  }
                  value={money(collected)}
                  sub={`${paid.length} shares settled`}
                />
                <Stat
                  icon={<Clock size={21} />}
                  label="Awaiting payment"
                  value={money(outstanding)}
                  sub={`${allGuests.length - paid.length} reserved shares`}
                />
              </div>
              <section className="section events-section">
                <div className="section-heading">
                  <div className="tabs" aria-label="Filter events">
                    {["upcoming", "past", "all"].map((f) => (
                      <button
                        key={f}
                        className={filter === f ? "active" : ""}
                        onClick={() => setFilter(f)}
                      >
                        {f === "upcoming"
                          ? "Upcoming"
                          : f === "past"
                            ? "Past events"
                            : "All events"}
                        {f === "upcoming" && <span>{upcoming.length}</span>}
                      </button>
                    ))}
                  </div>
                  <label className="search-box">
                    <Search size={16} />
                    <input
                      aria-label="Search events"
                      placeholder="Find an event…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                </div>
                {featured ? (
                  <>
                    <Featured
                      event={featured}
                      guests={allGuests.filter(
                        (g) => g.event_id === featured.id,
                      )}
                      onShare={() => setShare(featured)}
                      onOpen={() => {
                        setSelected(featured.id);
                        setGuestFilter("all");
                      }}
                    />
                    <div className="event-grid">
                      {visible.slice(1).map((e) => (
                        <EventCard
                          key={e.id}
                          event={e}
                          guests={allGuests.filter((g) => g.event_id === e.id)}
                          onOpen={() => {
                            setSelected(e.id);
                            setGuestFilter("all");
                          }}
                          onShare={() => setShare(e)}
                        />
                      ))}
                      <button
                        className="new-event-card"
                        onClick={() => setCreate(true)}
                      >
                        <span>
                          <Plus size={24} />
                        </span>
                        <strong>The next good plan?</strong>
                        <p>A match, a meal, a weekend away.</p>
                        <b>
                          Create an event <ArrowRight size={15} />
                        </b>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="empty-state">
                    <CalendarDays size={36} />
                    <h2>
                      {query
                        ? "No matching events"
                        : filter === "past"
                          ? "No past events yet"
                          : "Your next plan starts here"}
                    </h2>
                    <p>
                      {query
                        ? "Try another event name or location."
                        : "Create an event and send the invitation to your group."}
                    </p>
                    {!query && (
                      <button
                        className="button primary"
                        onClick={() => setCreate(true)}
                      >
                        Create event
                        <Plus size={17} />
                      </button>
                    )}
                  </div>
                )}
              </section>
              <div className="bottom-note">
                <span className="small-symbol">✳</span>
                <span>
                  Good company is the best part. We just make the organising
                  easier.
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    {view === "payments"
                      ? "Every share, in one place."
                      : "The people behind the plans."}
                  </h1>
                  <p>
                    {view === "payments"
                      ? "See what’s settled and what’s still to come."
                      : "Everyone who has joined one of your events."}
                  </p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => nav("events")}
                >
                  View events
                  <ArrowRight size={16} />
                </button>
              </div>
              {view === "payments" && (
                <div className="stats-row">
                  <Stat
                    icon={<CheckCircle2 size={21} />}
                    label={
                      demo ? "Simulated collection" : "Test payments collected"
                    }
                    value={money(collected)}
                    sub={`${paid.length} shares settled`}
                  />
                  <Stat
                    icon={<Clock size={21} />}
                    label="Awaiting payment"
                    value={money(outstanding)}
                    sub="Reserved places only"
                  />
                  <Stat
                    icon={<Users size={21} />}
                    label="Registered guests"
                    value={String(allGuests.length)}
                    sub="Across all your events"
                  />
                </div>
              )}
              <section className="section">
                <div className="section-heading">
                  <h2>
                    {view === "payments" ? "Payment activity" : "All guests"}
                  </h2>
                  <span className="muted">
                    {allGuests.length} registrations
                  </span>
                </div>
                <GuestTable guests={allGuests} demo={demo} events={events} />
              </section>
            </>
          )}
          <footer className="workspace-footer">
            <span>Made for getting together.</span>
            <span>
              <ShieldCheck size={13} />
              {demo
                ? "No real money changes hands"
                : "Stripe test payments only"}
            </span>
          </footer>
        </main>
      </div>
      {create && (
        <CreateEvent
          repo={repo}
          onClose={() => setCreate(false)}
          onCreated={(e) => {
            setCreate(false);
            setView("events");
            setFilter("upcoming");
            setQuery("");
            reload();
            setShare(e);
            setNotice("Event created. Your invitation is ready.");
          }}
        />
      )}
      {share && (
        <ShareEvent event={share} demo={demo} onClose={() => setShare(null)} />
      )}{" "}
      {settings && (
        <Modal title="Your workspace" onClose={() => setSettings(false)}>
          <div className="settings-summary">
            <span className="success-icon">
              <ShieldCheck size={27} />
            </span>
            <h3>
              {demo
                ? "You’re exploring the demo"
                : "Your test workspace is connected"}
            </h3>
            <p className="muted">
              {demo
                ? "Create events, invite friends, and simulate a payment. Demo data is saved only in this browser."
                : "Events and guest lists are shared across devices. Organiser access is protected by email sign-in."}
            </p>
          </div>
          <div className="settings-list">
            <div>
              <span>Payments</span>
              <strong>
                {demo ? "Local simulation" : "Stripe test checkout"}
              </strong>
            </div>
            <div>
              <span>Guest data</span>
              <strong>
                {demo ? "This browser only" : "Your shared database"}
              </strong>
            </div>
            <div>
              <span>Real charges</span>
              <strong>Disabled</strong>
            </div>
          </div>
          {demo ? (
            <>
              <div className="notice">
                To collect Stripe test payments across devices, connect your
                Supabase and Stripe accounts using the setup instructions
                included with this project.
              </div>
              <button
                className="button secondary full"
                onClick={() => {
                  if (repo instanceof DemoRepository) {
                    repo.reset();
                    setSelected(null);
                    reload();
                    setNotice("Demo reset to example events.");
                    setSettings(false);
                  }
                }}
              >
                Reset demo data to examples
              </button>
              <p className="fine-print">
                Resetting replaces any events and simulated payments in this
                browser.
              </p>
            </>
          ) : (
            <button
              className="button secondary full"
              onClick={() => supabase?.auth.signOut()}
            >
              Sign out
            </button>
          )}
        </Modal>
      )}
      {help && (
        <Modal
          title="Good plans, in three steps"
          onClose={() => setHelp(false)}
        >
          <div className="how-steps">
            <div>
              <CalendarDays />
              <section>
                <h3>Make the plan</h3>
                <p>
                  Add your event, the total cost, and the number of people. We
                  work out each person’s share.
                </p>
              </section>
            </div>
            <div>
              <MessageCircle />
              <section>
                <h3>Get everyone in</h3>
                <p>
                  Share the invitation through WhatsApp or email. Friends open
                  the link and reserve a place.
                </p>
              </section>
            </div>
            <div>
              <CheckCircle2 />
              <section>
                <h3>Get the shares sorted</h3>
                <p>
                  {demo
                    ? "Try a simulated payment and see the guest list update in this browser."
                    : "Friends complete a Stripe test checkout. Confirmed payments appear in your guest list."}
                </p>
              </section>
            </div>
          </div>
          <button
            className="button primary full"
            onClick={() => setHelp(false)}
          >
            Got it
            <Check size={17} />
          </button>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {notice}
        </div>
      )}
    </div>
  );
}
function Stat({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="stat">
      <span className="stat-icon">{icon}</span>
      <div>
        <span className="stat-label">{label}</span>
        <strong>{value}</strong>
        <small>{sub}</small>
      </div>
    </div>
  );
}
function Featured({
  event,
  guests,
  onShare,
  onOpen,
  detail = false,
}: {
  event: EventRecord;
  guests: GuestRecord[];
  onShare: () => void;
  onOpen: () => void;
  detail?: boolean;
}) {
  const paid = guests.filter((g) => g.status === "paid"),
    collected = paid.reduce((n, g) => n + g.amount_pence, 0);
  return (
    <article className="featured-event">
      <div
        className={`featured-art ${event.sport !== "Football" ? "other-sport" : ""}`}
      >
        <div className="art-heading">
          <span>
            <EventIcon sport={event.sport} size={15} />
            {event.sport}
          </span>
          <span className="art-tag">
            {new Date(event.event_date).getTime() > Date.now()
              ? "On the calendar"
              : "Past event"}
          </span>
        </div>
        <Pitch />
        <div className="art-footer">
          <span>{dateLabel(event.event_date)}</span>
          <strong>{timeLabel(event.event_date)} kick-off</strong>
        </div>
      </div>
      <div className="featured-content">
        <div className="featured-title">
          <h2>{event.title}</h2>
          <span className="share-price">
            {money(Math.floor(event.total_pence / event.capacity))}
            <small>
              per person{event.total_pence % event.capacity ? " from" : ""}
            </small>
          </span>
        </div>
        <p className="location">
          <MapPin size={15} />
          {event.location}
        </p>
        <div className="collection">
          <span>
            <strong>{money(collected)}</strong> of {money(event.total_pence)}{" "}
            collected
          </span>
          <span>
            {paid.length}/{event.capacity} paid
          </span>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label="Shares paid"
          aria-valuenow={paid.length}
          aria-valuemin={0}
          aria-valuemax={event.capacity}
        >
          <span
            style={{ width: `${(collected / event.total_pence) * 100}%` }}
          />
        </div>
        <div className="guest-summary">
          <div className="avatar-stack">
            {guests.slice(0, 5).map((g, i) => (
              <Avatar key={g.id} name={g.name} index={i} />
            ))}
            {guests.length > 5 && (
              <span className="avatar more">+{guests.length - 5}</span>
            )}
            {!guests.length && (
              <span className="avatar empty">
                <Users size={15} />
              </span>
            )}
          </div>
          <span>
            <strong>
              {guests.length} of {event.capacity}
            </strong>{" "}
            places filled
            {guests.length < event.capacity && (
              <small>
                {event.capacity - guests.length} spots for your people
              </small>
            )}
          </span>
        </div>
        <div className="featured-actions">
          <button className="button primary" onClick={onShare}>
            <MessageCircle size={17} />
            Invite friends
          </button>
          <button className="button secondary" onClick={onOpen}>
            {detail ? "Preview as guest" : "View event"}
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </article>
  );
}
function EventCard({
  event,
  guests,
  onOpen,
  onShare,
}: {
  event: EventRecord;
  guests: GuestRecord[];
  onOpen: () => void;
  onShare: () => void;
}) {
  return (
    <article className="event-card">
      <div className="card-top">
        <span
          className={`sport-tile ${event.sport === "Dinner" ? "dinner" : ""}`}
        >
          <EventIcon sport={event.sport} size={25} />
        </span>
        <span className="date-chip">{dateLabel(event.event_date)}</span>
      </div>
      <button className="event-title-button" onClick={onOpen}>
        <h3>{event.title}</h3>
        <ChevronRight size={16} />
      </button>
      <p className="location">
        <MapPin size={14} />
        {event.location}
      </p>
      <div className="mini-progress">
        {Array.from({ length: event.capacity }, (_, i) => (
          <span
            key={i}
            className={
              i < guests.filter((g) => g.status === "paid").length
                ? "filled"
                : ""
            }
          />
        ))}
      </div>
      <div className="card-bottom">
        <div>
          <strong>
            {money(Math.floor(event.total_pence / event.capacity))}
            <small>/ person</small>
          </strong>
          <span>
            {guests.length}/{event.capacity} joined
          </span>
        </div>
        <button
          className="icon-button bordered"
          aria-label={`Invite to ${event.title}`}
          onClick={onShare}
        >
          <Plus size={19} />
        </button>
      </div>
    </article>
  );
}
function GuestTable({
  guests,
  demo,
  events,
}: {
  guests: GuestRecord[];
  demo: boolean;
  events?: EventRecord[];
}) {
  if (!guests.length)
    return (
      <div className="empty-state compact">
        <Users size={30} />
        <h3>No guests here yet</h3>
        <p>Share an event invitation to get the group together.</p>
      </div>
    );
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Guest</th>
            {events && <th>Event</th>}
            <th>Share</th>
            <th>Status</th>
            <th>Joined</th>
          </tr>
        </thead>
        <tbody>
          {guests.map((g, i) => (
            <tr key={g.id}>
              <td>
                <div className="person-cell">
                  <Avatar name={g.name} index={i} />
                  <span>
                    <strong>{g.name}</strong>
                    <small>{g.email}</small>
                  </span>
                </div>
              </td>
              {events && (
                <td>{events.find((e) => e.id === g.event_id)?.title}</td>
              )}
              <td className="money-cell">{money(g.amount_pence)}</td>
              <td>
                <span
                  className={`status ${g.status === "paid" ? "paid" : "pending"}`}
                >
                  {g.status === "paid" ? (
                    <Check size={13} />
                  ) : (
                    <Clock size={13} />
                  )}{" "}
                  {g.status === "paid"
                    ? demo
                      ? "Simulated paid"
                      : "Test paid"
                    : g.status === "checkout"
                      ? "In checkout"
                      : "Unpaid"}
                </span>
              </td>
              <td className="muted">{dateLabel(g.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
