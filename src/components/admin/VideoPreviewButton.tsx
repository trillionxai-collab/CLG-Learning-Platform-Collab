"use client";

import { useState } from "react";
import { adminVideoUrl } from "@/app/admin/actions";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

/**
 * Play button for admins: opens the lesson's video in a dialog, drafts too.
 * The signed player link is asked for on click (it lasts an hour), and the
 * dialog records no progress. `overlay` covers a thumbnail; `icon` is a
 * small round button for a table row.
 */
export function VideoPreviewButton({
  lessonId,
  title,
  ready,
  variant = "overlay",
}: {
  lessonId: string;
  title: string;
  /** False while Bunny has no finished video: the button is disabled. */
  ready: boolean;
  variant?: "overlay" | "icon";
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function play() {
    setOpen(true);
    setUrl(null);
    setError("");
    try {
      const result = await adminVideoUrl(lessonId);
      if (result.ok) setUrl(result.url);
      else setError(result.error);
    } catch {
      setError("Could not load the video. Please try again.");
    }
  }

  const label = ready ? `Play ${title}` : `${title}: no finished video yet`;
  return (
    <>
      {variant === "overlay" ? (
        <button
          type="button"
          aria-label={label}
          title={ready ? "Play" : "No finished video yet"}
          disabled={!ready}
          onClick={() => void play()}
          className="absolute inset-0 flex items-center justify-center bg-on-surface/0 text-surface transition-colors hover:bg-on-surface/30 disabled:cursor-not-allowed"
        >
          {ready && (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-on-surface/70">
              <Icon name="play_arrow" filled className="text-title-md" />
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          aria-label={label}
          title={ready ? "Play" : "No finished video yet"}
          disabled={!ready}
          onClick={() => void play()}
          className="inline-flex shrink-0 rounded-full p-gutter-xs text-primary hover:bg-surface-container disabled:text-on-surface-variant disabled:opacity-40"
        >
          <Icon name="play_circle" className="text-title-md" />
        </button>
      )}
      <Modal open={open} title={title} wide onClose={() => setOpen(false)}>
        <div className="relative aspect-video overflow-hidden rounded-md bg-on-surface">
          {url ? (
            <iframe
              src={url}
              title={title}
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 h-full w-full border-0"
            />
          ) : (
            <p
              role={error ? "alert" : "status"}
              className="absolute inset-0 flex items-center justify-center p-gutter-md text-center font-body text-body-md text-surface"
            >
              {error || "Loading the video…"}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
