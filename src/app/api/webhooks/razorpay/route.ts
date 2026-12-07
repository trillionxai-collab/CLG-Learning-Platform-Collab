import { markPurchasePaid, verifyWebhookSignature } from "@/lib/razorpay";

/**
 * Razorpay webhook. Authenticated by signature, not session (the proxy
 * matcher skips /api/webhooks). Only `payment.captured` matters: it records
 * the payment even when the browser never came back to confirm it.
 *
 * Answers 400 to a bad signature and 200 to everything else we understand
 * (including duplicate and unknown orders) so Razorpay stops retrying. A
 * database failure throws, giving a 500 and a later retry. Refunds are not
 * handled.
 */
export async function POST(req: Request) {
  // The signature covers the exact bytes, so read the raw text before parsing.
  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(rawBody, signature)) {
    return new Response("Invalid signature", { status: 400 });
  }

  let event: {
    event?: unknown;
    payload?: { payment?: { entity?: { id?: unknown; order_id?: unknown; method?: unknown } } };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response("Ignored", { status: 200 });
  }
  if (event?.event !== "payment.captured") return new Response("Ignored", { status: 200 });

  const payment = event.payload?.payment?.entity;
  if (typeof payment?.order_id !== "string" || typeof payment.id !== "string") {
    return new Response("Ignored", { status: 200 });
  }
  const method = typeof payment.method === "string" ? payment.method : null;

  const result = await markPurchasePaid(payment.order_id, payment.id, method);
  return Response.json({ result });
}
