import { describe, it, expect, beforeEach } from "vitest";
import { DemoRepository } from "../src/demo";
const input = {
  title: "Five a side",
  sport: "Football",
  location: "Local pitch",
  date: "2099-01-01T19:00",
  total: "10.01",
  capacity: "2",
  description: "",
};
let repo: DemoRepository;
const data = new Map<string, string>();
const storage = {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => {
    data.set(k, v);
  },
};
beforeEach(() => {
  data.clear();
  repo = new DemoRepository(storage, false);
});
describe("local demo flow", () => {
  it("persists a created event across repository instances", async () => {
    const e = await repo.create(input);
    expect((await new DemoRepository(storage, false).list())[0].id).toBe(e.id);
  });
  it("reserves available shares and blocks overbooking", async () => {
    const e = await repo.create(input);
    const a = await repo.reserve(e.id, "Alice", "alice@example.com");
    const b = await repo.reserve(e.id, "Bob", "bob@example.com");
    expect([a.amount_pence, b.amount_pence]).toEqual([501, 500]);
    await expect(repo.reserve(e.id, "Carol", "c@example.com")).rejects.toThrow(
      "full",
    );
  });
  it("uses the existing reservation for a duplicate email", async () => {
    const e = await repo.create(input);
    const a = await repo.reserve(e.id, "Alice", "alice@example.com");
    const b = await repo.reserve(e.id, "Alice", " ALICE@example.com ");
    expect(b.id).toBe(a.id);
    expect(await repo.guests(e.id)).toHaveLength(1);
  });
  it("does not mark registration paid until explicit simulation, then is idempotent", async () => {
    const e = await repo.create(input);
    const g = await repo.reserve(e.id, "Alice", "alice@example.com");
    expect(g.status).toBe("reserved");
    await repo.simulatePayment(g.token);
    await repo.simulatePayment(g.token);
    const guests = await repo.guests(e.id);
    expect(guests).toHaveLength(1);
    expect(guests[0].status).toBe("paid");
  });
  it("rejects empty names and malformed emails", async () => {
    const e = await repo.create(input);
    await expect(repo.reserve(e.id, " ", "x")).rejects.toThrow();
    await expect(repo.reserve(e.id, "Valid", "wrong")).rejects.toThrow();
  });
  it("does not pay an expired reservation and reclaims its slot", async () => {
    const e = await repo.create(input);
    const g = await repo.reserve(e.id, "Alice", "alice@example.com");
    const saved = JSON.parse(data.get("sharematch-demo-v1")!);
    saved.guests[0].expires_at = "2000-01-01T00:00:00Z";
    data.set("sharematch-demo-v1", JSON.stringify(saved));
    await expect(repo.simulatePayment(g.token)).rejects.toThrow("expired");
    const replacement = await repo.reserve(e.id, "Carol", "carol@example.com");
    expect(replacement.slot).toBe(0);
  });
  it("does not simulate a payment after the event has started", async () => {
    const e = await repo.create(input);
    const g = await repo.reserve(e.id, "Alice", "alice@example.com");
    const saved = JSON.parse(data.get("sharematch-demo-v1")!);
    saved.events[0].event_date = "2000-01-01T00:00:00Z";
    data.set("sharematch-demo-v1", JSON.stringify(saved));
    await expect(repo.simulatePayment(g.token)).rejects.toThrow("started");
  });
  it("never reveals a guest by a different token", async () => {
    await expect(repo.guest("not-a-token")).rejects.toThrow();
  });
});
