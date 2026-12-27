// @vitest-environment jsdom
import React from "react";
import {
  render,
  screen,
  waitFor,
  cleanup,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, it, expect } from "vitest";
import App from "../src/App";
import { DemoRepository } from "../src/demo";
beforeEach(() => {
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      clear: () => values.clear(),
      removeItem: (key: string) => values.delete(key),
    },
  });
  history.replaceState({}, "", "/");
});
afterEach(cleanup);
it("creates an event through the organiser form and lists it", async () => {
  const repo = new DemoRepository(window.localStorage, false);
  render(<App repository={repo} demo />);
  const user = userEvent.setup();
  await user.click(
    (
      await screen.findAllByRole("button", {
        name: "Create event",
      })
    )[0],
  );
  await user.type(screen.getByLabelText("Event name"), "Tuesday football");
  await user.type(screen.getByLabelText("Location"), "Local pitch");
  fireEvent.change(screen.getByLabelText("Date and time"), {
    target: { value: "2099-11-20T19:00" },
  });
  await user.clear(screen.getByLabelText("Total cost (£)"));
  await user.type(screen.getByLabelText("Total cost (£)"), "100");
  await user.click(
    screen.getByRole("button", { name: "Create event and invitation" }),
  );
  await waitFor(() =>
    expect(screen.getAllByText("Tuesday football").length).toBeGreaterThan(0),
  );
  expect((await repo.list())[0].total_pence).toBe(10000);
});
it("lets a guest reserve and explicitly simulate their payment", async () => {
  const repo = new DemoRepository(window.localStorage, false);
  const e = await repo.create({
    title: "Test match",
    sport: "Football",
    location: "Pitch",
    date: "2099-01-01T19:00",
    total: "100",
    capacity: "10",
    description: "",
  });
  history.replaceState({}, "", `/?event=${e.id}`);
  render(<App repository={repo} demo />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Your name"), "Alex");
  await user.type(screen.getByLabelText("Email address"), "alex@example.com");
  await user.click(
    screen.getByRole("button", { name: "Reserve and pay £10.00" }),
  );
  await user.click(
    await screen.findByRole("button", { name: "Simulate successful payment" }),
  );
  expect(await screen.findByText("Your place is confirmed")).toBeTruthy();
  expect((await repo.guests(e.id))[0].status).toBe("paid");
});
it("labels simulated payments and local-only storage clearly", async () => {
  render(<App repository={new DemoRepository(window.localStorage)} demo />);
  expect(await screen.findByText("Demo workspace")).toBeTruthy();
  expect(screen.getByText(/saved in this browser/i)).toBeTruthy();
});
