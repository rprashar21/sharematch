// @vitest-environment jsdom
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { it, expect, afterEach, vi } from "vitest";
import ShareEvent from "../src/components/ShareEvent";
const event = {
  id: "20477c6b-89b9-4bc4-8b2d-0c5db25b9dfb",
  title: "Footie",
  sport: "Football",
  location: "Powerleague",
  event_date: "2099-11-14T10:55:00Z",
  total_pence: 10000,
  capacity: 10,
  description: "Bring boots",
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("uses a short same-browser preview URL and prevents sending localhost invitations", () => {
  vi.stubGlobal("location", new URL("http://localhost:5173"));
  render(<ShareEvent event={event} demo onClose={() => {}} />);
  const url = screen.getByRole("textbox") as HTMLInputElement;
  expect(url.value).toBe(
    "http://localhost:5173/?event=20477c6b-89b9-4bc4-8b2d-0c5db25b9dfb",
  );
  expect(screen.queryByRole("link", { name: "Share on WhatsApp" })).toBeNull();
  expect(
    (
      screen.getByRole("button", {
        name: "Share on WhatsApp",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(screen.getByText(/friends cannot open/i)).toBeTruthy();
});
it("does not offer external sharing from a publicly hosted browser-only demo", () => {
  vi.stubGlobal("location", new URL("https://sharematch.example"));
  render(<ShareEvent event={event} demo onClose={() => {}} />);
  expect(screen.queryByRole("link", { name: "Invite by email" })).toBeNull();
  expect(screen.getByText(/same browser/i)).toBeTruthy();
});
it("enables concise WhatsApp invitations only for a public shared workspace", () => {
  vi.stubGlobal("location", new URL("https://sharematch.example"));
  render(<ShareEvent event={event} demo={false} onClose={() => {}} />);
  const href = screen
    .getByRole("link", { name: "Share on WhatsApp" })
    .getAttribute("href")!;
  const message = new URL(href).searchParams.get("text")!;
  expect(message).toContain(
    "https://sharematch.example/?event=20477c6b-89b9-4bc4-8b2d-0c5db25b9dfb",
  );
  expect(message).not.toContain("&demo=");
  expect(message).toContain("£10.00");
});
it.each([
  "http://127.0.0.1:5173",
  "http://192.168.1.165:5173",
  "https://localhost",
  "http://[::1]:5173",
])(
  "blocks private or insecure destinations even with a shared database: %s",
  (origin) => {
    vi.stubGlobal("location", new URL(origin));
    render(<ShareEvent event={event} demo={false} onClose={() => {}} />);
    expect(
      screen.queryByRole("link", { name: "Share on WhatsApp" }),
    ).toBeNull();
  },
);
