import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Razorpay helpers: signature checks (computed here with the same HMAC the
 * docs describe) and order creation against a mocked fetch and database.
 */

const KEY_SECRET = "test_key_secret";
const WEBHOOK_SECRET = "test_webhook_secret";

const insert = vi.fn<(row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>>(
  async () => ({ error: null }),
);

vi.mock("@/lib/env", () => ({
  env: {
    RAZORPAY_KEY_ID: "rzp_test_key",
    RAZORPAY_KEY_SECRET: KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    RAZORPAY_API_BASE: undefined as string | undefined,
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ insert }) }),
}));
// Not the starting fee, so a fee written into the code would be noticed.
vi.mock("@/lib/payments", () => ({ getPaymentSettings: async () => ({ enabled: true, feePaise: 29900 }) }));

const hmac = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("hex");

describe("verifyCheckoutSignature", () => {
  it("accepts HMAC-SHA256(order_id|payment_id) with the key secret", async () => {
    const { verifyCheckoutSignature } = await import("@/lib/razorpay");
    const signature = hmac("order_1|pay_1", KEY_SECRET);
    expect(verifyCheckoutSignature("order_1", "pay_1", signature)).toBe(true);
  });

  it("rejects a tampered order id, payment id or signature", async () => {
    const { verifyCheckoutSignature } = await import("@/lib/razorpay");
    const signature = hmac("order_1|pay_1", KEY_SECRET);
    expect(verifyCheckoutSignature("order_2", "pay_1", signature)).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_2", signature)).toBe(false);
    const flipped = signature.slice(0, -1) + (signature.endsWith("0") ? "1" : "0");
    expect(verifyCheckoutSignature("order_1", "pay_1", flipped)).toBe(false);
  });

  it("rejects a signature made with another secret, a wrong length, or nothing", async () => {
    const { verifyCheckoutSignature } = await import("@/lib/razorpay");
    expect(verifyCheckoutSignature("order_1", "pay_1", hmac("order_1|pay_1", "other"))).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", "abc")).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", "")).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", undefined as unknown as string)).toBe(false);
  });

  it("does not accept a webhook signature (different secret)", async () => {
    const { verifyCheckoutSignature } = await import("@/lib/razorpay");
    expect(verifyCheckoutSignature("order_1", "pay_1", hmac("order_1|pay_1", WEBHOOK_SECRET))).toBe(false);
  });
});

describe("verifyWebhookSignature", () => {
  const body = JSON.stringify({ event: "payment.captured", payload: {} });

  it("accepts HMAC-SHA256(raw body) with the webhook secret", async () => {
    const { verifyWebhookSignature } = await import("@/lib/razorpay");
    expect(verifyWebhookSignature(body, hmac(body, WEBHOOK_SECRET))).toBe(true);
  });

  it("rejects a tampered body, a wrong secret, or a malformed signature", async () => {
    const { verifyWebhookSignature } = await import("@/lib/razorpay");
    const signature = hmac(body, WEBHOOK_SECRET);
    expect(verifyWebhookSignature(`${body} `, signature)).toBe(false);
    expect(verifyWebhookSignature(body, hmac(body, KEY_SECRET))).toBe(false);
    expect(verifyWebhookSignature(body, signature.slice(1))).toBe(false);
    expect(verifyWebhookSignature(body, "")).toBe(false);
  });
});

describe("createOrder", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    insert.mockClear();
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ id: "order_abc", amount: 29900, currency: "INR" }), { status: 200 }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("creates an INR order for the admin's fee with the purchase id as receipt, then stores a 'created' purchase", async () => {
    const { createOrder } = await import("@/lib/razorpay");
    const result = await createOrder("user-1");

    expect(result).toEqual({ orderId: "order_abc", amountPaise: 29900, keyId: "rzp_test_key" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(`Basic ${Buffer.from(`rzp_test_key:${KEY_SECRET}`).toString("base64")}`);
    const sent = JSON.parse(String(init?.body));
    expect(sent).toMatchObject({ amount: 29900, currency: "INR", notes: { user_id: "user-1" } });

    expect(insert).toHaveBeenCalledOnce();
    const row = insert.mock.calls[0][0];
    expect(row).toMatchObject({
      user_id: "user-1",
      razorpay_order_id: "order_abc",
      amount_paise: 29900,
      status: "created",
    });
    expect(row.id).toBe(sent.receipt);
  });

  it("throws, and stores nothing, when Razorpay rejects the request", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 401 }));
    const { createOrder } = await import("@/lib/razorpay");
    await expect(createOrder("user-1")).rejects.toThrow(/401/);
    expect(insert).not.toHaveBeenCalled();
  });

  it("throws when the purchase row cannot be stored", async () => {
    insert.mockResolvedValueOnce({ error: { message: "boom" } });
    const { createOrder } = await import("@/lib/razorpay");
    await expect(createOrder("user-1")).rejects.toThrow(/boom/);
  });
});
