import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient } from "../helpers/db";
import { expectOriginalLogo } from "../helpers/logo";

/** The frame around every learner page: the menu, the top bar and the search box. */

const PHONE = { width: 390, height: 844 };
const MENU = ["Discover", "My Courses", "Saved", "You"];

const rail = (page: Page) => page.getByRole("navigation", { name: "Main" });
const bottomBar = (page: Page) => page.getByRole("navigation", { name: "Bottom navigation" });

async function freeLessonUrl(): Promise<string> {
  const { data, error } = await adminClient().from("lessons").select("id").eq("bunny_video_id", "seed-video-1-1").single();
  if (error) throw error;
  return `/courses/vijaya-basics/lessons/${data.id}`;
}

test.beforeEach(async ({ page }) => {
  await page.route(/mediadelivery\.net/, (route) => route.fulfill({ body: "" }));
  await signIn(page, "learner@test.local");
});

test("four menu items; You opens the profile and is marked there", async ({ page }) => {
  await expect(rail(page).getByRole("link")).toHaveText(MENU.map((name) => new RegExp(`${name}$`)));
  await expect(rail(page).getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");

  await rail(page).getByRole("link", { name: "You" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(rail(page).getByRole("link", { name: "You" })).toHaveAttribute("aria-current", "page");
  await expect(rail(page).getByRole("link", { name: "Discover" })).not.toHaveAttribute("aria-current", "page");

  await page.setViewportSize(PHONE);
  await expect(rail(page)).toBeHidden();
  await expect(bottomBar(page).getByRole("link")).toHaveText(MENU.map((name) => new RegExp(`${name}$`)));
});

test("the top bar shows the original logo, not the name in the website's font", async ({ page }) => {
  await expectOriginalLogo(page.getByRole("link", { name: "Cannalogic home" }));
  await page.setViewportSize(PHONE);
  await expectOriginalLogo(page.getByRole("link", { name: "Cannalogic home" }));
});

test("on a phone the search icon opens the box, and Back, X and Escape close it", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.waitForLoadState("networkidle");
  const box = page.getByRole("searchbox", { name: "Search courses" });
  const open = page.getByRole("button", { name: "Search", exact: true });
  await expect(page.getByRole("link", { name: "Cannalogic home" })).toBeVisible();
  await expect(box).toBeHidden();

  for (const close of [
    () => page.getByRole("button", { name: "Back", exact: true }).click(),
    () => page.getByRole("button", { name: "Close search" }).click(),
    () => page.keyboard.press("Escape"),
  ]) {
    await open.click();
    await expect(box).toBeFocused();
    await close();
    await expect(box).toBeHidden();
  }

  // The box stays open over its results; Back leaves them.
  await open.click();
  await box.fill("calm");
  await box.press("Enter");
  await expect(page).toHaveURL(/\?q=calm$/);
  await expect(box).toHaveValue("calm");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(box).toBeHidden();
});

test("a lesson page has no menu and keeps no empty space for it", async ({ page }) => {
  await page.goto(await freeLessonUrl());
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(rail(page)).toHaveCount(0);
  await expect(bottomBar(page)).toHaveCount(0);
  await page.setViewportSize(PHONE);
  const gap = await page.evaluate(
    () => document.documentElement.scrollHeight - (document.querySelector("main")!.getBoundingClientRect().bottom + scrollY),
  );
  expect(gap).toBeLessThanOrEqual(1);
});

test("on a phone with the browser's bars showing, nothing is left empty under the menu", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 729 });
  // With the bars hidden the page would be 112px taller: that is what vh measures.
  const client = await page.context().newCDPSession(page);
  for (const path of ["/saved", "/my-courses"]) {
    await page.goto(path);
    await client.send("Emulation.setSmallViewportHeightDifferenceOverride", { difference: 112 });
    await page.addStyleTag({ content: ".min-h-dvh { min-height: 100svh }" });
    await expect(bottomBar(page)).toBeVisible();
    const { menu, body } = await page.evaluate(() => ({
      menu: document.querySelector('nav[aria-label="Bottom navigation"]')!.getBoundingClientRect().bottom,
      body: document.body.getBoundingClientRect().bottom,
    }));
    expect(menu, `${path} is a short page`).toBeLessThanOrEqual(730);
    expect(body - menu, path).toBeLessThanOrEqual(1);
  }
});

test("no page scrolls sideways on a phone", async ({ page }) => {
  await page.setViewportSize(PHONE);
  for (const path of ["/", "/?q=calm", "/my-courses", "/saved", "/profile", "/profile/edit", "/profile/contact", "/profile/password", "/profile/purchases", await freeLessonUrl(), "/checkout"]) {
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(PHONE.width);
  }
});
