"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Upload } from "tus-js-client";
import { createLessonUpload, lessonResources, saveLesson } from "@/app/admin/actions";
import { DraftNotice } from "@/components/admin/DraftNotice";
import { DropZone } from "@/components/admin/DropZone";
import { Field, fieldClass, labelClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileCard } from "@/components/admin/FileCard";
import { ImagePicker } from "@/components/admin/ImagePicker";
import { ToggleCard } from "@/components/admin/ToggleCard";
import { UploadPageLayout } from "@/components/admin/UploadPageLayout";
import { useDraft } from "@/components/admin/useDraft";
import { useLeaveWarning } from "@/components/admin/useLeaveWarning";
import { Icon } from "@/components/ui/Icon";
import type { LessonResource } from "@/lib/admin-content";
import { formatClock } from "@/lib/format";
import type { PendingImage } from "@/lib/image-crop";
import { startBunnyUpload } from "@/lib/bunny-tus";
import { saveWithImage } from "@/lib/thumbnail-upload";

type Phase = "idle" | "uploading" | "interrupted" | "done";
type NewVideoFields = { title: string; description: string; freePreview: boolean; courseId?: string };

const TYPE_ICON: Record<string, string> = {
  pdf: "picture_as_pdf",
  poster: "image",
  worksheet: "assignment",
  audio: "headphones",
};
const smallPrimary =
  "rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-50";

/** The video's first frame; reports its length once the metadata is in. */
function VideoPreview({ file, onDuration }: { file: File; onDuration: (seconds: number) => void }) {
  const ref = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video) return;
      const url = URL.createObjectURL(file);
      video.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );
  return (
    <video
      ref={ref}
      preload="metadata"
      muted
      playsInline
      aria-hidden
      onLoadedMetadata={(event) => {
        const seconds = event.currentTarget.duration;
        if (Number.isFinite(seconds)) onDuration(seconds);
      }}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

/**
 * AD2b: the new-video form. Choosing the video asks the server for a Bunny
 * video and a signed upload (`createLessonUpload`), then sends the file
 * straight to Bunny with tus; the server never sees the bytes. A dropped
 * connection is retried automatically and, if it stays down, "Resume upload"
 * (or the browser coming back online) continues the same upload from where
 * Bunny stopped. The course can be switched until the upload starts, since
 * that is when the lesson is created in it.
 */
export function VideoUploader({
  courseId: pageCourseId,
  courses,
}: {
  courseId: string;
  courses: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(pageCourseId);
  const upload = useRef<Upload | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [freePreview, setFreePreview] = useState(false);
  const [image, setImage] = useState<PendingImage | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [file, setFile] = useState<{ file: File } | null>(null);
  const [duration, setDuration] = useState(0);
  const [resources, setResources] = useState<LessonResource[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Before the upload starts, the typed fields are kept across a refresh.
  // Once it starts the lesson exists, so the draft is dropped (a restored one
  // would create a second lesson) and leaving the page asks first instead.
  const fields: NewVideoFields = { title, description, freePreview, courseId };
  const draft = useDraft<NewVideoFields>({
    form: "lesson-new",
    id: pageCourseId,
    baseUpdatedAt: null,
    fields,
    image,
    dirty:
      phase === "idle" &&
      (image !== null || title !== "" || description !== "" || freePreview || courseId !== pageCourseId),
    onRestore: ({ fields: f, image: i }) => {
      if (f.courseId && courses.some((c) => c.id === f.courseId)) setCourseId(f.courseId);
      setTitle(f.title);
      setDescription(f.description);
      setFreePreview(f.freePreview);
      setImage(i);
    },
  });
  useLeaveWarning(phase === "uploading" || phase === "interrupted");

  // When the network comes back, carry on with an interrupted upload.
  useEffect(() => {
    const resume = () => {
      if (phase === "interrupted") resumeUpload();
    };
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  });

  // Resources attached in another tab ("+ Attach Resource") show when this tab gets focus again.
  useEffect(() => {
    if (!lessonId) return;
    const load = () => {
      lessonResources(lessonId)
        .then(setResources)
        .catch(() => {});
    };
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [lessonId]);

  function resumeUpload() {
    setError("");
    setPhase("uploading");
    upload.current?.start(); // continues the same tus upload from Bunny's offset
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setError("");
    if (!title.trim()) {
      setError("Enter a video title first.");
      return;
    }
    setFile({ file: chosen });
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
      setFile(null);
      setPhase("idle");
      return;
    }
    setLessonId(created.lessonId);

    upload.current = await startBunnyUpload(chosen, title.trim(), created.tus, {
      progress: setPercent,
      error: (message) => {
        setPhase("interrupted");
        setError(`Upload interrupted: ${message}`);
      },
      success: () => {
        setPercent(100);
        setPhase("done");
      },
    });
  }

  async function save(status: "draft" | "published") {
    if (!lessonId) return;
    setError("");
    setSaving(true);
    try {
      const id = lessonId;
      const result = await saveWithImage(image, courseId, (thumbnail) =>
        saveLesson({
          id,
          title: title.trim() || "Untitled video",
          description,
          status,
          isFreePreview: freePreview,
          thumbnail,
        }),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await draft.clear();
      router.push(`/admin/content/courses/${courseId}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const canSave = phase === "done" && !saving;
  const state = phase === "idle" ? "uploading" : phase;

  return (
    <UploadPageLayout
      title="Upload Video & Resource"
      backHref={`/admin/content/courses/${pageCourseId}`}
      backLabel="Back to course videos"
      actions={
        <>
          <button type="button" disabled={!canSave} onClick={() => void save("draft")} className={secondaryButton}>
            Save as Unpublished
          </button>
          <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
            Publish Video
          </button>
        </>
      }
      mobileAction={
        <button type="button" disabled={!canSave} onClick={() => void save("published")} className={smallPrimary}>
          Publish
        </button>
      }
      footer={
        <>
          <button type="button" disabled={!canSave} onClick={() => void save("draft")} className={secondaryButton}>
            Save Unpublished
          </button>
          <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
            Publish Now
          </button>
        </>
      }
      aside={
        file ? (
          <FileCard
            name={file.file.name}
            sizeBytes={file.file.size}
            icon="movie"
            media={<VideoPreview file={file.file} onDuration={setDuration} />}
            badge={duration ? formatClock(duration) : undefined}
            percent={percent}
            state={state}
            onResume={resumeUpload}
          />
        ) : (
          <DropZone
            id="video-file"
            label="Video file"
            accept="video/*"
            title="Drop a video or click to browse"
            hint="MP4, MOV or WebM. Enter the title first."
            icon="video_call"
            onFile={(chosen) => void choose(chosen)}
          />
        )
      }
    >
      {draft.restored && phase === "idle" && (
        <DraftNotice
          savedAt={draft.restored.savedAt}
          stale={false}
          onDiscard={() => {
            void draft.discard();
            setTitle("");
            setDescription("");
            setFreePreview(false);
            setImage(null);
            setCourseId(pageCourseId);
          }}
        />
      )}
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}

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
          rows={4}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <Field label="Topic / Course" htmlFor="video-course">
        <select
          id="video-course"
          value={courseId}
          disabled={phase !== "idle"}
          onChange={(event) => setCourseId(event.target.value)}
          className={fieldClass}
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </select>
      </Field>

      <ImagePicker label="Thumbnail" current={null} pending={image} onChange={setImage} />

      <section aria-labelledby="lesson-resources" className="flex flex-col gap-gutter-sm">
        <h2 id="lesson-resources" className={labelClass}>
          Lesson Resources (PDFs &amp; Guides)
        </h2>
        {resources.length > 0 && (
          <ul className="flex flex-col divide-y divide-outline-variant rounded-md border border-outline-variant">
            {resources.map((resource) => (
              <li key={resource.id} className="flex items-center gap-gutter-sm p-gutter-sm">
                <Icon name={TYPE_ICON[resource.type] ?? "description"} className="text-title-md text-on-surface-variant" />
                <span className="min-w-0 flex-1 truncate font-body text-body-md text-on-surface">{resource.title}</span>
              </li>
            ))}
          </ul>
        )}
        {lessonId ? (
          <a
            href={`/admin/content/resources/new?courseId=${courseId}&lessonId=${lessonId}`}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-gutter-xs self-start rounded-full border border-dashed border-outline px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-low"
          >
            <Icon name="add" className="text-title-sm" />
            Attach Resource
          </a>
        ) : (
          <p className="font-body text-body-sm text-on-surface-variant">Upload the video first to attach resources.</p>
        )}
      </section>

      <ToggleCard
        label="Free Preview Video (Optional)"
        description="Non-enrolled learners can watch it as a course preview. One per course."
        checked={freePreview}
        onChange={setFreePreview}
      />
    </UploadPageLayout>
  );
}
