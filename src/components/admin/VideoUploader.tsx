"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createLessonUpload, resignLessonUpload, saveLesson } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileUploader } from "@/components/admin/FileUploader";
import { Icon } from "@/components/ui/Icon";
import type { SignedUpload } from "@/lib/cloudinary";
import { createChunkedUpload } from "@/lib/cloudinary-upload";
import { formatBytes } from "@/lib/format";

type Phase = "idle" | "uploading" | "interrupted" | "done";

/**
 * AD2b: the new-video form. Choosing the video asks the server for the draft
 * lesson and a signed upload (`createLessonUpload`), then sends the file
 * straight to Cloudinary in 6 MB chunks; the server never sees the bytes. A
 * dropped connection is retried automatically and, if it stays down, "Resume
 * upload" (or the browser coming back online) gets a fresh signature
 * (`resignLessonUpload`) and continues from the first chunk not yet sent.
 */
export function VideoUploader({ courseId, courseTitle }: { courseId: string; courseTitle: string }) {
  const router = useRouter();
  const upload = useRef<ReturnType<typeof createChunkedUpload> | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [freePreview, setFreePreview] = useState(false);
  const [thumbnailPath, setThumbnailPath] = useState<string | undefined>();
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [thumbBusy, setThumbBusy] = useState(false);

  // When the network comes back, carry on with an interrupted upload.
  useEffect(() => {
    const resume = () => {
      if (phase === "interrupted") void resumeUpload();
    };
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  });

  // Sends the file (or the rest of it) and shows how it ended.
  async function send(signed: SignedUpload) {
    try {
      await upload.current?.start(signed);
      setPercent(100);
      setPhase("done");
    } catch (e) {
      setPhase("interrupted");
      setError(`Upload interrupted: ${e instanceof Error ? e.message : "network error"}`);
    }
  }

  async function resumeUpload() {
    if (!lessonId) return;
    setError("");
    setPhase("uploading");
    let signed: Awaited<ReturnType<typeof resignLessonUpload>>;
    try {
      signed = await resignLessonUpload(lessonId);
    } catch {
      signed = { ok: false, error: "network error" };
    }
    if (!signed.ok) {
      setPhase("interrupted");
      setError(`Upload interrupted: ${signed.error}`);
      return;
    }
    await send(signed.upload);
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setError("");
    if (!title.trim()) {
      setError("Enter a video title first.");
      return;
    }
    setFile({ name: chosen.name, size: chosen.size });
    setPercent(0);
    setPhase("uploading");

    let created: Awaited<ReturnType<typeof createLessonUpload>>;
    try {
      created = await createLessonUpload({ courseId, title: title.trim() });
    } catch {
      created = { ok: false, error: "Could not start the upload. Please try again." };
    }
    if (!created.ok) {
      setError(created.error);
      setPhase("idle");
      return;
    }
    setLessonId(created.lessonId);

    upload.current = createChunkedUpload(chosen, { onProgress: setPercent });
    await send(created.upload);
  }

  async function save(status: "draft" | "published") {
    if (!lessonId) return;
    setError("");
    setSaving(true);
    try {
      const result = await saveLesson({
        id: lessonId,
        title: title.trim() || "Untitled video",
        description,
        status,
        isFreePreview: freePreview,
        thumbnailPath,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/admin/content/courses/${courseId}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const canSave = phase === "done" && !saving && !thumbBusy;

  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-gutter-lg rounded-md border border-outline-variant p-gutter-lg"
    >
      <p className="font-body text-body-md text-on-surface-variant">
        Adding to <span className="font-title text-title-sm text-on-surface">{courseTitle}</span>
      </p>

      <Field label="Video Title" htmlFor="video-title">
        <input
          id="video-title"
          value={title}
          maxLength={120}
          disabled={phase !== "idle"}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <Field label="Description" htmlFor="video-description">
        <textarea
          id="video-description"
          value={description}
          maxLength={2000}
          rows={3}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <Field label="Video file" htmlFor="video-file">
        <input
          id="video-file"
          type="file"
          accept="video/*"
          disabled={phase !== "idle"}
          onChange={(event) => void choose(event.target.files?.[0])}
          className="font-body text-body-md text-on-surface file:mr-gutter-md file:rounded-full file:border-0 file:bg-surface-container file:px-gutter-md file:py-gutter-sm file:font-label file:text-label-lg"
        />
        {file && (
          <div className="flex items-center gap-gutter-sm rounded-md bg-surface-container-low p-gutter-sm">
            <Icon name="movie" className="text-title-md text-on-surface-variant" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-title text-title-sm text-on-surface">{file.name}</p>
              <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                {formatBytes(file.size)} •{" "}
                {phase === "done" ? "Upload complete (100%)" : phase === "interrupted" ? `Paused at ${percent}%` : `Uploading ${percent}%`}
              </p>
              {phase !== "done" && (
                <div
                  role="progressbar"
                  aria-label="Video upload"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-gutter-xs h-1 overflow-hidden rounded-full bg-surface-container-high"
                >
                  <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
                </div>
              )}
            </div>
            {phase === "interrupted" && (
              <button
                type="button"
                onClick={() => void resumeUpload()}
                className="rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container"
              >
                Resume upload
              </button>
            )}
          </div>
        )}
      </Field>

      <FileUploader
        label="Thumbnail"
        bucket="thumbnails"
        folder={courseId}
        accept="image/jpeg,image/png,image/webp"
        maxBytes={2 * 1024 * 1024}
        hint="JPG, PNG or WebP up to 2 MB"
        onUploaded={(uploaded) => setThumbnailPath(uploaded.path)}
        onCleared={() => setThumbnailPath(undefined)}
        onBusyChange={setThumbBusy}
      />

      <label className="flex items-center justify-between gap-gutter-md rounded-md bg-surface-container-low p-gutter-md">
        <span>
          <span className="block font-title text-title-sm text-on-surface">Free Preview Video (Optional)</span>
          <span className="block font-body text-body-sm text-on-surface-variant">
            Non-enrolled learners can watch it as a course preview. One per course.
          </span>
        </span>
        <input
          type="checkbox"
          checked={freePreview}
          onChange={(event) => setFreePreview(event.target.checked)}
          aria-label="Free Preview Video (Optional)"
          className="h-5 w-5 accent-primary"
        />
      </label>

      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-gutter-sm">
        <button
          type="button"
          disabled={!canSave}
          onClick={() => void save("draft")}
          className={secondaryButton}
        >
          Save as Unpublished
        </button>
        <button
          type="button"
          disabled={!canSave}
          onClick={() => void save("published")}
          className={primaryButton}
        >
          Publish Video
        </button>
      </div>
    </form>
  );
}
