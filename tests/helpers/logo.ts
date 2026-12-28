import { expect, type Locator } from "@playwright/test";

/** The link holds the client's logo file, loaded, readable and not stretched. */
export async function expectOriginalLogo(link: Locator) {
  const logo = link.locator('img[src*="/logo-horizontal.svg"]');
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const box = (await logo.boundingBox())!;
  expect(box.width).toBeGreaterThan(140);
  expect(Math.abs(box.width / box.height - 690.17 / 156.48)).toBeLessThan(0.1);
  await expect(link.getByText("Cannalogic")).toHaveCount(0);
}
