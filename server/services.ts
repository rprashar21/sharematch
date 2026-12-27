import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { verifyStripeEvent, type PaymentServices } from "./payments";
export function paymentServices(): PaymentServices {
  const secret = process.env.STRIPE_SECRET_KEY,
    url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY,
    siteUrl = process.env.SITE_URL?.replace(/\/$/, "");
  if (
    !process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_") ||
    !secret?.startsWith("sk_test_") ||
    !url ||
    !key ||
    !siteUrl
  )
    throw new Error(
      "Stripe test payments are not configured. Ask the organiser to finish payment setup.",
    );
  const origin = new URL(siteUrl);
  if (
    origin.protocol !== "https:" &&
    !(
      origin.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(origin.hostname)
    )
  )
    throw new Error("SITE_URL must use HTTPS.");
  const stripe = new Stripe(secret),
    db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  return {
    siteUrl,
    rpc: async (name, args) => {
      const { data, error } = await db.rpc(name, args);
      if (error) throw new Error(error.message);
      return data;
    },
    createSession: async (p) =>
      stripe.checkout.sessions.create(
        {
          mode: "payment",
          payment_method_types: ["card"],
          customer_email: p.email,
          metadata: { guest_id: p.guestId },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "gbp",
                unit_amount: p.amount,
                product_data: { name: `Your share · ${p.title}` },
              },
            },
          ],
          expires_at: p.expires,
          success_url: p.successUrl,
          cancel_url: p.cancelUrl,
        },
        { idempotencyKey: p.key },
      ),
    retrieveSession: (id) => stripe.checkout.sessions.retrieve(id),
    expireSession: (id) => stripe.checkout.sessions.expire(id),
    verifyEvent: (body, signature) => {
      const webhook = process.env.STRIPE_WEBHOOK_SECRET;
      if (!webhook) throw new Error("Missing webhook configuration.");
      return verifyStripeEvent(body, signature, webhook);
    },
  };
}
