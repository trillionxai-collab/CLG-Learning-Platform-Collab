import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteUsersByEmail } from "../helpers/db";
import { signIn } from "../helpers/auth";

// Seed learner (no paid purchase) and the seeded course ids.
const LEARNER_ID = "22222222-2222-2222-2222-222222222222";
const VIJAYA_ID = "c0000000-0000-0000-0000-000000000001";

// Some tests change seed rows and restore them, so keep this file in order.
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.title.includes("with access") || testInfo.title.includes("profile is gone")) return;
  await signIn(page, "learner@test.local");
});

test.describe("Discover", () => {
  test("lists the published courses, not the draft", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
    await expect(page.getByText("Reconnect with Nature")).toHaveCount(0);
  });

  test("cards show lesson count, total duration and a lock", async ({ page }) => {
    await page.goto("/");
    // Vijaya Basics: 312 + 547 + 486 + 655 = 2000s = 33m 20s -> 0h 33m
    const card = page.getByRole("link", { name: /Vijaya Basics/ });
    await expect(card).toContainText("4 Lessons");
    await expect(card).toContainText("33m");
    await expect(card.getByText("Locked")).toBeVisible();
    await expect(page.getByText("★")).toHaveCount(0);
  });

  test("banner shows the platform fee and links to checkout", async ({ page }) => {
    await page.goto("/");
    const banner = page.getByRole("region", { name: "All-Access Platform Pass" });
    await expect(banner).toContainText("₹199");
    await expect(banner.getByRole("link", { name: "Unlock All Materials" })).toHaveAttribute(
      "href",
      "/checkout",
    );
  });

  test("topic chips come from published courses and filter the list", async ({ page }) => {
    await page.goto("/");
    const chips = page.getByRole("navigation", { name: "Course topics" });
    await expect(chips.getByRole("link")).toHaveText([
      "All",
      "Emotional Wellness",
      "Natural Living",
    ]);
    await expect(chips.getByRole("link", { name: "Reconnection" })).toHaveCount(0);

    await chips.getByRole("link", { name: "Natural Living" }).click();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toHaveCount(0);

    await chips.getByRole("link", { name: "All", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
  });

  test("search filters by title, and shows an empty state", async ({ page }) => {
    await page.goto("/");
    const search = page.getByRole("searchbox", { name: "Search courses" });
    await search.fill("calm");
    await search.press("Enter");
    await expect(page).toHaveURL(/q=calm/);
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toHaveCount(0);

    await search.fill("zzzz");
    await search.press("Enter");
    await expect(page.getByText("No courses found")).toBeVisible();
  });

  test("Continue Learning is hidden without progress and shown with it", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Continue Learning")).toHaveCount(0);

    const db = adminClient();
    const { data: lesson } = await db
      .from("lessons")
      .select("id")
      .eq("bunny_video_id", "seed-video-1-2")
      .single();
    expect(lesson).not.toBeNull();
    const { error } = await db.from("lesson_progress").insert({
      user_id: LEARNER_ID,
      lesson_id: lesson!.id,
      watched_until: 273,
      last_position: 273,
    });
    expect(error).toBeNull();
    try {
      await page.goto("/");
      const strip = page.getByRole("region", { name: "Continue Learning" });
      await expect(strip).toContainText("Vijaya in Ayurvedic texts");
      await expect(strip).toContainText("Lesson 2 of 4");
      await expect(strip).toContainText("50%");
    } finally {
      await db.from("lesson_progress").delete().eq("user_id", LEARNER_ID);
    }
  });

  test("thumbnails use plain public URLs; missing ones get a placeholder", async ({ page }) => {
    const db = adminClient();
    await db.from("courses").update({ thumbnail_path: "e2e/vijaya.png" }).eq("id", VIJAYA_ID);
    try {
      await page.goto("/");
      const img = page.getByRole("img", { name: "Vijaya Basics" });
      const src = await img.getAttribute("src");
      expect(src).toBe(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/e2e/vijaya.png`,
      );
      expect(src).not.toContain("token=");
      expect(src).not.toContain("/sign/");
      // Calm Mind has no thumbnail: no <img>, just the placeholder block.
      await expect(page.getByRole("img", { name: "Calm Mind" })).toHaveCount(0);
    } finally {
      await db.from("courses").update({ thumbnail_path: null }).eq("id", VIJAYA_ID);
    }
  });

  test("shell: rail items and profile link", async ({ page }) => {
    await page.goto("/");
    for (const name of ["Discover", "My Courses", "Saved"]) {
      await expect(page.getByRole("link", { name, exact: true }).first()).toBeAttached();
    }
    await expect(page.getByRole("link", { name: "Profile" }).first()).toHaveAttribute(
      "href",
      "/profile",
    );
  });
});

test.describe("Course details", () => {
  test("lists lessons in order: lesson 1 free preview, the rest locked", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Vijaya Basics/ }).click();
    await expect(page).toHaveURL(/\/courses\/vijaya-basics$/);
    await expect(page.getByRole("heading", { level: 1, name: "Vijaya Basics" })).toBeVisible();

    const rows = page.getByRole("list", { name: "Lessons" }).getByRole("listitem");
    await expect(rows).toHaveCount(4);
    const titles = [
      "What is Vijaya?",
      "Vijaya in Ayurvedic texts",
      "Leaf, seed and flower",
      "Using it responsibly",
    ];
    for (const [i, title] of titles.entries()) {
      await expect(rows.nth(i)).toContainText(title);
    }
    await expect(rows.nth(0)).toContainText("Free Preview");
    await expect(rows.nth(0).getByRole("img", { name: "Locked" })).toHaveCount(0);
    for (const i of [1, 2, 3]) {
      await expect(rows.nth(i)).not.toContainText("Free Preview");
      await expect(rows.nth(i).getByRole("img", { name: "Locked" })).toBeVisible();
    }
  });

  test("CTA offers the platform fee, and Continue is hidden without access", async ({ page }) => {
    await page.goto("/courses/vijaya-basics");
    const cta = page.getByRole("region", { name: "Platform access" });
    await expect(cta).toContainText("₹199");
    await expect(cta).toContainText("Single platform fee");
    await expect(cta).toContainText("Unlocks all courses & materials");
    await expect(cta.getByRole("link", { name: "Unlock All Materials" })).toHaveAttribute(
      "href",
      "/checkout",
    );
    await expect(page.getByRole("link", { name: "Continue", exact: true })).toHaveCount(0);
  });

  test("a draft course is not found", async ({ page }) => {
    const response = await page.goto("/courses/reconnect-with-nature");
    expect(response?.status()).toBe(404);
  });
});

test("a learner with access sees no banner or locks, and Continue", async ({ page }) => {
  const db = adminClient();
  const user = await createTestUser();
  const { error } = await db.from("purchases").insert({
    user_id: user.id,
    razorpay_order_id: `order_e2e_${Date.now()}`,
    razorpay_payment_id: `pay_e2e_${Date.now()}`,
    amount_paise: 19900,
    status: "paid",
    paid_at: new Date().toISOString(),
  });
  expect(error).toBeNull();
  try {
    await signIn(page, user.email);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "All-Access Platform Pass" })).toHaveCount(0);
    await expect(page.getByText("Locked")).toHaveCount(0);

    await page.goto("/courses/vijaya-basics");
    await expect(page.getByRole("img", { name: "Locked" })).toHaveCount(0);
    await expect(page.getByText("Free Preview")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Unlock All Materials" })).toHaveCount(0);
    const next = page.getByRole("link", { name: "Continue", exact: true });
    await expect(next).toHaveAttribute("href", /\/courses\/vijaya-basics\/lessons\/[0-9a-f-]{36}$/);
  } finally {
    await db.from("purchases").delete().eq("user_id", user.id);
    await deleteUsersByEmail([user.email]);
  }
});

test("a valid session whose profile is gone is signed out, not looped", async ({ page }) => {
  const db = adminClient();
  const user = await createTestUser();
  try {
    await signIn(page, user.email);
    await db.from("profiles").delete().eq("id", user.id);
    await page.goto("/");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByRole("button", { name: "Sign In", exact: true })).toBeVisible();
    // The session cookies are cleared: Discover is guarded again.
    await page.goto("/");
    await expect(page).toHaveURL(/\/auth$/);
  } finally {
    await db.auth.admin.deleteUser(user.id);
  }
});
