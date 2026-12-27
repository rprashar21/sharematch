import { createClient } from "@supabase/supabase-js";
import { DemoRepository } from "./demo";
import {
  activeGuest,
  validateEvent,
  validateGuest,
  type Repository,
  type EventInput,
  type EventRecord,
  type GuestRecord,
} from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL,
  anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configError =
  Boolean(url) !== Boolean(anon)
    ? "Add both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or remove both to use the demo."
    : null;
export const isDemo = !url && !anon;
export const supabase = url && anon ? createClient(url, anon) : null;
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Shared workspace is not configured.");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  if (data === null) throw new Error("Not found. Ask for a fresh invitation.");
  return data as T;
}
class SharedRepository implements Repository {
  async list() {
    const { data, error } = await supabase!
      .from("events")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const events = data as EventRecord[];
    return Promise.all(
      events.map(async (e) => {
        const guests = await this.guests(e.id);
        return {
          ...e,
          reserved_count: guests.length,
          paid_count: guests.filter((g) => g.status === "paid").length,
        };
      }),
    );
  }
  async create(input: EventInput) {
    const e = validateEvent(input);
    const { data, error } = await supabase!
      .from("events")
      .insert(e)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as EventRecord;
  }
  event(id: string) {
    return rpc<EventRecord>("public_event", { p_event: id });
  }
  async guests(id: string) {
    const { data, error } = await supabase!
      .from("guests")
      .select("*")
      .eq("event_id", id)
      .order("created_at");
    if (error) throw new Error(error.message);
    return (data as GuestRecord[]).filter(activeGuest);
  }
  async reserve(id: string, name: string, email: string) {
    const clean = validateGuest(name, email);
    const saved = window.localStorage.getItem(`sharematch-guest-${id}`);
    if (saved) {
      try {
        const g = await this.guest(saved);
        if (g.email === clean.email && activeGuest(g)) return g;
      } catch {
        /* A genuinely missing or expired reservation can be retried below. */
      }
    }
    const guest = await rpc<GuestRecord>("reserve_guest", {
      p_event: id,
      p_name: clean.name,
      p_email: clean.email,
    });
    window.localStorage.setItem(`sharematch-guest-${id}`, guest.token);
    return guest;
  }
  guest(token: string) {
    return rpc<GuestRecord>("guest_status", { p_token: token });
  }
  async checkout(token: string) {
    const res = await fetch("/.netlify/functions/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Checkout could not be opened.");
    const destination = new URL(data.url);
    if (
      destination.protocol !== "https:" ||
      destination.hostname !== "checkout.stripe.com"
    )
      throw new Error("Invalid checkout destination.");
    return destination.href;
  }
}
let cachedRepository: Repository | undefined;
export function getRepository(): Repository {
  return (cachedRepository ??= isDemo
    ? new DemoRepository(window.localStorage)
    : new SharedRepository());
}
export async function signIn(email: string) {
  if (!supabase) throw new Error("Shared workspace is not configured.");
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: location.origin },
  });
  if (error) throw new Error(error.message);
}
