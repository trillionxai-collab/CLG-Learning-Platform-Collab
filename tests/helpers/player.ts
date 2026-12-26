import type { Page } from "@playwright/test";

type Handlers = Record<string, Array<(data?: object) => void>>;

/**
 * A stand-in for Bunny's Player.js: the page gets a player that does nothing
 * on its own, and `emit` plays the part of the video ("play", "timeupdate"
 * with `{ seconds }`, "pause", "ended"). Call it before opening the lesson;
 * `emit` waits until the page listens, and sends "ready" first.
 */
export async function fakePlayer(page: Page) {
  await page.route(/player\.mediadelivery\.net/, (route) => route.fulfill({ contentType: "text/html", body: "" }));
  await page.route(/assets\.mediadelivery\.net/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        window.playerjs = {
          Player: function () {
            const handlers = (window.fakePlayerHandlers = {});
            this.on = (event, callback) => { (handlers[event] ??= []).push(callback); };
            this.setCurrentTime = (seconds) => { window.fakePlayerPosition = seconds; };
            this.getCurrentTime = (callback) => callback(0);
          },
        };
      `,
    }),
  );
  return {
    /** Where the page asked the video to start, in seconds. */
    position: () => page.evaluate(() => (window as never as { fakePlayerPosition?: number }).fakePlayerPosition ?? 0),
    async emit(event: string, data?: object) {
      const handlersOf = "fakePlayerHandlers";
      await page.waitForFunction((key) => (window as never as Record<string, Handlers>)[key]?.ready, handlersOf);
      await page.evaluate(
        ([key, name, payload]) => {
          const handlers = (window as never as Record<string, Handlers>)[key as string];
          if (!handlers.play) handlers.ready.forEach((callback) => callback());
          (handlers[name as string] ?? []).forEach((callback) => callback(payload as object | undefined));
        },
        [handlersOf, event, data] as const,
      );
    },
  };
}
