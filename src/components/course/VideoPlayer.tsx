"use client";

import { useEffect, useRef, useState } from "react";
import { recordProgress } from "@/app/(learner)/actions";
import { Icon } from "@/components/ui/Icon";

const REPORT_EVERY_MS = 15_000;

/**
 * The lesson video. `src` is a signed Cloudinary URL made on the server (the
 * video is private), so it is only ever passed for lessons the learner may
 * watch.
 *
 * Progress is reported through the `recordProgress` server action on play,
 * every 15 s while playing, and on pause, seek and end. The server decides
 * what counts; this component only says where the player is. On end it
 * reports the full duration. Reports are sent one at a time, in order, and a
 * failed report never interrupts playback.
 */
export function VideoPlayer({
  src,
  lessonId,
  title,
  durationSeconds,
  resumeAt,
}: {
  src: string;
  lessonId: string;
  title: string;
  durationSeconds: number;
  resumeAt: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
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

    const onLoaded = () => {
      if (resumeAt > 0) video.currentTime = resumeAt;
    };
    const onPlay = () => {
      send(video.currentTime);
      clearInterval(timer);
      timer = setInterval(() => send(video.currentTime), REPORT_EVERY_MS);
    };
    const onPause = () => {
      clearInterval(timer);
      if (!video.ended) send(video.currentTime); // `ended` reports the full duration
    };
    const onSeeked = () => send(video.currentTime);
    const onEnded = () => {
      clearInterval(timer);
      send(durationSeconds);
    };
    const handlers: Array<[string, () => void]> = [
      ["loadedmetadata", onLoaded],
      ["play", onPlay],
      ["pause", onPause],
      ["seeked", onSeeked],
      ["ended", onEnded],
    ];
    for (const [event, handler] of handlers) video.addEventListener(event, handler);
    // The metadata can arrive before this effect runs.
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) onLoaded();

    return () => {
      active = false;
      clearInterval(timer);
      for (const [event, handler] of handlers) video.removeEventListener(event, handler);
    };
  }, [lessonId, durationSeconds, resumeAt]);

  return (
    <>
      <div className="relative aspect-video overflow-hidden rounded-md bg-on-surface">
        <video
          ref={videoRef}
          src={src}
          title={title}
          aria-label={title}
          controls
          playsInline
          preload="metadata"
          controlsList="nodownload"
          className="absolute inset-0 h-full w-full"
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
