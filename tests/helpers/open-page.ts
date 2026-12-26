import type { Page } from "@playwright/test";

/**
 * Opens a page and waits until it reacts to input. The content arrives after
 * the grey placeholder, and React connects it a moment later; a file chosen
 * before that is lost. No person is that fast, but a test is.
 */
export async function openPage(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return main !== null && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
}
