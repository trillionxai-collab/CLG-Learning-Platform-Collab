"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Upload } from "tus-js-client";
import {
  discardVideoUpload,
  finishVideoReplacement,
  lessonVideoInfo,
  startVideoReplacement,
} from "@/app/admin/actions";
import { DropZone } from "@/components/admin/DropZone";
import { labelClass } from "@/components/admin/Field";
import { FileCard } from "@/components/admin/FileCard";
import { useLeaveWarning } from "@/components/admin/useLeaveWarning";
import { startBunnyUpload } from "@/lib/bunny-tus";
import { formatClock } from "@/lib/format";

const small =
  "self-start rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-on-surface hover:bg-surface-container";

type Info = { encodeProgress: number; length: number } | "error" | null;
type Running = { file: File; percent: number; phase: "uploading" | "interrupted" };

/**
 * The lesson editor's video file: shows what Bunny has, and adds a missing
 * file or replaces it. The file goes to a new Bunny video; only when it is
 * fully uploaded does the lesson switch to it (and the old video is deleted).
 * Leaving the editor during the upload drops the new video.
 */
export function LessonVideoFile({
  lessonId,
  title,
  onReplaced,
}: {
  lessonId: string;
  title: string;
  onReplaced: (unpublished: boolean) => void;
}) {
  const inputId = useId();
  const [info, setInfo] = useState<Info>(null);
  const [picking, setPicking] = useState(false);
  const [running, setRunning] = useState<Running | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const upload = useRef<Upload | null>(null);
  const newVideo = useRef<string | null>(null);
  useLeaveWarning(running !== null);

  useEffect(() => {
    let alive = true;
    lessonVideoInfo(lessonId)
      .then((result) => alive && setInfo(result.ok ? result : "error"))
      .catch(() => alive && setInfo("error"));
    return () => {
      alive = false;
    };
  }, [lessonId]);

  // Closing the editor mid-upload: stop it and delete the unused Bunny video.
  useEffect(
    () => () => {
      const videoId = newVideo.current;
      if (!videoId) return;
      void upload.current?.abort();
      void discardVideoUpload(videoId).catch(() => {});
    },
    [],
  );

  async function finish(videoId: string) {
    try {
      const result = await finishVideoReplacement({ lessonId, videoId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      newVideo.current = null;
      setRunning(null);
      setInfo({ encodeProgress: 0, length: 0 });
      setMessage(
        result.unpublished
          ? "New video uploaded. Bunny is processing it, and the video is Unpublished until you publish it again."
          : "New video uploaded. Bunny is processing it; publish the video when it's ready.",
      );
      onReplaced(result.unpublished);
    } catch {
      setError("Something went wrong. Please try again.");
    }
  }

  async function choose(file: File) {
    setError("");
    setMessage("");
    setPicking(false);
    setRunning({ file, percent: 0, phase: "uploading" });
    try {
      const started = await startVideoReplacement(lessonId);
      if (!started.ok) {
        setError(started.error);
        setRunning(null);
        return;
      }
      newVideo.current = started.videoId;
      upload.current = await startBunnyUpload(file, title, started.tus, {
        progress: (percent) => setRunning((r) => r && { ...r, percent }),
        error: (text) => {
          setRunning((r) => r && { ...r, phase: "interrupted" });
          setError(`Upload interrupted: ${text}`);
        },
        success: () => void finish(started.videoId),
      });
    } catch {
      setRunning(null);
      setError("Could not start the upload. Please try again.");
    }
  }

  function resume() {
    setError("");
    setRunning((r) => r && { ...r, phase: "uploading" });
    upload.current?.start();
  }

  const ready = info !== null && info !== "error" && info.encodeProgress === 100;
  const state =
    info === null
      ? "Checking the video…"
      : info === "error"
        ? "Could not check the video with Bunny."
        : ready
          ? `Video ready • ${formatClock(info.length)}`
          : "No finished video yet. If you uploaded one, it may still be processing; otherwise add the file.";

  return (
    <section role="group" aria-label="Video file" className="flex flex-col gap-gutter-xs">
      <p className={labelClass}>Video file</p>
      {running ? (
        <FileCard
          name={running.file.name}
          sizeBytes={running.file.size}
          icon="movie"
          percent={running.percent}
          state={running.phase}
          onResume={resume}
        />
      ) : (
        <>
          <p className="font-body text-body-sm text-on-surface-variant">{message || state}</p>
          {picking ? (
            <>
              <DropZone
                id={inputId}
                label="Video file"
                accept="video/*"
                title="Drop a video or click to browse"
                hint="MP4, MOV or WebM. The current video stays until this one is uploaded."
                icon="video_call"
                compact
                onFile={(file) => void choose(file)}
              />
              <button type="button" onClick={() => setPicking(false)} className={small}>
                Keep the current video
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setPicking(true)} className={small}>
              {ready ? "Replace video" : "Add video file"}
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
