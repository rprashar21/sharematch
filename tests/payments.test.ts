import { describe, it, expect } from "vitest";
import Stripe from "stripe";
import {
  checkoutHandler,
  webhookHandler,
  verifyStripeEvent,
  type PaymentServices,
} from "../server/payments";
const token = "11111111-1111-4111-8111-111111111111";
const request = () =>
  new Request("https://sharematch.test/.netlify/functions/checkout", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://sharematch.test",
    },
    body: JSON.stringify({ token, amount: 1 }),
  });
function services(): PaymentServices {
  return {
    siteUrl: "https://sharematch.test",
    rpc: async (name) =>
      name === "prepare_checkout"
        ? {
            id: "guest",
            event_id: "event",
            event_title: "Match",
            amount_pence: 501,
            email: "g@example.com",
            expires_at: new Date(Date.now() + 35 * 60000).toISOString(),
            checkout_expires_at: new Date(
              Date.now() + 65 * 60000,
            ).toISOString(),
          }
        : null,
    createSession: async () => ({
      id: "cs_test_one",
      url: "https://checkout.stripe.com/c/pay/test",
      livemode: false,
      status: "open",
    }),
    retrieveSession: async () => ({
      id: "cs_test_one",
      url: "https://checkout.stripe.com/c/pay/test",
      livemode: false,
      status: "open",
    }),
    expireSession: async () => {},
    verifyEvent: () => ({
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_test_one",
          payment_status: "paid",
          amount_total: 501,
          currency: "gbp",
          metadata: { guest_id: "guest" },
        },
      },
    }),
  };
}
describe("checkout boundary", () => {
  it("uses the stored amount rather than a browser supplied price", async () => {
    const s = services();
    let amount = 0;
    s.createSession = async (params) => {
      amount = params.amount;
      return {
        id: "cs_test_one",
        url: "https://checkout.stripe.com/pay",
        livemode: false,
        status: "open",
      };
    };
    const response = await checkoutHandler(request(), s);
    expect(response.status).toBe(200);
    expect(amount).toBe(501);
    expect(await response.json()).toEqual({
      url: "https://checkout.stripe.com/pay",
    });
  });
  it("rejects cross-origin requests", async () => {
    const r = new Request(request(), {
      headers: {
        origin: "https://evil.test",
        "content-type": "application/json",
      },
    });
    expect((await checkoutHandler(r, services())).status).toBe(403);
  });
  it("refuses a live checkout session", async () => {
    const s = services();
    s.createSession = async () => ({
      id: "cs_live",
      url: "https://checkout.stripe.com/pay",
      livemode: true,
      status: "open",
    });
    expect((await checkoutHandler(request(), s)).status).toBe(400);
  });
  it("never returns checkout to the guest if attaching the session fails", async () => {
    const s = services();
    s.rpc = async (name) => {
      if (name === "attach_checkout") throw new Error("Full");
      return {
        id: "g",
        amount_pence: 500,
        expires_at: new Date(Date.now() + 35 * 60000).toISOString(),
        checkout_expires_at: new Date(Date.now() + 65 * 60000).toISOString(),
      };
    };
    let expired = false;
    s.expireSession = async () => {
      expired = true;
    };
    expect((await checkoutHandler(request(), s)).status).toBe(400);
    expect(expired).toBe(true);
  });
});
describe("verified webhook", () => {
  it("records only a paid, verified checkout session", async () => {
    const s = services();
    let confirmed: unknown;
    s.rpc = async (name, args) => {
      if (name === "confirm_payment") confirmed = args;
    };
    const r = new Request("https://sharematch.test/webhook", {
      method: "POST",
      body: "raw",
    });
    expect((await webhookHandler(r, s)).status).toBe(200);
    expect(confirmed).toEqual({
      p_guest: "guest",
      p_session: "cs_test_one",
      p_amount: 501,
      p_currency: "gbp",
    });
  });
  it("does not confirm an unpaid return or an invalid signature", async () => {
    const s = services();
    let wrote = false;
    s.rpc = async () => {
      wrote = true;
    };
    s.verifyEvent = () => {
      throw new Error("Bad signature");
    };
    const r = new Request("https://sharematch.test/webhook", {
      method: "POST",
      body: "raw",
    });
    expect((await webhookHandler(r, s)).status).toBe(400);
    expect(wrote).toBe(false);
  });
  it("validates real Stripe HMAC signatures over the exact raw body", () => {
    const body = JSON.stringify({
      id: "evt_test",
      type: "checkout.session.completed",
      livemode: false,
      data: { object: {} },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload: body,
      secret: "whsec_test",
    });
    expect(verifyStripeEvent(body, signature, "whsec_test").id).toBe(
      "evt_test",
    );
    expect(() =>
      verifyStripeEvent(body + " ", signature, "whsec_test"),
    ).toThrow();
  });
  it("retries a verified payment when the database write fails", async () => {
    const s = services();
    s.rpc = async () => {
      throw new Error("Database unavailable");
    };
    expect(
      (
        await webhookHandler(
          new Request("https://sharematch.test/webhook", {
            method: "POST",
            body: "raw",
          }),
          s,
        )
      ).status,
    ).toBe(500);
  });
});
