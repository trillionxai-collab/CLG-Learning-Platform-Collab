/**
 * Times taps in a production build, against the local database only.
 *
 *   node scripts/time-clicks.mjs            build, then time five taps per page
 *   node scripts/time-clicks.mjs --check    build, then hold each tapped page
 *                                           back for 2 seconds and fail unless
 *                                           its own placeholder shows at once
 *   --no-build                              reuse the last build of this script
 *
 * It has to be a production build: `next dev` never loads placeholders ahead
 * of a tap. The script starts its own server on port 3100 and stops it again.
 */
import { spawn, spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";

const CHECK = process.argv.includes("--check");
const PORT = 3100;
const BASE = `http://localhost:${PORT}`;
const TAPS = 5;
const HOLD_MS = 2000;
const LIMIT_MS = 300;

// Real environment variables win over .env.production.local, which points at
// the live database.
process.loadEnvFile(".env.local");
const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://unset").hostname;
if (host !== "127.0.0.1" && host !== "localhost") {
  throw new Error(`Only against the local database, not ${host}. Point .env.local at 127.0.0.1.`);
}

/** Where the tap starts, what is tapped, where it leads, and its placeholder. */
const LEARNER = [
  { name: "Discover", from: "/my-courses", link: "nav a[href='/']", to: /^\/$/, shape: "discover" },
  { name: "My Courses", from: "/", link: "nav a[href='/my-courses']", to: /^\/my-courses$/, shape: "my-courses" },
  { name: "Saved", from: "/", link: "nav a[href='/saved']", to: /^\/saved$/, shape: "saved" },
  { name: "You", from: "/", link: "header a[href='/profile']", to: /^\/profile$/, shape: "profile" },
  { name: "Edit profile", from: "/profile", link: "main a[href='/profile/edit']", to: /^\/profile\/edit$/, shape: "profile-edit" },
  { name: "Course", from: "/", link: "main a[href^='/courses/vijaya-basics/lessons/']", to: /\/lessons\//, shape: "lesson" },
  {
    name: "Lesson",
    // The learner has not paid: from a locked lesson, the free first one is a tap that moves.
    from: "/courses/vijaya-basics",
    via: "main ol li:last-child a",
    link: "main ol li:first-child a",
    to: /\/lessons\//,
    shape: "lesson",
  },
];
const ADMIN = [
  { name: "Admin Overview", from: "/admin/users", link: "nav a[href='/admin']", to: /^\/admin$/, shape: "admin-overview" },
  { name: "Admin Content", from: "/admin", link: "nav a[href='/admin/content']", to: /^\/admin\/content$/, shape: "admin-content" },
  { name: "Admin Users", from: "/admin", link: "nav a[href='/admin/users']", to: /^\/admin\/users$/, shape: "admin-users" },
  { name: "Admin Learner", from: "/admin/users", link: "main td a", to: /^\/admin\/users\/.+/, shape: "admin-learner" },
];

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Runs in the page: resolves with the two times, counted from the tap itself. */
function watchTap({ to, timeout }) {
  const target = new RegExp(to);
  const oldMain = document.querySelector("main");
  return new Promise((resolve) => {
    let start = 0;
    let first = null;
    let shape = null;
    document.addEventListener("click", () => (start = performance.now()), { capture: true, once: true });
    const done = (finished) => resolve({ first, shape, finished });
    const tick = () => {
      if (start) {
        const now = performance.now() - start;
        const placeholder = document.querySelector("[data-skeleton]");
        const arrived = target.test(location.pathname);
        const main = document.querySelector("main");
        const finished = arrived && !placeholder && main && main !== oldMain;
        if (first === null && (finished || placeholder || document.querySelector("[data-pending=true]"))) first = now;
        if (placeholder && shape === null) shape = { name: placeholder.dataset.skeleton, at: now };
        if (finished) return done(now);
        if (now > timeout) return done(null);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function session(browser, email) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/auth?tab=login`);
  await page.getByLabel("Email or Mobile Number").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth"));
  return page;
}

/** Opens the page to tap on: `from`, or the page that the link `via` on it leads to. */
async function openStart(page, item) {
  await page.goto(BASE + item.from, { waitUntil: "networkidle" });
  if (!item.via) return;
  const href = await page.locator(item.via).getAttribute("href");
  await page.goto(BASE + href, { waitUntil: "networkidle" });
}

async function tap(page, item) {
  await openStart(page, item);
  const result = page.evaluate(watchTap, { to: item.to.source, timeout: 10_000 });
  await page.locator(item.link).filter({ visible: true }).first().click();
  return result;
}

async function time(page, items) {
  for (const item of items) {
    const results = [];
    await tap(page, item); // the first visit warms the server
    for (let i = 0; i < TAPS; i++) results.push(await tap(page, item));
    if (results.some((r) => r.finished === null)) throw new Error(`${item.name} never finished`);
    const first = Math.round(median(results.map((r) => r.first)));
    const finished = Math.round(median(results.map((r) => r.finished)));
    console.log(`${item.name.padEnd(16)} first change ${String(first).padStart(5)} ms   finished ${String(finished).padStart(5)} ms`);
  }
}

/** Holds only the tapped page itself, not what was loaded ahead of the tap. */
async function check(page, items) {
  let failed = 0;
  let hold = false;
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    const isTap = headers.rsc && !headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"];
    if (hold && isTap) await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    await route.continue();
  });
  for (const item of items) {
    hold = false;
    await openStart(page, item);
    hold = true;
    const result = page.evaluate(watchTap, { to: item.to.source, timeout: 10_000 });
    await page.locator(item.link).filter({ visible: true }).first().click();
    const { shape, finished } = await result;
    const ok = shape !== null && shape.at <= LIMIT_MS && shape.name === item.shape && finished !== null;
    if (!ok) failed++;
    const seen = shape ? `${shape.name} after ${Math.round(shape.at)} ms` : "no placeholder";
    console.log(`${ok ? "ok  " : "FAIL"} ${item.name.padEnd(16)} ${seen}${ok ? "" : ` (expected ${item.shape} within ${LIMIT_MS} ms)`}`);
  }
  return failed;
}

if (!process.argv.includes("--no-build")) {
  const build = spawnSync("npx", ["next", "build"], { env: process.env, encoding: "utf8" });
  if (build.status !== 0) throw new Error(`The build failed:\n${build.stdout}\n${build.stderr}`);
}
const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
  env: process.env,
  stdio: ["ignore", "ignore", "inherit"],
});
let browser;
try {
  for (let i = 0; ; i++) {
    if (server.exitCode !== null) throw new Error(`The server stopped. Is port ${PORT} in use?`);
    if (await fetch(`${BASE}/auth`).then((r) => r.ok, () => false)) break;
    if (i === 60) throw new Error("The server did not start.");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  browser = await chromium.launch();
  const run = CHECK ? check : time;
  const failed =
    ((await run(await session(browser, "learner@test.local"), LEARNER)) ?? 0) +
    ((await run(await session(browser, "admin@test.local"), ADMIN)) ?? 0);
  if (failed) process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
