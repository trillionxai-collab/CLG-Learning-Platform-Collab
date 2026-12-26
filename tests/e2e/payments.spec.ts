import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail } from "../helpers/db";
import { openPage } from "../helpers/open-page";
import { getPayments, setPayments } from "../helpers/payments";

/**
 * The admin's payment switch, through the real pages: while it is off nobody
 * sees a price or a lock; whoever joined then stays free after it is on.
 * Runs alone (its own Playwright project) and puts payments back on at ₹199.
 */

const COURSE = "/courses/vijaya-basics";
const ADMIN = "admin@test.local";

type User = Awaited<ReturnType<typeof createTestUser>>;
const users: User[] = [];
async function newLearner(): Promise<User> {
  const user = await createTestUser();
  users.push(user);
  return user;
}

const paymentSwitch = (page: Page) => page.getByRole("switch", { name: "Payments" });

const unlockBanner = (page: Page) => page.getByRole("region", { name: "Unlock every course" });
/** The second lesson, which is not the free preview, in the list beside the video. */
const secondLesson = (page: Page) => page.getByRole("list", { name: "Lessons" }).getByRole("link").nth(1);

/** Discover, the course, its second lesson, You and /checkout, as someone with every course. */
async function expectNothingToPay(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Vijaya Basics/ }).first()).toBeVisible();
  await expect(unlockBanner(page)).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("₹");

  // The course's address opens its video.
  await page.goto(COURSE);
  await expect(page.locator("iframe")).toBeVisible();
  await expect(secondLesson(page)).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Locked");
  await expect(page.getByRole("main")).not.toContainText("₹");

  await secondLesson(page).click();
  await expect(secondLesson(page)).toHaveAttribute("aria-current", "true");
  await expect(page.locator("iframe")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/profile");
  await expect(page.getByRole("link", { name: "Change password" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("₹");

  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/my-courses$/);
  await expect(unlockBanner(page)).toHaveCount(0);
}

test.describe.serial("payment switch", () => {
  let early: User;

  test.afterAll(async () => {
    await setPayments(true);
    await deleteUsersByEmail(users.map((u) => u.email));
  });

  test("off: the admin's paid parts go away and a new learner sees nothing to pay", async ({ page, browser }) => {
    test.setTimeout(120_000);
    await signIn(page, ADMIN);
    await page.goto("/admin/profile");
    await expect(paymentSwitch(page)).toBeChecked();
    await paymentSwitch(page).click();
    await expect(page.getByText("Saved. Payments are off.")).toBeVisible();
    await expect(page.getByText("Everyone gets all courses free.")).toBeVisible();
    await expect(page.getByLabel("Fee (₹)")).toHaveCount(0);
    expect(await getPayments()).toEqual({ enabled: false, fee_paise: 19900 });

    early = await newLearner();

    await page.goto("/admin");
    await expect(page.getByRole("group", { name: "Total Users" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Paid Learners" })).toHaveCount(0);

    // An old link's filter is ignored: the learner has not paid but is listed.
    await page.goto(`/admin/users?access=paid&q=${encodeURIComponent(early.email)}`);
    const row = page.getByRole("row").filter({ hasText: early.email });
    await expect(row).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Access filter" })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Access" })).toHaveCount(0);

    await row.getByRole("link").click();
    await expect(page.getByRole("region", { name: "Account" })).toContainText("Full Access");
    await expect(page.getByRole("region", { name: "Access" })).toContainText("Payments are off");

    const learner = await browser.newPage();
    await signIn(learner, early.email);
    await expectNothingToPay(learner);
    await learner.goto("/profile");
    await expect(learner.getByRole("heading", { name: "Certificates" })).toBeVisible();
    await expect(learner.getByRole("link", { name: "Purchase history" })).toHaveCount(0);
    // Someone who paid before the switch went off still finds the receipt.
    const { error } = await adminClient().from("purchases").insert({
      user_id: early.id,
      razorpay_order_id: `order_${early.id}`,
      razorpay_payment_id: `pay_${early.id}`,
      amount_paise: 19900,
      status: "paid",
      receipt_no: `CL-2026-P${Math.floor(Math.random() * 1e6)}`,
      paid_at: new Date().toISOString(),
    });
    if (error) throw error;
    await learner.reload();
    await learner.getByRole("link", { name: "Purchase history" }).click();
    await expect(learner.getByRole("button", { name: /All-Access Pass/ })).toContainText("₹199");
    await adminClient().from("purchases").delete().eq("user_id", early.id);
    await learner.close();
  });

  test("on at ₹299: a new learner pays ₹299, the early one stays free", async ({ page, browser }) => {
    test.setTimeout(120_000);
    await signIn(page, ADMIN);
    await page.goto("/admin/profile");
    await expect(paymentSwitch(page)).not.toBeChecked();
    await paymentSwitch(page).click();

    // Turning it on only shows the fee. Payments start when it is saved.
    await expect(page.getByText("Payments start when you save.")).toBeVisible();
    expect((await getPayments()).enabled).toBe(false);
    const fee = page.getByLabel("Fee (₹)");
    await expect(fee).toHaveValue("199");

    // Not a whole amount from ₹1 to ₹1,00,000: the browser stops it.
    for (const wrong of ["0", "199.5", "100001", ""]) {
      await fee.fill(wrong);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      expect(await fee.evaluate((el: HTMLInputElement) => el.checkValidity())).toBe(false);
    }
    expect((await getPayments()).enabled).toBe(false);

    await fee.fill("299");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. New learners pay ₹299.")).toBeVisible();
    expect(await getPayments()).toEqual({ enabled: true, fee_paise: 29900 });
    await page.reload();
    await expect(paymentSwitch(page)).toBeChecked();
    await expect(page.getByLabel("Fee (₹)")).toHaveValue("299");

    const late = await newLearner();
    const second = await browser.newPage();
    await signIn(second, late.email);
    await second.goto("/");
    await expect(unlockBanner(second)).toContainText("Unlock every course for ₹299");
    await openPage(second, COURSE);
    await secondLesson(second).click();
    await expect(second.getByRole("dialog").getByRole("link", { name: "Unlock all for ₹299" })).toBeVisible();
    await second.goto("/checkout");
    await expect(second.getByRole("button", { name: "Pay ₹299" })).toBeVisible();
    await second.close();

    const first = await browser.newPage();
    await signIn(first, early.email);
    await expectNothingToPay(first);
    await first.close();

    await page.goto(`/admin/users?q=${encodeURIComponent(early.email)}`);
    await expect(page.getByRole("row").filter({ hasText: early.email })).toContainText("Early Access");
    await page.goto(`/admin/users/${early.id}`);
    await expect(page.getByRole("region", { name: "Access" })).toContainText("Joined while payments were off");
    await page.goto(`/admin/users/${late.id}`);
    await expect(page.getByRole("region", { name: "Access" })).toContainText("No payment yet");
  });

  test("a failed save says so and the switch goes back", async ({ page }) => {
    await setPayments(true);
    await signIn(page, ADMIN);
    await page.goto("/admin/profile");
    await expect(paymentSwitch(page)).toBeChecked();
    await page.route("**/admin/profile", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await paymentSwitch(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "Something went wrong" })).toBeVisible();
    await expect(paymentSwitch(page)).toBeChecked();
    expect((await getPayments()).enabled).toBe(true);
  });
});
