import Stripe from "stripe";
export type CheckoutSession = {
  id: string;
  url: string | null;
  livemode: boolean;
  status: string | null;
};
type PaymentEvent = {
  id?: string;
  type: string;
  livemode: boolean;
  data: {
    object: {
      id: string;
      payment_status?: string;
      amount_total?: number | null;
      currency?: string | null;
      metadata?: { guest_id?: string } | null;
    };
  };
};
export type PaymentServices = {
  siteUrl: string;
  rpc: (name: string, args: Record<string, unknown>) => Promise<any>;
  createSession: (params: {
    guestId: string;
    amount: number;
    email: string;
    title: string;
    expires: number;
    successUrl: string;
    cancelUrl: string;
    key: string;
  }) => Promise<CheckoutSession>;
  retrieveSession: (id: string) => Promise<CheckoutSession>;
  expireSession: (id: string) => Promise<unknown>;
  verifyEvent: (body: string, signature: string) => PaymentEvent;
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function checkoutHandler(request: Request, s: PaymentServices) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  if (request.headers.get("origin") !== new URL(s.siteUrl).origin)
    return json({ error: "Open checkout from the event website." }, 403);
  try {
    const raw = await request.text();
    if (raw.length > 2000) throw new Error("Request too large.");
    const { token } = JSON.parse(raw);
    if (typeof token !== "string" || !uuid.test(token))
      throw new Error("Invalid reservation.");
    const g = await s.rpc("prepare_checkout", { p_token: token });
    let session: CheckoutSession;
    if (g.checkout_session_id)
      session = await s.retrieveSession(g.checkout_session_id);
    else {
      session = await s.createSession({
        guestId: g.id,
        amount: g.amount_pence,
        email: g.email,
        title: g.event_title,
        expires: Math.floor(new Date(g.checkout_expires_at).getTime() / 1000),
        successUrl: `${s.siteUrl}/?payment=${token}`,
        cancelUrl: `${s.siteUrl}/?payment=${token}&cancelled=1`,
        key: `sharematch-${g.id}`,
      });
      if (session.livemode) {
        await s.expireSession(session.id);
        throw new Error("Only test payments are enabled.");
      }
      try {
        await s.rpc("attach_checkout", {
          p_token: token,
          p_session: session.id,
        });
      } catch (error) {
        await s.expireSession(session.id);
        throw error;
      }
    }
    if (session.livemode || session.status !== "open" || !session.url)
      throw new Error(
        "This checkout has finished or expired. Reopen your reservation to check its status.",
      );
    return json({ url: session.url });
  } catch (error) {
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Checkout could not be opened.",
      },
      400,
    );
  }
}
export function verifyStripeEvent(
  body: string,
  signature: string,
  secret: string,
): PaymentEvent {
  return Stripe.webhooks.constructEvent(
    body,
    signature,
    secret,
  ) as unknown as PaymentEvent;
}
export async function webhookHandler(request: Request, s: PaymentServices) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let event: PaymentEvent;
  try {
    const raw = await request.text();
    if (raw.length > 1000000) throw new Error();
    event = s.verifyEvent(raw, request.headers.get("stripe-signature") || "");
    if (event.livemode) throw new Error();
  } catch {
    return json({ error: "Invalid test webhook signature." }, 400);
  }
  try {
    const session = event.data.object;
    if (
      event.type === "checkout.session.completed" &&
      session.payment_status === "paid"
    ) {
      if (!session.metadata?.guest_id)
        throw new Error("Missing guest metadata.");
      await s.rpc("confirm_payment", {
        p_guest: session.metadata.guest_id,
        p_session: session.id,
        p_amount: session.amount_total,
        p_currency: session.currency,
      });
    } else if (event.type === "checkout.session.expired")
      await s.rpc("expire_checkout", { p_session: session.id });
    return json({ received: true });
  } catch {
    return json(
      { error: "Payment confirmation not saved. Retry this event." },
      500,
    );
  }
}
