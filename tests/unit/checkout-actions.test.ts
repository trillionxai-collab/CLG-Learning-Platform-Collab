import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * startCheckout / confirmCheckout take the user from the session and check
 * the signature against OUR stored order id, never the browser's.
 */

const KEY_SECRET = "test_key_secret";
const sign = (orderId: string, paymentId: string) =>
  createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");

let access: { userId: string; hasAccess: boolean };
let stored: { razorpay_order_id: string } | null;
const lookups: Array<[string, string]> = [];
const createOrder = vi.fn(async (userId: string) => ({ orderId: `order_for_${userId}`, amountPaise: 19900, keyId: "k" }));
const markPurchasePaid = vi.fn(async () => "paid");

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("@/lib/access", () => ({ getUserAccess: async () => access }));
vi.mock("@/lib/progress-store", () => ({ recordProgressFor: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: "w", RAZORPAY_KEY_ID: "k" } }));
vi.mock("@/lib/razorpay", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/razorpay")>()),
  createOrder,
  markPurchasePaid,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const b = {
        select: () => b,
        eq: (column: string, value: string) => {
          lookups.push([column, value]);
          return b;
        },
        maybeSingle: async () => ({ data: stored, error: null }),
      };
      return b;
    },
  }),
}));

beforeEach(() => {
  access = { userId: "user-from-session", hasAccess: false };
  stored = { razorpay_order_id: "order_1" };
  lookups.length = 0;
  createOrder.mockClear();
  markPurchasePaid.mockClear();
});

describe("startCheckout", () => {
  it("redirects a learner who already has access, without creating an order", async () => {
    access.hasAccess = true;
    const { startCheckout } = await import("@/app/(learner)/actions");
    await expect(startCheckout()).rejects.toThrow("REDIRECT:/my-courses");
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("creates an order for the session's user", async () => {
    const { startCheckout } = await import("@/app/(learner)/actions");
    await expect(startCheckout()).resolves.toMatchObject({ orderId: "order_for_user-from-session" });
  });
});

describe("confirmCheckout", () => {
  it("verifies the signature, records the payment and redirects to the confirmation", async () => {
    const { confirmCheckout } = await import("@/app/(learner)/actions");
    await expect(
      confirmCheckout({ orderId: "order_1", paymentId: "pay_1", signature: sign("order_1", "pay_1") }),
    ).rejects.toThrow("REDIRECT:/checkout/success");
    expect(markPurchasePaid).toHaveBeenCalledWith("order_1", "pay_1", null);
    expect(lookups).toContainEqual(["user_id", "user-from-session"]);
    expect(lookups).toContainEqual(["razorpay_order_id", "order_1"]);
  });

  it("rejects a bad signature without recording anything", async () => {
    const { confirmCheckout } = await import("@/app/(learner)/actions");
    await expect(
      confirmCheckout({ orderId: "order_1", paymentId: "pay_1", signature: sign("order_1", "pay_other") }),
    ).rejects.toThrow(/signature/i);
    expect(markPurchasePaid).not.toHaveBeenCalled();
  });

  it("rejects an order that is not this user's", async () => {
    stored = null;
    const { confirmCheckout } = await import("@/app/(learner)/actions");
    await expect(
      confirmCheckout({ orderId: "order_x", paymentId: "pay_1", signature: sign("order_x", "pay_1") }),
    ).rejects.toThrow(/order/i);
    expect(markPurchasePaid).not.toHaveBeenCalled();
  });

  it("rejects malformed input from the client", async () => {
    const { confirmCheckout } = await import("@/app/(learner)/actions");
    await expect(
      confirmCheckout({ orderId: 1, paymentId: null, signature: undefined } as never),
    ).rejects.toThrow();
    expect(markPurchasePaid).not.toHaveBeenCalled();
  });
});
