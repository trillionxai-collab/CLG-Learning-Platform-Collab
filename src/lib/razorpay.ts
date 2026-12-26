import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { getPaymentSettings } from "@/lib/payments";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Razorpay, server side: creating the platform-fee order and checking the
 * two signatures (the browser's after payment, and the webhook's). Orders go
 * through the REST API with plain fetch; card details never reach us because
 * the browser pays through Razorpay Standard Checkout.
 */

const DEFAULT_API_BASE = "https://api.razorpay.com/v1";

function hmacHex(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("hex");
}

/** Constant-time comparison; false (not a throw) when the lengths differ. */
function matches(expected: string, actual: unknown): boolean {
  if (typeof actual !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The signature Checkout hands the browser: HMAC-SHA256(order_id|payment_id) with the key secret. */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
  return matches(hmacHex(`${orderId}|${paymentId}`, env.RAZORPAY_KEY_SECRET), signature);
}

/** The `X-Razorpay-Signature` header: HMAC-SHA256 of the raw body with the webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  return matches(hmacHex(rawBody, env.RAZORPAY_WEBHOOK_SECRET), signature);
}

/**
 * Creates a Razorpay order for the platform fee as it is at this moment and
 * stores the matching `purchases` row (`status = 'created'`). The row's id is the order's receipt.
 */
export async function createOrder(
  userId: string,
): Promise<{ orderId: string; amountPaise: number; keyId: string }> {
  const { feePaise } = await getPaymentSettings();
  const purchaseId = randomUUID();
  const base = env.RAZORPAY_API_BASE ?? DEFAULT_API_BASE;
  const credentials = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");

  const res = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: feePaise,
      currency: "INR",
      receipt: purchaseId,
      notes: { user_id: userId },
    }),
  });
  if (!res.ok) throw new Error(`Razorpay order failed: HTTP ${res.status}`);
  const order = (await res.json()) as { id?: unknown };
  if (typeof order.id !== "string" || !order.id) throw new Error("Razorpay order failed: no order id");

  const { error } = await createAdminClient().from("purchases").insert({
    id: purchaseId,
    user_id: userId,
    razorpay_order_id: order.id,
    amount_paise: feePaise,
    status: "created",
  });
  if (error) throw new Error(`Could not store purchase: ${error.message}`);

  return { orderId: order.id, amountPaise: feePaise, keyId: env.RAZORPAY_KEY_ID };
}

/**
 * Records a captured payment through `mark_purchase_paid` (one transaction,
 * idempotent). Returns 'paid', 'duplicate', 'already_recorded' or
 * 'unknown_order'; throws on a database error so the caller can fail and be retried.
 */
export async function markPurchasePaid(
  orderId: string,
  paymentId: string,
  method: string | null,
): Promise<string> {
  const { data, error } = await createAdminClient().rpc("mark_purchase_paid", {
    order_id: orderId,
    payment_id: paymentId,
    // The function accepts null; the generated type marks every argument required.
    method: method as string,
  });
  if (error) throw new Error(`Could not record payment: ${error.message}`);
  return data;
}
