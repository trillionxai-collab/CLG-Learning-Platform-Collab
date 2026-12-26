"use client";

import { useEffect, useRef, useState } from "react";
import { recordProgress } from "@/app/(learner)/actions";
import { Icon } from "@/components/ui/Icon";

const PLAYERJS_SRC = "https://assets.mediadelivery.net/playerjs/playerjs-latest.min.js";
const REPORT_EVERY_MS = 15_000;

/** The slice of Player.js this component uses. */
type PlayerJsPlayer = {
  on(event: string, callback: (data?: { seconds?: number; duration?: number }) => void): void;
  setCurrentTime(seconds: number): void;
  getCurrentTime(callback: (seconds: number) => void): void;
};
declare global {
  interface Window {
    playerjs?: { Player: new (iframe: HTMLIFrameElement) => PlayerJsPlayer };
  }
}

function loadPlayerJs(): Promise<void> {
  if (window.playerjs) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${PLAYERJS_SRC}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("Player.js failed to load")));
    if (!existing) {
      script.src = PLAYERJS_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

/**
 * The Bunny Stream embed plus Player.js. `embedUrl` is signed on the server
 * (it expires), so it is only ever passed for lessons the learner may watch.
 *
 * Progress is reported through the `recordProgress` server action on play,
 * every 15 s while playing, and on pause, seek and end. The server decides
 * what counts; this component only says where the player is. On end it
 * reports the full duration. Reports are sent one at a time, in order, and a
 * failed report never interrupts playback. Leaving while the video plays (to
 * another page or app, or closing the tab) sends one last report as a beacon,
 * which the browser delivers even after the page is gone.
 */
export function BunnyPlayer({
  embedUrl,
  lessonId,
  title,
  durationSeconds,
  resumeAt,
}: {
  embedUrl: string;
  lessonId: string;
  title: string;
  durationSeconds: number;
  resumeAt: number;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    let currentTime = resumeAt; // latest `timeupdate`
    let playing = false;
    let queue: Promise<unknown> = Promise.resolve();

    function send(position: number) {
      queue = queue
        .then(() => recordProgress({ lessonId, positionSeconds: Math.floor(position) }))
        .then((result) => {
          if (!active) return;
          if (result.certificateCredentialId) {
            setNotice("Course complete. Your certificate is ready.");
          } else if (result.completed) {
            setNotice("Lesson complete.");
          }
        })
        .catch(() => {});
    }

    function sendLast() {
      if (!playing) return;
      const report = JSON.stringify({ lessonId, positionSeconds: Math.floor(currentTime) });
      navigator.sendBeacon("/api/progress", report);
    }
    // Phones often go straight from hidden to closed, with no `pagehide`.
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") sendLast();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", sendLast);

    loadPlayerJs()
      .then(() => {
        if (!active || !window.playerjs) return;
        const player = new window.playerjs.Player(iframe);
        player.on("ready", () => {
          if (resumeAt > 0) player.setCurrentTime(resumeAt);
          player.on("timeupdate", (data) => {
            if (typeof data?.seconds === "number") currentTime = data.seconds;
          });
          player.on("play", () => {
            playing = true;
            send(currentTime);
            clearInterval(timer);
            timer = setInterval(() => send(currentTime), REPORT_EVERY_MS);
          });
          player.on("pause", () => {
            playing = false;
            clearInterval(timer);
            send(currentTime);
          });
          player.on("seeked", () => player.getCurrentTime((seconds) => send(seconds)));
          player.on("ended", () => {
            playing = false;
            clearInterval(timer);
            send(durationSeconds);
          });
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", sendLast);
      sendLast();
    };
  }, [lessonId, durationSeconds, resumeAt]);

  return (
    <>
      <div className="relative aspect-video overflow-hidden rounded-md bg-on-surface">
        <iframe
          ref={iframeRef}
          src={embedUrl}
          title={title}
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
      {notice && (
        <p
          role="status"
          className="flex items-center gap-gutter-xs rounded-md bg-success-container px-gutter-md py-gutter-sm font-label text-label-lg text-on-success-container"
        >
          <Icon name="workspace_premium" className="text-title-md" />
          {notice}
        </p>
      )}
    </>
  );
}
