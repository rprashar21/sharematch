import { describe, it, expect } from "vitest";
import {
  splitShares,
  validateEvent,
  publicEvent,
  encodeInvite,
  decodeInvite,
} from "../src/domain";
const input = {
  title: "Friday football",
  sport: "Football",
  location: "Powerleague",
  date: "2099-11-20T19:00",
  total: "100.01",
  capacity: "3",
  description: "Bring boots",
};
describe("event rules", () => {
  it("allocates all pennies exactly, including the remainder", () =>
    expect(splitShares(10001, 3)).toEqual([3334, 3334, 3333]));
  it.each([
    [0, 10],
    [100, 0],
    [2, 3],
    [1.5, 2],
    [100, 1.5],
  ])("rejects invalid split %s/%s", (a, b) =>
    expect(() => splitShares(a, b)).toThrow(),
  );
  it("converts a pounds input to pennies without floating point errors", () =>
    expect(validateEvent(input).total_pence).toBe(10001));
  it.each([
    { total: "0" },
    { total: "1.234" },
    { total: "NaN" },
    { capacity: "0" },
    { capacity: "2.5" },
    { title: "   " },
    { date: "2000-01-01T12:00" },
    { date: "invalid" },
  ])("rejects an invalid event %s", (patch) =>
    expect(() => validateEvent({ ...input, ...patch })).toThrow(),
  );
  it("only puts public event information in demo invitation links", () => {
    const e = {
      ...validateEvent(input),
      id: "event",
      owner_id: "owner-secret",
      created_at: "now",
      guests: [{ email: "private@example.com", token: "private-token" }],
    };
    const pub = publicEvent(e);
    expect(pub).not.toHaveProperty("owner_id");
    expect(pub).not.toHaveProperty("guests");
    const encoded = encodeInvite(e);
    const decoded = decodeInvite(encoded);
    expect(decoded.title).toBe("Friday football");
    expect(JSON.stringify(decoded)).not.toContain("private");
  });
  it("rejects malformed invitation data", () =>
    expect(() => decodeInvite("invalid")).toThrow());
});
