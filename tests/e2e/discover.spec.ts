import { expect, test, type Page } from "@playwright/test";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";
import { signIn } from "../helpers/auth";
import { expectNotFound } from "../helpers/not-found";

const VIJAYA_ID = "c0000000-0000-0000-0000-000000000001";

// Some tests change seed rows and restore them, so keep this file in order.
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }, testInfo) => {
  await page.route(/mediadelivery\.net/, (route) => route.fulfill({ body: "" }));
  if (testInfo.title.includes("profile is gone")) return;
  await signIn(page, "learner@test.local");
});

const card = (page: Page, name: RegExp) => page.getByRole("main").getByRole("link", { name });

async function lessonId(videoId: string): Promise<string> {
  const { data, error } = await adminClient().from("lessons").select("id").eq("bunny_video_id", videoId).single();
  if (error) throw error;
  return data.id;
}

/** A signed-in learner of its own, removed after `run`. */
async function asLearner(page: Page, access: boolean, run: (user: { id: string }) => Promise<void>) {
  const user = await createTestUser();
  if (access) await grantAccess(user.id);
  try {
    await page.context().clearCookies();
    await signIn(page, user.email);
    await run(user);
  } finally {
    await revokeAccess(user.id);
    await deleteUsersByEmail([user.email]);
  }
}

test.describe("Discover", () => {
  test("lists the published courses with their length, not the draft", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1, name: "Discover" })).toBeAttached();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Vijaya Basics", "Calm Mind"]);
    await expect(page.getByText("4 lessons", { exact: true })).toHaveCount(2);
    // Vijaya Basics: 312 + 547 + 486 + 655 = 2000s = 33m 20s
    await expect(page.getByText("Natural Living · 33m")).toBeVisible();
    await expect(page.getByText("Reconnect with Nature")).toHaveCount(0);
  });

  test("one line offers every course for the fee and links to checkout", async ({ page }) => {
    const banner = page.getByRole("region", { name: "Unlock every course" });
    await expect(banner).toContainText("Unlock every course for ₹199");
    await expect(banner.getByRole("link", { name: "Unlock", exact: true })).toHaveAttribute("href", "/checkout");
    expect((await banner.boundingBox())!.height).toBeLessThanOrEqual(64);
  });

  test("topic chips come from published courses and filter the list", async ({ page }) => {
    const chips = page.getByRole("navigation", { name: "Course topics" });
    await expect(chips.getByRole("link")).toHaveText(["All", "Emotional Wellness", "Natural Living"]);

    await chips.getByRole("link", { name: "Natural Living" }).click();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Vijaya Basics"]);
    await chips.getByRole("link", { name: "All", exact: true }).click();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Vijaya Basics", "Calm Mind"]);
  });

  test("search filters by title, and shows an empty state", async ({ page }) => {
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

  test("phone: pictures run edge to edge, and search results are compact rows", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const picture = page.locator("main .aspect-video").filter({ visible: true }).first();
    expect(await picture.boundingBox()).toMatchObject({ x: 0, width: 390 });
    await page.goto("/?q=calm");
    expect((await picture.boundingBox())!.width).toBe(160);
  });

  test("thumbnails use plain public URLs; missing ones get a placeholder", async ({ page }) => {
    const db = adminClient();
    await db.from("courses").update({ thumbnail_path: "e2e/vijaya.png" }).eq("id", VIJAYA_ID);
    try {
      await page.goto("/");
      const pictures = page.locator("main img");
      await expect(pictures).toHaveCount(1); // Calm Mind has none
      expect(await pictures.getAttribute("src")).toBe(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/e2e/vijaya.png`,
      );
    } finally {
      await db.from("courses").update({ thumbnail_path: null }).eq("id", VIJAYA_ID);
    }
  });
});

test.describe("opening a course", () => {
  test("not paid: a tap opens the free preview at once, with no page in between", async ({ page }) => {
    const visited: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname);
    });
    await card(page, /Vijaya Basics/).click();
    const lesson = `/courses/vijaya-basics/lessons/${await lessonId("seed-video-1-1")}`;
    await expect(page).toHaveURL(lesson);
    await expect(page.locator("iframe")).toBeVisible();
    expect(visited).toEqual([lesson]);
    await expect(page.getByText("Start course")).toHaveCount(0);
  });

  test("not paid and no free preview: lesson 1, with the picture and an unlock button", async ({ page }) => {
    const db = adminClient();
    const first = await lessonId("seed-video-2-1");
    await db.from("lessons").update({ is_free_preview: false }).eq("id", first);
    try {
      await page.goto("/");
      await card(page, /Calm Mind/).click();
      await expect(page).toHaveURL(`/courses/calm-mind/lessons/${first}`);
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("link", { name: /^Unlock/ }).first()).toHaveAttribute("href", "/checkout");
    } finally {
      await db.from("lessons").update({ is_free_preview: true }).eq("id", first);
    }
  });

  test("the course being watched comes first and continues where the learner is", async ({ page }) => {
    await asLearner(page, true, async (user) => {
      const [one, two] = await Promise.all(["seed-video-2-1", "seed-video-2-2"].map(lessonId));
      await expect(page.getByRole("region", { name: "Unlock every course" })).toHaveCount(0);
      await expect(page.getByRole("progressbar")).toHaveCount(0);

      const { error } = await adminClient().from("lesson_progress").insert([
        { user_id: user.id, lesson_id: one, watched_until: 268, completed_at: new Date().toISOString() },
        { user_id: user.id, lesson_id: two, watched_until: 211, completed_at: null },
      ]);
      expect(error).toBeNull();
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Calm Mind", "Vijaya Basics"]);
      await expect(page.getByText("Continue lesson 2 · Emotional Wellness · 28m")).toBeVisible();
      await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");

      await card(page, /Calm Mind/).click();
      await expect(page).toHaveURL(`/courses/calm-mind/lessons/${two}`);
      // An old course link goes to the same lesson.
      await page.goto("/courses/calm-mind");
      await expect(page).toHaveURL(`/courses/calm-mind/lessons/${two}`);
    });
  });

  test("the bookmark saves a course without opening it", async ({ page }) => {
    await asLearner(page, true, async () => {
      await page.getByRole("button", { name: "Save Vijaya Basics" }).click();
      await expect(page.getByRole("button", { name: "Remove Vijaya Basics from saved" })).toBeVisible();
      await expect(page).toHaveURL(/\/$/);
      await page.reload();
      await expect(page.getByRole("button", { name: "Remove Vijaya Basics from saved" })).toBeVisible();
    });
  });

  test("a course without lessons says they are coming; a draft is not found", async ({ page }) => {
    const db = adminClient();
    const slug = `empty-${Date.now()}`;
    const { error } = await db
      .from("courses")
      .insert({ slug, title: "Empty Course", description: "", topic: "Natural Living", status: "published", sort_order: 99 });
    expect(error).toBeNull();
    try {
      await page.goto("/");
      await card(page, /Empty Course/).click();
      await expect(page).toHaveURL(`/courses/${slug}`);
      await expect(page.getByRole("heading", { level: 1, name: "Empty Course" })).toBeVisible();
      await expect(page.getByText("Lessons are coming soon.")).toBeVisible();
    } finally {
      await db.from("courses").delete().eq("slug", slug);
    }
    await expectNotFound(page, "/courses/reconnect-with-nature", ["A course still being written."]);
  });
});

test("a valid session whose profile is gone is signed out, not looped", async ({ page }) => {
  const db = adminClient();
  const user = await createTestUser();
  try {
    await signIn(page, user.email);
    await db.from("profiles").delete().eq("id", user.id);
    await page.goto("/");
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByRole("tab", { name: "Register" })).toHaveAttribute("aria-selected", "true");
    // The session cookies are cleared: Discover is guarded again.
    await page.goto("/");
    await expect(page).toHaveURL(/\/auth$/);
  } finally {
    await db.auth.admin.deleteUser(user.id);
  }
});
