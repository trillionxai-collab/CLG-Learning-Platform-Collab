import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";

/**
 * Checkout. Razorpay's Checkout script is stubbed: its handler is called with
 * a payment signed here with the test key secret, and orders come from the
 * local mock Orders API (tests/e2e/razorpay-mock.mjs). Webhooks are posted
 * signed with the test webhook secret. Needs RAZORPAY_KEY_SECRET and
 * RAZORPAY_WEBHOOK_SECRET in .env.local, like the app.
 */

const hmac = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("hex");
const keySecret = () => process.env.RAZORPAY_KEY_SECRET ?? "";
const webhookSecret = () => process.env.RAZORPAY_WEBHOOK_SECRET ?? "";

/**
 * Replaces Razorpay's script. `new Razorpay(options).open()` asks the test to
 * sign a payment for `options.order_id`, then calls `options.handler`, unless
 * `captured` is false (the browser "closes" before confirming).
 */
async function stubRazorpay(page: Page, { confirm = true } = {}) {
  await page.exposeFunction("signPayment", (orderId: string, paymentId: string) =>
    hmac(`${orderId}|${paymentId}`, keySecret()),
  );
  await page.exposeFunction("recordPayment", (orderId: string) => {
    paid.push(orderId);
  });
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        window.Razorpay = function (options) {
          this.open = async function () {
            const paymentId = "pay_stub_" + Math.random().toString(36).slice(2, 10);
            await window.recordPayment(options.order_id);
            if (!${confirm}) return;
            options.handler({
              razorpay_order_id: options.order_id,
              razorpay_payment_id: paymentId,
              razorpay_signature: await window.signPayment(options.order_id, paymentId),
            });
          };
        };
      `,
    }),
  );
}

/** Order ids the stub was asked to pay, in this test. */
let paid: string[] = [];

function webhookBody(orderId: string, event = "payment.captured") {
  return JSON.stringify({
    event,
    payload: { payment: { entity: { id: `pay_hook_${orderId}`, order_id: orderId, method: "upi", status: "captured" } } },
  });
}

async function postWebhook(page: Page, body: string, signature = hmac(body, webhookSecret())) {
  return page.request.post("/api/webhooks/razorpay", {
    data: body,
    headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signature },
  });
}

/** Discover's line for a learner who has not paid. */
const unlockBanner = (page: Page) => page.getByRole("region", { name: "Unlock every course" });

test.describe("checkout", () => {
  const cleanup: Array<() => Promise<void>> = [];

  test.beforeEach(() => {
    paid = [];
  });
  test.afterEach(async () => {
    for (const fn of cleanup.splice(0)) await fn();
  });

  async function learner(page: Page, access = false) {
    const user = await createTestUser();
    if (access) await grantAccess(user.id);
    cleanup.push(async () => {
      await revokeAccess(user.id);
      await deleteUsersByEmail([user.email]);
    });
    await signIn(page, user.email);
    return user;
  }

  /** A `created` purchase with a known order id, as `startCheckout` would store. */
  async function createdOrder(userId: string) {
    const orderId = `order_e2e_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const { error } = await adminClient()
      .from("purchases")
      .insert({ user_id: userId, razorpay_order_id: orderId, amount_paise: 19900 });
    if (error) throw error;
    return orderId;
  }

  async function purchaseStatuses(userId: string) {
    const { data, error } = await adminClient().from("purchases").select("status").eq("user_id", userId);
    if (error) throw error;
    return (data ?? []).map((p) => p.status).sort();
  }

  test("shows the ₹199 summary, the account and the refund policy link", async ({ page }) => {
    const user = await learner(page);
    await page.goto("/checkout");

    await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
    const summary = page.getByRole("region", { name: "Order summary" });
    await expect(summary).toContainText("Cannalogic All-Access Pass");
    await expect(summary).toContainText("₹199");
    await expect(summary).toContainText("Total (incl. GST)");

    const account = page.getByRole("region", { name: "Your account" });
    await expect(account).toContainText("E2E User");
    await expect(account).toContainText(user.email);
    await expect(account).toContainText(`+91 ${user.phone.slice(3, 8)} ${user.phone.slice(8)}`);
    await expect(account).not.toContainText("Verified");

    await expect(page.getByRole("button", { name: "Pay ₹199" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Refund Policy" })).toHaveAttribute("href", "/refund");
  });

  test("a stubbed payment unlocks the platform and shows the receipt", async ({ page }) => {
    const user = await learner(page);
    await stubRazorpay(page);

    await page.goto("/");
    await expect(unlockBanner(page)).toBeVisible();

    await page.goto("/checkout");
    await page.getByRole("button", { name: "Pay ₹199" }).click();

    await expect(page).toHaveURL(/\/checkout\/success$/);
    await expect(page.getByRole("heading", { name: "Platform unlocked!" })).toBeVisible();
    await expect(page.getByText(/^CL-\d{4}-\d{6}$/)).toBeVisible();
    await expect(page.getByText("₹199")).toBeVisible();
    expect(await purchaseStatuses(user.id)).toEqual(["paid"]);

    await page.goto("/");
    await expect(page.getByRole("region", { name: "Courses", exact: true })).toBeVisible();
    await expect(unlockBanner(page)).toHaveCount(0);
  });

  test("a learner with access opening /checkout goes to /my-courses", async ({ page }) => {
    await learner(page, true);
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/my-courses$/);
  });

  test("the success page has nothing to show before a payment", async ({ page }) => {
    await learner(page);
    await page.goto("/checkout/success");
    await expect(page).toHaveURL(/\/checkout$/);
  });

  test("a payment the browser never confirms is still recorded by the signed webhook", async ({ page }) => {
    const user = await learner(page);
    await stubRazorpay(page, { confirm: false });

    await page.goto("/checkout");
    await page.getByRole("button", { name: "Pay ₹199" }).click();
    await expect.poll(() => paid.length).toBe(1);
    expect(await purchaseStatuses(user.id)).toEqual(["created"]);

    await page.goto("/");
    await expect(unlockBanner(page)).toBeVisible();

    const response = await postWebhook(page, webhookBody(paid[0]));
    expect(response.status()).toBe(200);
    expect(await purchaseStatuses(user.id)).toEqual(["paid"]);

    await page.goto("/");
    await expect(page.getByRole("region", { name: "Courses", exact: true })).toBeVisible();
    await expect(unlockBanner(page)).toHaveCount(0);

    // Razorpay may deliver it again: still 200, still one paid purchase.
    expect((await postWebhook(page, webhookBody(paid[0]))).status()).toBe(200);
    expect(await purchaseStatuses(user.id)).toEqual(["paid"]);
  });

  test("a captured webhook for a second order of a paid user is a duplicate, still 200", async ({ page }) => {
    const user = await learner(page, true);
    const second = await createdOrder(user.id);

    const response = await postWebhook(page, webhookBody(second));
    expect(response.status()).toBe(200);
    expect(await purchaseStatuses(user.id)).toEqual(["duplicate", "paid"]);
  });

  test("the webhook rejects a bad signature and ignores other events and unknown orders", async ({ page }) => {
    const user = await learner(page);
    const orderId = await createdOrder(user.id);
    const body = webhookBody(orderId);

    expect((await postWebhook(page, body, hmac(body, "wrong-secret"))).status()).toBe(400);
    expect((await postWebhook(page, body, "")).status()).toBe(400);
    expect((await postWebhook(page, `${body} `, hmac(body, webhookSecret()))).status()).toBe(400);
    expect(await purchaseStatuses(user.id)).toEqual(["created"]);

    const failed = webhookBody(orderId, "payment.failed");
    expect((await postWebhook(page, failed)).status()).toBe(200);
    expect(await purchaseStatuses(user.id)).toEqual(["created"]);

    const unknown = webhookBody("order_does_not_exist");
    expect((await postWebhook(page, unknown)).status()).toBe(200);
  });

  test("the webhook is reachable without a session", async ({ request }) => {
    const body = webhookBody("order_does_not_exist");
    const response = await request.post("/api/webhooks/razorpay", {
      data: body,
      headers: { "Content-Type": "application/json", "X-Razorpay-Signature": hmac(body, webhookSecret()) },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(200);
  });
});
