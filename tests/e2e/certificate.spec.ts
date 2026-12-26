import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail } from "../helpers/db";
import { expectNotFound } from "../helpers/not-found";
import { openPage } from "../helpers/open-page";

const db = () => adminClient();
const CALM_ID = "c0000000-0000-0000-0000-000000000002";
const DRAFT_ID = "c0000000-0000-0000-0000-000000000003";

const emails: string[] = [];
test.afterEach(async () => {
  await deleteUsersByEmail(emails.splice(0));
});

async function learner(page: Page) {
  const user = await createTestUser();
  emails.push(user.email);
  await signIn(page, user.email);
  return user;
}

async function addCertificate(userId: string, { name = "Anjali Sharma", courseId = CALM_ID } = {}): Promise<string> {
  const credentialId = `CL-CERT-2026-T${Math.floor(Math.random() * 1e8)}`;
  const { error } = await db().from("certificates").insert({
    user_id: userId,
    course_id: courseId,
    credential_id: credentialId,
    name_on_certificate: name,
    course_title: "Calm Mind",
    lesson_count: 4,
    duration_seconds: 3720,
  });
  if (error) throw error;
  return credentialId;
}

/** A learner's certificate, open and ready. */
async function openCertificate(page: Page, name?: string): Promise<string> {
  const user = await learner(page);
  const id = await addCertificate(user.id, { name });
  await openPage(page, `/certificates/${id}`);
  return id;
}

const downloadButton = (page: Page) => page.getByRole("button", { name: "Download certificate" });
const shareButton = (page: Page) => page.getByRole("button", { name: "Share certificate" });

async function savedFile(page: Page, tap: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent("download"), tap()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}

function expectOnePagePdf(bytes: Buffer) {
  const text = bytes.toString("latin1");
  expect(text.startsWith("%PDF")).toBe(true);
  expect(text.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  const [, width, height] = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(text)!;
  expect([Math.round(+width), Math.round(+height)]).toEqual([842, 595]);
}

/** The picture inside the PDF. */
function pictureIn(pdf: Buffer): Buffer {
  const start = pdf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  return pdf.subarray(start, pdf.indexOf("endstream", start));
}

test("only the owner can open a certificate", async ({ page, browser }) => {
  const id = await openCertificate(page);
  await expect(page.getByRole("heading", { name: "Anjali Sharma" })).toBeVisible();
  await expect(page.getByText("CERTIFICATE OF COMPLETION")).toBeVisible();
  await expect(page.getByText("Cannalogic Wellness Academy")).toBeVisible();
  await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Cannalogic", exact: true })).toBeVisible();
  await expect(page.getByText(id)).toBeVisible();
  // The side box is gone.
  await expect(page.getByText("Share & Verify")).toHaveCount(0);

  const other = await browser.newPage();
  await learner(other);
  await expectNotFound(other, `/certificates/${id}`, ["Anjali Sharma", "CERTIFICATE OF COMPLETION"]);
  await expectNotFound(other, "/certificates/CL-CERT-0000-000000");
  await other.close();
});

test("shows the issued title, lesson count and duration even when the course is no longer published", async ({ page }) => {
  const user = await learner(page);
  // The seeded draft course is not readable by learners, like an unpublished one.
  const id = await addCertificate(user.id, { courseId: DRAFT_ID });
  await page.goto(`/certificates/${id}`);
  await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
  await expect(page.getByText("4 lessons • 1h 2m guided learning")).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: /Calm Mind/ })).toHaveAttribute("href", `/certificates/${id}`);
});

test("Download certificate saves a one-page A4 PDF, as often as asked", async ({ page }) => {
  const id = await openCertificate(page);
  for (let i = 0; i < 2; i++) {
    const file = await savedFile(page, () => downloadButton(page).click());
    expect(file.name).toBe(`Cannalogic-certificate-${id}.pdf`);
    expectOnePagePdf(file.bytes);
  }
});

/** Stands in for the phone's share menu; `outcome` is what the learner does with it. */
async function phoneShare(page: Page, outcome: "sent" | "closed") {
  await page.addInitScript((outcome) => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    navigator.canShare = (data) => !!data?.files?.length;
    navigator.share = async (data) => {
      const bytes = new Uint8Array(await data!.files![0].arrayBuffer());
      shared.push({
        files: data!.files!.map((f) => ({ name: f.name, type: f.type })),
        start: String.fromCharCode(...bytes.subarray(0, 4)),
      });
      if (outcome === "closed") throw new DOMException("closed", "AbortError");
    };
  }, outcome);
}

for (const outcome of ["sent", "closed"] as const) {
  test(`Share certificate gives the phone's share menu the PDF (${outcome})`, async ({ page }) => {
    await phoneShare(page, outcome);
    let downloads = 0;
    page.on("download", () => downloads++);
    const id = await openCertificate(page);
    await shareButton(page).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared))
      .toEqual([{ files: [{ name: `Cannalogic-certificate-${id}.pdf`, type: "application/pdf" }], start: "%PDF" }]);
    await expect(shareButton(page)).toBeEnabled();
    // Closing the menu is not a mistake: no message, and nothing is downloaded instead.
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    expect(downloads).toBe(0);
  });
}

test("where files can't be shared, Share downloads the PDF", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, { canShare: undefined, share: undefined });
  });
  const id = await openCertificate(page);
  const file = await savedFile(page, () => shareButton(page).click());
  expect(file.name).toBe(`Cannalogic-certificate-${id}.pdf`);
  expectOnePagePdf(file.bytes);
  await expect(page.getByText("Link copied")).toHaveCount(0);
});

test("when the PDF can't be made it says so, and the next tap tries again", async ({ page }) => {
  let broken = true;
  await page.route("**/logo-horizontal.svg*", (route) => (broken ? route.abort() : route.continue()));
  await openCertificate(page);
  await downloadButton(page).click();
  await expect(page.getByText("Couldn't make the PDF. Check your connection and try again.")).toBeVisible();
  broken = false;
  expectOnePagePdf((await savedFile(page, () => downloadButton(page).click())).bytes);
  await expect(page.getByText("Couldn't make the PDF.")).toHaveCount(0);
});

for (const [kind, name] of [
  ["short", "Anjali Sharma"],
  ["Malayalam", "അഞ്ജലി ശർമ്മ കൃഷ്ണൻകുട്ടി"],
  ["100-letter", "Wilhelmina Montgomery ".repeat(5).slice(0, 100)],
]) {
  test(`a ${kind} name is on one line inside the frame`, async ({ page }, info) => {
    await openCertificate(page, name.trim());
    const { bytes } = await savedFile(page, () => downloadButton(page).click());
    const picture = pictureIn(bytes);
    writeFileSync(info.outputPath("certificate.jpg"), picture); // to look at

    const ink = await page.evaluate(async (base64) => {
      const image = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${base64}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const scale = image.width / 842;
      /** Dark pixels in a box given in points. */
      const boxes: Array<[string, number, number, number, number]> = [
        ["left edge", 32, 40, 20, 515],
        ["right edge", 790, 40, 20, 515],
        ["above the name", 100, 222, 642, 3],
        ["the name", 60, 228, 722, 50],
        ["under the name", 100, 282, 642, 4],
      ];
      return boxes.map(([part, x, y, w, h]) => {
        const { data } = ctx.getImageData(x * scale, y * scale, w * scale, h * scale);
        let dark = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i + 1] < 200) dark++;
        return [part, dark > 0];
      });
    }, picture.toString("base64"));
    expect(ink).toEqual([
      ["left edge", false],
      ["right edge", false],
      ["above the name", false],
      ["the name", true],
      ["under the name", false],
    ]);
  });
}

test("printing gives one page with only the certificate", async ({ page }) => {
  await openCertificate(page);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "Anjali Sharma" })).toBeVisible();
  await expect(downloadButton(page)).toBeHidden();
  const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});
