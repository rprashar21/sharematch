import { webhookHandler } from "../../server/payments";
import { paymentServices } from "../../server/services";
export default async function (request: Request) {
  try {
    return await webhookHandler(request, paymentServices());
  } catch {
    return Response.json(
      { error: "Webhook is not configured." },
      { status: 503 },
    );
  }
}
