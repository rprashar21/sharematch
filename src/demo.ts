import {
  activeGuest,
  publicEvent,
  splitShares,
  validateEvent,
  validateGuest,
  type EventInput,
  type EventRecord,
  type GuestRecord,
  type Repository,
} from "./domain";
type StorageLike = Pick<Storage, "getItem" | "setItem">;
type State = { events: EventRecord[]; guests: GuestRecord[] };
const key = "sharematch-demo-v1";
export class DemoRepository implements Repository {
  constructor(
    private storage: StorageLike,
    seed = true,
  ) {
    if (!storage.getItem(key) && seed) this.seed();
  }
  private read(): State {
    const raw = this.storage.getItem(key);
    if (!raw) return { events: [], guests: [] };
    try {
      const s = JSON.parse(raw);
      if (!Array.isArray(s.events) || !Array.isArray(s.guests))
        throw new Error();
      return s;
    } catch {
      throw new Error(
        "Saved demo data could not be read. Reset the demo from Settings.",
      );
    }
  }
  private save(s: State) {
    try {
      this.storage.setItem(key, JSON.stringify(s));
    } catch {
      throw new Error(
        "Your browser could not save the demo. Check available storage or private browsing settings.",
      );
    }
  }
  private seed() {
    const now = new Date();
    const future = (days: number, hour = 19) => {
      const d = new Date(now);
      d.setDate(d.getDate() + days);
      d.setHours(hour, 0, 0, 0);
      return d.toISOString();
    };
    const nextFriday = (5 - now.getDay() + 7) % 7 || 7;
    const events: EventRecord[] = [
      {
        id: "demo-friday-football",
        title: "Friday night football",
        sport: "Football",
        location: "Powerleague, Shoreditch",
        event_date: future(nextFriday),
        total_pence: 10000,
        capacity: 10,
        description:
          "An hour on the pitch, then a well-earned drink. Bring your boots and a dark and light shirt.",
        created_at: now.toISOString(),
      },
      {
        id: "demo-sunday-padel",
        title: "Sunday padel club",
        sport: "Padel",
        location: "Padel Social Club, Earl’s Court",
        event_date: future(nextFriday + 2, 11),
        total_pence: 6400,
        capacity: 4,
        description: "A friendly doubles session. All levels welcome.",
        created_at: now.toISOString(),
      },
      {
        id: "demo-team-dinner",
        title: "The post-match dinner",
        sport: "Dinner",
        location: "Pizza Pilgrims, Shoreditch",
        event_date: future(10, 20),
        total_pence: 18000,
        capacity: 6,
        description: "Pizza, good company, and no awkward bill splitting.",
        created_at: now.toISOString(),
      },
    ];
    const names = [
      "Alex Morgan",
      "Jamie Patel",
      "Sam Taylor",
      "Jordan Lee",
      "Casey Williams",
      "Charlie Brown",
      "Riley Jones",
      "You",
    ];
    const guests: GuestRecord[] = names.map((name, i) => ({
      id: crypto.randomUUID(),
      event_id: events[0].id,
      name,
      email: `${name.toLowerCase().replaceAll(" ", ".")}@example.com`,
      slot: i,
      amount_pence: 1000,
      status: i < 6 ? "paid" : "reserved",
      token: crypto.randomUUID(),
      expires_at: new Date(Date.now() + 35 * 60000).toISOString(),
      created_at: now.toISOString(),
      ...(i < 6 ? { paid_at: now.toISOString() } : {}),
    }));
    this.save({ events, guests });
  }
  async list() {
    const s = this.read();
    return s.events.map((e) => ({
      ...e,
      reserved_count: s.guests.filter(
        (g) => g.event_id === e.id && activeGuest(g),
      ).length,
      paid_count: s.guests.filter(
        (g) => g.event_id === e.id && g.status === "paid",
      ).length,
    }));
  }
  async create(input: EventInput) {
    const s = this.read();
    const e = {
      ...validateEvent(input),
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    s.events.unshift(e);
    this.save(s);
    return e;
  }
  async event(id: string) {
    const e = (await this.list()).find((e) => e.id === id);
    if (!e) throw new Error("Event not found. Ask for a fresh invitation.");
    return e;
  }
  async importEvent(e: EventRecord) {
    const s = this.read();
    if (!s.events.some((x) => x.id === e.id)) {
      s.events.push(publicEvent(e));
      this.save(s);
    }
  }
  async guests(id: string) {
    return this.read().guests.filter(
      (g) => g.event_id === id && activeGuest(g),
    );
  }
  async reserve(id: string, name: string, email: string) {
    const clean = validateGuest(name, email),
      s = this.read();
    const e = s.events.find((e) => e.id === id);
    if (!e) throw new Error("Event not found.");
    if (new Date(e.event_date).getTime() <= Date.now())
      throw new Error("This event has already started.");
    const active = s.guests.filter((g) => g.event_id === id && activeGuest(g));
    const existing = active.find((g) => g.email === clean.email);
    if (existing) return existing;
    const slot = Array.from({ length: e.capacity }, (_, i) => i).find(
      (i) => !active.some((g) => g.slot === i),
    );
    if (slot === undefined)
      throw new Error(
        "This event is full. Ask the organiser about another place.",
      );
    const g: GuestRecord = {
      ...clean,
      id: crypto.randomUUID(),
      event_id: id,
      slot,
      amount_pence: splitShares(e.total_pence, e.capacity)[slot],
      status: "reserved",
      token: crypto.randomUUID(),
      expires_at: new Date(Date.now() + 35 * 60000).toISOString(),
      created_at: new Date().toISOString(),
    };
    s.guests.push(g);
    this.save(s);
    return g;
  }
  async guest(token: string) {
    const g = this.read().guests.find((g) => g.token === token);
    if (!g)
      throw new Error(
        "Reservation not found. Please open the event invitation again.",
      );
    return g;
  }
  async checkout(token: string) {
    await this.guest(token);
    return `${location.origin}/?checkout=${encodeURIComponent(token)}`;
  }
  async simulatePayment(token: string) {
    const s = this.read();
    const g = s.guests.find((g) => g.token === token);
    if (!g) throw new Error("Reservation not found.");
    if (g.status === "paid") return;
    const e = s.events.find((e) => e.id === g.event_id);
    if (!e || new Date(e.event_date).getTime() <= Date.now())
      throw new Error("This event has already started.");
    if (!activeGuest(g))
      throw new Error(
        "Your reservation expired. Return to the invitation to reserve again.",
      );
    g.status = "paid";
    g.paid_at = new Date().toISOString();
    this.save(s);
  }
  reset() {
    this.seed();
  }
}
