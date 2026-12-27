# ShareMatch

An event organiser for football, padel, dinners and other shared plans. Create an event, divide the bill, share a WhatsApp/email invitation, and see each guest's payment status.

## Run it locally

Requires Node 22+ and npm.

```sh
npm install
npm run dev
```

Open the Local URL printed by Vite (normally http://localhost:5173). The app starts in **Demo workspace** mode without any accounts or environment variables. Example events and simulated payments are saved in this browser. You can create events, share invitations, join as a guest and explicitly simulate a payment. No card details or real payments are involved.

Demo preview links are short and work only in the same browser where the event was created. WhatsApp and email sharing are disabled in demo mode and on local/private addresses, because those links are not usable invitations for friends. Guest registrations/payments in demo mode **do not sync between browsers**. Once the shared workspace is configured and deployed to a public HTTPS address, invitations use a short event URL and sharing becomes available. Previously generated demo links containing an event snapshot remain supported for backwards compatibility. Settings → Reset demo data restores the examples and replaces locally created demo data.

## Connect a shared test workspace

1. Create a Supabase project. Run `supabase/schema.sql` once in its SQL editor against a fresh project. The schema has organiser ownership policies, immutable event prices, public invitation RPCs and atomic guest reservations. The tests run the actual SQL in PGlite with Supabase-compatible auth roles.
2. Copy `.env.example` to `.env`, and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project's URL and publishable/anon key. Never put a service-role key in either VITE variable. Set the server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` too.
3. In Supabase Authentication → URL Configuration, set the site URL and add your local/deployed origins to allowed redirect URLs. Enable email sign-in. Organisers sign in through an email magic link; guests need no account.
4. Create a Stripe sandbox/test account. Set the server-only `STRIPE_SECRET_KEY` to an `sk_test_…` key. Live keys and live webhook events are rejected.
5. Set `SITE_URL` to your exact deployed origin (for example `https://your-site.netlify.app`). Register `https://your-site.netlify.app/.netlify/functions/stripe-webhook` as a Stripe **test** webhook endpoint for `checkout.session.completed` and `checkout.session.expired`. Set `STRIPE_WEBHOOK_SECRET` to its `whsec_…` signing secret.
6. Restart/rebuild the app after configuring VITE variables. Partial frontend configuration shows an error rather than silently using demo data. Demo and shared workspace data are separate.

Guests enter their details on ShareMatch and are redirected to Stripe-hosted test checkout. They return to ShareMatch afterwards. A return URL alone never marks a share paid: only the signed webhook can confirm a matching session, amount and currency. The guest status screen polls every three seconds while waiting. Card-only payments keep the confirmation flow synchronous; delayed payment methods are excluded.

Reservations are limited to 35 minutes. New shared-workspace reservations close 35 minutes before the event starts; test checkout closes 31 minutes before the start because Stripe requires a minimum 30-minute checkout window. Checkout expiry never extends beyond the event start. Valid pre-start payments can still be confirmed by delayed webhooks. Attached checkout sessions hold their place until Stripe confirms payment or sends an expiry webhook, preventing a delayed confirmation from overbooking the event. Webhook retries are idempotent. Make sure the expiry webhook is configured so abandoned checkouts release places.

Guest reservation tokens are private bearer links: anyone with one can view that reservation. Shared invitation URLs contain no guest contact details. A duplicate email in the shared workspace is rejected without returning the existing token; the original browser reuses its saved reservation. Cross-device reservation recovery is outside this first version.

### Stripe test run

Use Netlify Dev (`npx netlify dev`) for local shared-mode testing; Vite alone does not serve Netlify Functions. Set `SITE_URL=http://localhost:8888`, and forward Stripe CLI test events:

```sh
stripe listen --events checkout.session.completed,checkout.session.expired --forward-to localhost:8888/.netlify/functions/stripe-webhook
```

Use the signing secret printed by that listener for the local webhook variable. Create an event after organiser sign-in, copy its invitation into a private browser window, register and use Stripe's test card `4242 4242 4242 4242`, any future expiry and any CVC. Confirm both guest and organiser views show a confirmed **test** payment. Re-send the same webhook event and confirm no duplicate payment. Cancelling checkout must leave the reservation unpaid.

## Deploy to Netlify

The repository includes `netlify.toml` for Vite and the two TypeScript functions. Build command: `npm run build`; publish directory: `dist`.

1. Connect this folder's Git repository to a new Netlify site, or use `npx netlify deploy --build --prod` from this folder after signing in with `npx netlify login`.
2. To publish a demo, leave all service variables absent. To publish the shared test app, add all variables listed in `.env.example` in Netlify's environment settings before building. Never commit `.env`.
3. Set the final `SITE_URL`, Supabase allowed redirects and Stripe webhook URL to match the chosen Netlify hostname, then redeploy.
4. Test the deployed invitation in a separate browser before sending it to friends.

WhatsApp/email actions prepare messages for the organiser to send. This version does not automatically message contacts or send bulk reminders. It does not process live charges, pay out to multiple organisers, handle refunds or edit published pricing.

## Checks

```sh
npm test
npm run build
```

Tests cover exact splitting, input validation, duplicate guests, capacity, expired reservations, database ownership, restricted service RPCs, payment amount matching, webhook signatures and the organiser/guest UI flows. Database tests use real Postgres SQL in PGlite; they do not replace validation against a configured Supabase project. Stripe boundary tests exercise the app with a fake external service and real SDK signature verification; a real Stripe/Supabase end-to-end run requires the accounts above.
