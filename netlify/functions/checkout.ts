import { checkoutHandler } from "../../server/payments";
import { paymentServices } from "../../server/services";
export default async function (request: Request) {
  try {
    return await checkoutHandler(request, paymentServices());
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Payments are not configured.",
      },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
