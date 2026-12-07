"use server";

import { redirect } from "next/navigation";
import { getUserAccess } from "@/lib/access";
import { createOrder, markPurchasePaid, verifyCheckoutSignature } from "@/lib/razorpay";
import { recordProgressFor, type RecordProgressResult } from "@/lib/progress-store";
import { createAdminClient } from "@/lib/supabase/admin";

const RESOURCE_URL_SECONDS = 5 * 60;

/**
 * Reports where the player is. The user id and access come from the verified
 * session, never from the client; the rules live in `recordProgressFor`.
 */
export async function recordProgress(input: {
  lessonId: string;
  positionSeconds: number;
}): Promise<RecordProgressResult> {
  const viewer = await getUserAccess();
  return recordProgressFor(viewer, {
    lessonId: input.lessonId,
    positionSeconds: input.positionSeconds,
  });
}

/**
 * A 5-minute signed URL for a resource file. Resources are in a private
 * bucket, so this is the only way a learner reaches one: it needs platform
 * access, and the resource (and its course, if any) must be published.
 */
export async function getResourceUrl(resourceId: string): Promise<string> {
  const { hasAccess } = await getUserAccess();
  if (!hasAccess) throw new Error("Platform access required");

  const db = createAdminClient();
  const { data: resource, error } = await db
    .from("resources")
    .select("file_path, status, courses(status)")
    .eq("id", resourceId)
    .maybeSingle();
  if (error) throw new Error(`Could not load resource: ${error.message}`);
  if (!resource || resource.status !== "published") throw new Error("Resource not found");
  if (resource.courses && resource.courses.status !== "published") throw new Error("Resource not found");

  const { data, error: signError } = await db.storage
    .from("resources")
    .createSignedUrl(resource.file_path, RESOURCE_URL_SECONDS);
  if (signError || !data) throw new Error("Could not open resource");
  return data.signedUrl;
}

/**
 * Starts the platform-fee payment: a Razorpay order for the signed-in user.
 * Someone who already has access goes to My Courses instead.
 */
export async function startCheckout() {
  const { userId, hasAccess } = await getUserAccess();
  if (hasAccess) redirect("/my-courses");
  return createOrder(userId);
}

/**
 * Called by the browser after Razorpay Checkout succeeds. The order must be
 * one of this user's own; the signature is checked against OUR stored order
 * id, not the browser's. The webhook may record the same payment first, which
 * `mark_purchase_paid` treats as already done.
 */
export async function confirmCheckout(input: { orderId: string; paymentId: string; signature: string }) {
  const { userId } = await getUserAccess();
  const { orderId, paymentId, signature } = input;
  if (typeof orderId !== "string" || typeof paymentId !== "string" || typeof signature !== "string") {
    throw new Error("Invalid payment details");
  }

  const { data: purchase, error } = await createAdminClient()
    .from("purchases")
    .select("razorpay_order_id")
    .eq("user_id", userId)
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(`Could not load order: ${error.message}`);
  if (!purchase) throw new Error("Order not found");

  if (!verifyCheckoutSignature(purchase.razorpay_order_id, paymentId, signature)) {
    throw new Error("Payment signature mismatch");
  }
  await markPurchasePaid(purchase.razorpay_order_id, paymentId, null);
  redirect("/checkout/success");
}
