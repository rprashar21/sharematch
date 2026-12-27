export type EventInput = {
  title: string;
  sport: string;
  location: string;
  date: string;
  total: string;
  capacity: string;
  description: string;
};
export type EventRecord = {
  id: string;
  owner_id?: string;
  title: string;
  sport: string;
  location: string;
  event_date: string;
  total_pence: number;
  capacity: number;
  description: string;
  created_at?: string;
  reserved_count?: number;
  paid_count?: number;
};
export type GuestRecord = {
  id: string;
  event_id: string;
  name: string;
  email: string;
  slot: number;
  amount_pence: number;
  status: "reserved" | "checkout" | "paid" | "expired";
  token: string;
  expires_at: string;
  created_at: string;
  paid_at?: string;
  checkout_session_id?: string;
};
export interface Repository {
  list(): Promise<EventRecord[]>;
  create(input: EventInput): Promise<EventRecord>;
  event(id: string): Promise<EventRecord>;
  guests(id: string): Promise<GuestRecord[]>;
  reserve(id: string, name: string, email: string): Promise<GuestRecord>;
  guest(token: string): Promise<GuestRecord>;
  checkout(token: string): Promise<string>;
}
export function splitShares(total: number, capacity: number): number[] {
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(capacity) ||
    capacity < 1 ||
    capacity > 100 ||
    total < capacity ||
    total > 10000000
  )
    throw new Error(
      "Enter a valid cost and 1–100 places, with at least 1p per person.",
    );
  return Array.from(
    { length: capacity },
    (_, i) => Math.floor(total / capacity) + (i < total % capacity ? 1 : 0),
  );
}
export function validateEvent(input: EventInput): Omit<EventRecord, "id"> {
  const title = input.title.trim(),
    location = input.location.trim();
  if (!title || title.length > 100)
    throw new Error("Give your event a name of 1–100 characters.");
  if (!location || location.length > 200)
    throw new Error("Add a location of 1–200 characters.");
  const d = new Date(input.date);
  if (!Number.isFinite(d.getTime()) || d.getTime() <= Date.now())
    throw new Error("Choose an event date in the future.");
  if (!/^\d+(\.\d{1,2})?$/.test(input.total))
    throw new Error("Enter a cost with no more than two decimal places.");
  const total_pence = Math.round(Number(input.total) * 100),
    capacity = Number(input.capacity);
  splitShares(total_pence, capacity);
  if (input.description.length > 1000)
    throw new Error("Keep the description under 1,000 characters.");
  return {
    title,
    location,
    event_date: d.toISOString(),
    total_pence,
    capacity,
    sport: input.sport || "Other",
    description: input.description.trim(),
  };
}
export function validateGuest(name: string, email: string) {
  const clean = { name: name.trim(), email: email.trim().toLowerCase() };
  if (!clean.name || clean.name.length > 80)
    throw new Error("Enter your name (up to 80 characters).");
  if (clean.email.length > 254 || !/^\S+@[^\s@]+\.[^\s@]+$/.test(clean.email))
    throw new Error("Enter a valid email address.");
  return clean;
}
export const money = (pence: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(
    pence / 100,
  );
export const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
export const timeLabel = (value: string) =>
  new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
export function publicEvent(e: EventRecord): EventRecord {
  return {
    id: e.id,
    title: e.title,
    sport: e.sport,
    location: e.location,
    event_date: e.event_date,
    total_pence: e.total_pence,
    capacity: e.capacity,
    description: e.description,
  };
}
export function encodeInvite(e: EventRecord): string {
  return btoa(
    String.fromCharCode(
      ...new TextEncoder().encode(JSON.stringify(publicEvent(e))),
    ),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function decodeInvite(value: string): EventRecord {
  try {
    if (value.length > 8000) throw new Error();
    const e = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(
          atob(value.replaceAll("-", "+").replaceAll("_", "/")),
          (c) => c.charCodeAt(0),
        ),
      ),
    );
    if (
      typeof e.id !== "string" ||
      typeof e.title !== "string" ||
      typeof e.location !== "string" ||
      typeof e.sport !== "string" ||
      typeof e.description !== "string" ||
      !Number.isFinite(new Date(e.event_date).getTime())
    )
      throw new Error();
    splitShares(e.total_pence, e.capacity);
    return publicEvent(e);
  } catch {
    throw new Error(
      "This invitation is invalid. Ask the organiser for a new link.",
    );
  }
}
export function activeGuest(g: GuestRecord) {
  return (
    g.status === "paid" ||
    g.status === "checkout" ||
    (g.status === "reserved" && new Date(g.expires_at).getTime() > Date.now())
  );
}
