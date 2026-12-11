"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteLesson, reorderLessons, saveLesson } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileUploader } from "@/components/admin/FileUploader";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { AdminLesson } from "@/lib/admin-content";
import { formatClock } from "@/lib/format";

const number = new Intl.NumberFormat("en-IN");

function statusLine(lesson: AdminLesson): string {
  const views = `${number.format(lesson.views)} ${lesson.views === 1 ? "view" : "views"}`;
  return lesson.status === "published"
    ? `Published • ${views} • ${lesson.attachments}`
    : `Unpublished • Draft • ${lesson.attachments}`;
}

function LessonEditor({ lesson, courseId, onDone }: { lesson: AdminLesson; courseId: string; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(lesson.title);
  const [description, setDescription] = useState(lesson.description);
  const [status, setStatus] = useState(lesson.status);
  const [thumbnailPath, setThumbnailPath] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setSaving(true);
    try {
      const result = await saveLesson({
        id: lesson.id,
        title,
        description,
        status,
        isFreePreview: lesson.isFreePreview,
        thumbnail: thumbnailPath ? { path: thumbnailPath, sourcePath: null, crop: null } : undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onDone();
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-gutter-md border-t border-outline-variant bg-surface-container-low p-gutter-md"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field label="Video Title" htmlFor={`edit-title-${lesson.id}`}>
        <input
          id={`edit-title-${lesson.id}`}
          required
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </Field>
      <Field label="Description" htmlFor={`edit-description-${lesson.id}`}>
        <textarea
          id={`edit-description-${lesson.id}`}
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>
      <Field label="Status" htmlFor={`edit-status-${lesson.id}`}>
        <select
          id={`edit-status-${lesson.id}`}
          value={status}
          onChange={(event) => setStatus(event.target.value as "draft" | "published")}
          className={fieldClass}
        >
          <option value="draft">Unpublished (Draft)</option>
          <option value="published">Published</option>
        </select>
      </Field>
      <FileUploader
        label="Thumbnail"
        bucket="thumbnails"
        folder={courseId}
        accept="image/jpeg,image/png,image/webp"
        maxBytes={2 * 1024 * 1024}
        hint="JPG, PNG or WebP up to 2 MB"
        onUploaded={(file) => setThumbnailPath(file.path)}
        onCleared={() => setThumbnailPath(undefined)}
        onBusyChange={setBusy}
      />
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-gutter-sm">
        <button type="button" onClick={onDone} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" disabled={saving || busy} className={primaryButton}>
          Save Video
        </button>
      </div>
    </form>
  );
}

/**
 * AD2d's video list: reorder with the arrows then "Save Changes", choose the
 * free preview (one per course), edit details inline, delete a video.
 */
export function LessonList({
  courseId,
  lessons,
  editId = null,
}: {
  courseId: string;
  lessons: AdminLesson[];
  /** A lesson to open for editing on load (the library's edit link). */
  editId?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [order, setOrder] = useState(lessons.map((l) => l.id));
  const [editing, setEditing] = useState<string | null>(editId);
  const [deleting, setDeleting] = useState<AdminLesson | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const byId = new Map(lessons.map((l) => [l.id, l]));
  const ordered = order.flatMap((id) => byId.get(id) ?? []);
  const dirty = order.some((id, index) => id !== lessons[index]?.id);

  function move(index: number, delta: -1 | 1) {
    const next = [...order];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setOrder(next);
    setMessage("");
  }

  function run(task: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: () => void) {
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await task();
        if (!result.ok) {
          setError(result.error);
          return;
        }
        done?.();
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  const toggleFreePreview = (lesson: AdminLesson) =>
    run(() =>
      saveLesson({
        id: lesson.id,
        title: lesson.title,
        description: lesson.description,
        status: lesson.status,
        isFreePreview: !lesson.isFreePreview,
      }),
    );

  return (
    <section aria-label="Course videos" className="flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-sm text-on-surface">Course Videos ({lessons.length})</h2>
          <p className="font-body text-body-sm text-on-surface-variant">
            Reorder videos, pick an optional free preview, or remove videos from this course
          </p>
        </div>
        <button
          type="button"
          disabled={!dirty || pending}
          onClick={() =>
            run(
              () => reorderLessons({ courseId, orderedIds: order }),
              () => setMessage("Order saved"),
            )
          }
          className={primaryButton}
        >
          Save Changes
        </button>
      </div>

      {message && (
        <p role="status" className="font-body text-body-md text-success">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}

      {ordered.length === 0 ? (
        <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
          No videos yet. Use Add Video to upload the first one.
        </p>
      ) : (
        <ol className="divide-y divide-outline-variant overflow-hidden rounded-md border border-outline-variant">
          {ordered.map((lesson, index) => (
            <li key={lesson.id} id={`lesson-${lesson.id}`}>
              <div className="flex flex-wrap items-center gap-gutter-sm p-gutter-md md:flex-nowrap">
                <div className="flex flex-col">
                  <button
                    type="button"
                    aria-label={`Move ${lesson.title} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    className="rounded-full p-0.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-30"
                  >
                    <Icon name="arrow_upward" className="text-title-md" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${lesson.title} down`}
                    disabled={index === ordered.length - 1}
                    onClick={() => move(index, 1)}
                    className="rounded-full p-0.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-30"
                  >
                    <Icon name="arrow_downward" className="text-title-md" />
                  </button>
                </div>
                <span className="w-5 text-center font-label text-label-lg tabular-nums text-on-surface-variant">
                  {index + 1}
                </span>
                <Thumbnail path={lesson.thumbnail?.path ?? null} alt="" className="w-28 shrink-0 rounded-sm">
                  <span className="absolute bottom-1 right-1 rounded-sm bg-on-surface/80 px-1 font-mono text-mono-sm tabular-nums text-surface">
                    {lesson.durationSeconds > 0 ? formatClock(lesson.durationSeconds) : "--:--"}
                  </span>
                </Thumbnail>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-title text-title-sm text-on-surface">{lesson.title}</p>
                  <p className="font-body text-body-sm tabular-nums text-on-surface-variant">{statusLine(lesson)}</p>
                </div>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => toggleFreePreview(lesson)}
                  className={`shrink-0 rounded-full px-gutter-md py-gutter-xs font-label text-label-md ${
                    lesson.isFreePreview
                      ? "bg-primary-container text-on-primary-container"
                      : "border border-outline-variant text-on-surface hover:bg-surface-container"
                  }`}
                >
                  {lesson.isFreePreview ? "Free Preview Active" : "Set as Free Preview"}
                </button>
                <button
                  type="button"
                  aria-label={`Edit ${lesson.title}`}
                  onClick={() => setEditing(editing === lesson.id ? null : lesson.id)}
                  className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
                >
                  <Icon name="edit" className="text-title-md" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${lesson.title}`}
                  onClick={() => setDeleting(lesson)}
                  className="rounded-full p-gutter-xs text-error hover:bg-error-container"
                >
                  <Icon name="delete" className="text-title-md" />
                </button>
              </div>
              {editing === lesson.id && (
                <LessonEditor lesson={lesson} courseId={courseId} onDone={() => setEditing(null)} />
              )}
            </li>
          ))}
        </ol>
      )}

      <Modal open={deleting !== null} title="Delete this video?" onClose={() => setDeleting(null)}>
        <p className="font-body text-body-md text-on-surface-variant">
          {deleting?.title} will be removed from this course and deleted from Bunny. This cannot be undone.
        </p>
        {error && (
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-gutter-sm">
          <button type="button" onClick={() => setDeleting(null)} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const target = deleting;
              if (target) run(() => deleteLesson(target.id), () => setDeleting(null));
            }}
            className="rounded-full bg-error px-gutter-lg py-gutter-sm font-label text-label-lg text-on-error disabled:opacity-50"
          >
            Delete video
          </button>
        </div>
      </Modal>
    </section>
  );
}
