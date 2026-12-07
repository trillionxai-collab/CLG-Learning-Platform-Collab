import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createTestUser, deleteUsersByEmail } from "../helpers/db";

/**
 * `mark_purchase_paid` against the local Supabase stack (service role).
 * Needs `supabase start` and .env.local, like the e2e tests.
 */

process.loadEnvFile(".env.local");

const db = adminClient();
const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
let counter = 0;
let userId: string;
let email: string;

async function newOrder(forUser = userId): Promise<string> {
  const orderId = `order_unit_${stamp}_${counter++}`;
  const { error } = await db
    .from("purchases")
    .insert({ user_id: forUser, razorpay_order_id: orderId, amount_paise: 19900 });
  if (error) throw error;
  return orderId;
}

async function markPaid(orderId: string, paymentId = `pay_${orderId}`, method: string | null = "upi") {
  const { data, error } = await db.rpc("mark_purchase_paid", {
    order_id: orderId,
    payment_id: paymentId,
    method: method as string,
  });
  if (error) throw error;
  return data;
}

async function purchases() {
  const { data, error } = await db.from("purchases").select("*").eq("user_id", userId);
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  const user = await createTestUser();
  userId = user.id;
  email = user.email;
});

afterAll(async () => {
  await db.from("purchases").delete().eq("user_id", userId);
  await deleteUsersByEmail([email]);
});

describe("mark_purchase_paid", () => {
  it("marks a created order paid with payment id, method, time and receipt number", async () => {
    const orderId = await newOrder();
    expect(await markPaid(orderId, "pay_first", "upi")).toBe("paid");

    const row = (await purchases()).find((p) => p.razorpay_order_id === orderId);
    expect(row).toMatchObject({ status: "paid", razorpay_payment_id: "pay_first", method: "upi" });
    expect(row?.paid_at).not.toBeNull();
    expect(row?.receipt_no).toMatch(/^CL-\d{4}-\d{6}$/);
  });

  it("is idempotent: the same order twice gives 'paid' then 'already_recorded', one paid row", async () => {
    const { id } = await createTestUser();
    const orderId = await newOrder(id);
    try {
      expect(await markPaid(orderId)).toBe("paid");
      expect(await markPaid(orderId)).toBe("already_recorded");

      const { data } = await db.from("purchases").select("status, receipt_no").eq("user_id", id);
      expect(data?.filter((p) => p.status === "paid")).toHaveLength(1);
    } finally {
      await db.from("purchases").delete().eq("user_id", id);
      await db.auth.admin.deleteUser(id);
    }
  });

  it("returns 'unknown_order' for an order we never created", async () => {
    expect(await markPaid(`order_missing_${stamp}`)).toBe("unknown_order");
  });

  it("marks a second order of an already-paid user 'duplicate', leaving one paid row", async () => {
    // The first test left this user with a paid purchase.
    const second = await newOrder();
    expect(await markPaid(second, "pay_second")).toBe("duplicate");

    const rows = await purchases();
    expect(rows.filter((p) => p.status === "paid")).toHaveLength(1);
    const dup = rows.find((p) => p.razorpay_order_id === second);
    expect(dup).toMatchObject({ status: "duplicate", razorpay_payment_id: "pay_second" });
    expect(dup?.paid_at).not.toBeNull();
    expect(dup?.receipt_no).toBeNull();

    // Replaying it is a no-op.
    expect(await markPaid(second, "pay_second")).toBe("already_recorded");
  });
});
