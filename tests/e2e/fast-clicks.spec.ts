import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";

/**
 * A tap must show something at once, even when the server is slow. These tests
 * hold the tapped page back for 2 seconds. The grey placeholders are checked by
 * `node scripts/time-clicks.mjs --check`, because `next dev` never loads them
 * ahead of a tap.
 */
async function holdPages(page: Page) {
  await page.route("**/*", async (route) => {
    if (route.request().headers().rsc) await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.continue();
  });
}

async function expectInstantMark(page: Page, link: ReturnType<Page["locator"]>) {
  await link.click();
  await expect(link.locator("[data-pending=true]")).toHaveCSS("opacity", "0.15", { timeout: 300 });
}

const LEARNER_MENU = [
  { from: "/", label: "My Courses", url: /\/my-courses$/ },
  { from: "/", label: "Saved", url: /\/saved$/ },
  { from: "/saved", label: "Discover", url: /\/$/ },
  { from: "/saved", label: "You", url: /\/profile$/ },
];
const ADMIN_MENU = [
  { from: "/admin", label: "Content", url: /\/admin\/content$/ },
  { from: "/admin", label: "Users", url: /\/admin\/users$/ },
  { from: "/admin/users", label: "Overview", url: /\/admin$/ },
];

test("each learner menu item reacts the moment it is tapped", async ({ page }) => {
  await signIn(page, "learner@test.local");
  for (const item of LEARNER_MENU) {
    await page.goto(item.from);
    await page.waitForLoadState("networkidle");
    await holdPages(page);
    await expectInstantMark(page, page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: item.label }));
    await expect(page).toHaveURL(item.url);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("each admin menu item reacts the moment it is tapped", async ({ page }) => {
  await signIn(page, "admin@test.local");
  for (const item of ADMIN_MENU) {
    await page.goto(item.from);
    await page.waitForLoadState("networkidle");
    await holdPages(page);
    await expectInstantMark(page, page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: item.label }));
    await expect(page).toHaveURL(item.url);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("a filter chip, a course, a lesson and a setting react the moment they are tapped", async ({ page }) => {
  await signIn(page, "learner@test.local");
  const main = page.getByRole("main");
  const lessons = main.getByRole("list", { name: "Lessons" }).getByRole("link");
  // This learner has not paid: from a locked lesson, the free first one is a tap that moves.
  await page.goto("/courses/vijaya-basics");
  const lockedLesson = (await lessons.last().getAttribute("href"))!;
  for (const [from, link] of [
    ["/my-courses", main.getByRole("link", { name: /^In Progress/ })],
    ["/", main.getByRole("link", { name: /Vijaya Basics/ })],
    [lockedLesson, lessons.first()],
    ["/profile", main.getByRole("link", { name: "Edit profile" })],
  ] as const) {
    await page.goto(from);
    await page.waitForLoadState("networkidle");
    await holdPages(page);
    await expectInstantMark(page, link);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("pages fade in softly, but not for people who turned animations off", async ({ page }) => {
  await signIn(page, "learner@test.local");
  const main = page.getByRole("main");
  await expect(main).toHaveCSS("animation-name", "page-in");
  await expect(main).toHaveCSS("animation-duration", "0.15s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(main).toHaveCSS("animation-name", "none");
});
