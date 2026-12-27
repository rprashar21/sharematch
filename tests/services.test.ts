import { it, expect, vi, afterEach } from "vitest";
import { paymentServices } from "../server/services";
afterEach(() => vi.unstubAllEnvs());
it("will not create checkout services without a webhook signing secret", () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_example");
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "example");
  vi.stubEnv("SITE_URL", "https://sharematch.test");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  expect(() => paymentServices()).toThrow("not configured");
});
