"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteLesson, saveLesson, setFreePreview, setPublished } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { DiscardConfirm, DraftChip, DraftNotice } from "@/components/admin/DraftNotice";
import { ImagePicker } from "@/components/admin/ImagePicker";
import { LessonResources } from "@/components/admin/LessonResources";
import { LessonVideoFile } from "@/components/admin/LessonVideoFile";
import { PublishToggle } from "@/components/admin/PublishToggle";
import { VideoPreviewButton } from "@/components/admin/VideoPreviewButton";
import { VideoStateNote } from "@/components/admin/VideoStateNote";
import { WithVideoState } from "@/components/admin/WithVideoState";
import { isStale, useDraft } from "@/components/admin/useDraft";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { AdminLesson } from "@/lib/admin-content";
import { videoLength } from "@/lib/content-utils";
import { formatClock } from "@/lib/format";
import type { PendingImage } from "@/lib/image-crop";
import { saveWithImage } from "@/lib/thumbnail-upload";

const number = new Intl.NumberFormat("en-IN");

export type CourseChoice = { id: string; title: string };
type LessonFields = { title: string; description: string; courseId?: string };

function LessonEditor({
  lesson,
  courseId,
  courses,
  onDone,
}: {
  lesson: AdminLesson;
  courseId: string;
  courses: CourseChoice[];
  onDone: () => void;
}) {
  const router = useRouter();
  const server: LessonFields = { title: lesson.title, description: lesson.description, courseId };
  const [title, setTitle] = useState(server.title);
  const [description, setDescription] = useState(server.description);
  const [targetId, setTargetId] = useState(courseId);
  const [image, setImage] = useState<PendingImage | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const fields: LessonFields = { title, description, courseId: targetId };
  const moving = targetId !== courseId;
  const target = courses.find((c) => c.id === targetId);
  const dirty = image !== null || JSON.stringify(fields) !== JSON.stringify(server);
  const draft = useDraft<LessonFields>({
    form: "lesson",
    id: lesson.id,
    baseUpdatedAt: lesson.updatedAt,
    fields,
    image,
    dirty,
    onRestore: ({ fields: f, image: i }) => {
      setTitle(f.title);
      setDescription(f.description);
      if (f.courseId && courses.some((c) => c.id === f.courseId)) setTargetId(f.courseId);
      setImage(i);
    },
  });

  function reset() {
    setTitle(server.title);
    setDescription(server.description);
    setTargetId(courseId);
    setImage(null);
  }

  /**
   * Saves the details (the status stays as it is: the row's switch owns it).
   * `publish` then publishes too; if Bunny is not done, the details are still
   * saved and the editor stays open to say so. Moving to another course
   * opens that course's page afterwards, where the video now is.
   */
  async function submit(publish: boolean) {
    setError("");
    setSaving(true);
    try {
      const result = await saveWithImage(image, courseId, (thumbnail) =>
        saveLesson({
          id: lesson.id,
          title,
          description,
          isFreePreview: lesson.isFreePreview,
          thumbnail,
          ...(moving ? { courseId: targetId } : {}),
        }),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await draft.clear();
      setImage(null);
      if (publish) {
        const published = await setPublished({ kind: "lesson", id: lesson.id, status: "published" });
        if (!published.ok) {
          setError(`Saved, but not published yet: ${published.error}.`);
          if (moving) router.push(`/admin/content/courses/${targetId}?edit=${lesson.id}`);
          else router.refresh();
          return;
        }
      }
      if (moving) {
        router.push(`/admin/content/courses/${targetId}`);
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
        void submit(false);
      }}
    >
      {draft.restored && (
        <DraftNotice
          savedAt={draft.restored.savedAt}
          stale={isStale(draft.restored, lesson.updatedAt)}
          onDiscard={() => {
            void draft.discard();
            reset();
          }}
        />
      )}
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
      <Field label="Topic / Course" htmlFor={`edit-course-${lesson.id}`}>
        <select
          id={`edit-course-${lesson.id}`}
          value={targetId}
          onChange={(event) => setTargetId(event.target.value)}
          className={fieldClass}
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </select>
      </Field>
      {moving && (
        <p className="font-body text-body-sm text-on-surface-variant">
          Saving moves this video to the end of {target?.title ?? "that course"}, with its attached resources.
          {lesson.isFreePreview && " It will no longer be this course's free preview."}
        </p>
      )}
      <LessonVideoFile lessonId={lesson.id} title={lesson.title} onReplaced={() => router.refresh()} />
      <ImagePicker label="Thumbnail" current={lesson.thumbnail} pending={image} onChange={setImage} />
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}
      {confirming && (
        <DiscardConfirm
          onKeep={() => setConfirming(false)}
          onDiscard={() => {
            void draft.discard().then(onDone);
          }}
        />
      )}
      <div className="flex flex-wrap justify-end gap-gutter-sm">
        <button type="button" onClick={() => (dirty ? setConfirming(true) : onDone())} className={secondaryButton}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className={lesson.status === "draft" ? secondaryButton : primaryButton}
        >
          Save Video
        </button>
        {lesson.status === "draft" && (
          <button type="button" disabled={saving} onClick={() => void submit(true)} className={primaryButton}>
            Save &amp; Publish
          </button>
        )}
      </div>
    </form>
  );
}

const rowAction =
  "inline-flex items-center justify-center rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container";

/**
 * AD2d's video list. The order lives in `CourseManager` (moved with the
 * arrows, saved from the page header). Each row: free preview, add a
 * resource to this video, edit details inline, delete.
 */
export function LessonList({
  courseId,
  courses,
  lessons,
  order,
  onMove,
  editId = null,
}: {
  courseId: string;
  /** Every course, for moving a video to another one. */
  courses: CourseChoice[];
  lessons: AdminLesson[];
  /** Lesson ids in the order shown. */
  order: string[];
  onMove: (index: number, delta: -1 | 1) => void;
  /** A lesson to open for editing on load (the library's edit link). */
  editId?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(editId);
  const [deleting, setDeleting] = useState<AdminLesson | null>(null);
  const [error, setError] = useState("");

  const byId = new Map(lessons.map((l) => [l.id, l]));
  const ordered = order.flatMap((id) => byId.get(id) ?? []);
  const coursePage = `/admin/content/courses/${courseId}`;

  function run(task: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: () => void) {
    setError("");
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

  return (
    <section aria-labelledby="course-videos" className="flex flex-col gap-gutter-sm">
      <div>
        <h2 id="course-videos" className="font-headline text-headline-sm text-on-surface">
          Course Videos ({lessons.length})
        </h2>
        <p className="font-body text-body-sm text-on-surface-variant">
          Reorder videos, pick an optional free preview, or remove videos from this course
        </p>
      </div>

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
        <ol aria-label="Course videos" className="flex flex-col gap-gutter-sm">
          {ordered.map((lesson, index) => {
            const views = `${number.format(lesson.views)} ${lesson.views === 1 ? "view" : "views"}`;
            return (
              <li
                key={lesson.id}
                id={`lesson-${lesson.id}`}
                className="overflow-hidden rounded-md border border-outline-variant bg-surface"
              >
                <div className="flex flex-wrap items-center gap-gutter-sm p-gutter-sm md:flex-nowrap md:p-gutter-md">
                  <div className="flex flex-col md:flex-row">
                    <button
                      type="button"
                      aria-label={`Move ${lesson.title} up`}
                      disabled={index === 0}
                      onClick={() => onMove(index, -1)}
                      className="rounded-full p-0.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-30"
                    >
                      <Icon name="arrow_upward" className="text-title-md" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${lesson.title} down`}
                      disabled={index === ordered.length - 1}
                      onClick={() => onMove(index, 1)}
                      className="rounded-full p-0.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-30"
                    >
                      <Icon name="arrow_downward" className="text-title-md" />
                    </button>
                  </div>
                  <span className="w-5 text-center font-label text-label-lg tabular-nums text-on-surface-variant">
                    {index + 1}
                  </span>
                  <Thumbnail path={lesson.thumbnail?.path ?? null} alt="" className="w-24 shrink-0 rounded-sm md:w-28">
                    <WithVideoState video={lesson.video}>
                      {(video) => {
                        const length = videoLength(lesson.durationSeconds, video);
                        return (
                          <>
                            <VideoPreviewButton lessonId={lesson.id} title={lesson.title} ready={length !== null} />
                            {length !== null && (
                              <span className="pointer-events-none absolute bottom-1 right-1 rounded-sm bg-on-surface/80 px-1 font-mono text-mono-sm tabular-nums text-surface">
                                {formatClock(length)}
                              </span>
                            )}
                          </>
                        );
                      }}
                    </WithVideoState>
                  </Thumbnail>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="line-clamp-2 font-title text-title-sm text-on-surface">{lesson.title}</p>
                    {lesson.isFreePreview && (
                      <span className="mt-gutter-xs inline-flex rounded-full bg-primary-container px-gutter-sm py-0.5 font-label text-label-sm text-on-primary-container">
                        Free Preview
                      </span>
                    )}
                    <WithVideoState video={lesson.video}>
                      {(video) => <VideoStateNote durationSeconds={lesson.durationSeconds} video={video} />}
                    </WithVideoState>
                    <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                      {views} • <LessonResources resources={lesson.resources} returnTo={coursePage} moreHref="#resources" />
                    </p>
                  </div>
                  <div className="flex w-full flex-wrap items-center gap-gutter-xs border-t border-outline-variant pt-gutter-sm md:w-auto md:shrink-0 md:flex-nowrap md:border-0 md:pt-0">
                    <div className="mr-gutter-xs">
                      <PublishToggle kind="lesson" id={lesson.id} title={lesson.title} status={lesson.status} showLabel />
                    </div>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => run(() => setFreePreview({ courseId, lessonId: lesson.isFreePreview ? null : lesson.id }))}
                      className={`mr-auto shrink-0 rounded-full px-gutter-md py-gutter-xs font-label text-label-md md:mr-gutter-xs ${
                        lesson.isFreePreview
                          ? "bg-primary-container text-on-primary-container"
                          : "border border-outline-variant text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      {lesson.isFreePreview ? "Free Preview Active" : "Set as Free Preview"}
                    </button>
                    <TapLink
                      href={`/admin/content/resources/new?courseId=${courseId}&lessonId=${lesson.id}&returnTo=${encodeURIComponent(coursePage)}`}
                      aria-label={`Add resource to ${lesson.title}`}
                      title="Add resource"
                      className={rowAction}
                    >
                      <Icon name="note_add" className="text-title-md" />
                    </TapLink>
                    <button
                      type="button"
                      aria-label={`Edit ${lesson.title}`}
                      onClick={() => setEditing(editing === lesson.id ? null : lesson.id)}
                      className={rowAction}
                    >
                      <Icon name="edit" className="text-title-md" />
                      <DraftChip form="lesson" id={lesson.id} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${lesson.title}`}
                      onClick={() => setDeleting(lesson)}
                      className="inline-flex rounded-full p-gutter-xs text-error hover:bg-error-container"
                    >
                      <Icon name="delete" className="text-title-md" />
                    </button>
                  </div>
                </div>
                {editing === lesson.id && (
                  <LessonEditor lesson={lesson} courseId={courseId} courses={courses} onDone={() => setEditing(null)} />
                )}
              </li>
            );
          })}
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
