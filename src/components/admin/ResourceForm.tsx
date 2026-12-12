"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveResource } from "@/app/admin/actions";
import { ChipGroup } from "@/components/admin/ChipGroup";
import { DraftNotice } from "@/components/admin/DraftNotice";
import { DeleteResourceButton } from "@/components/admin/DeleteResourceButton";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileUploader, type UploadedFile } from "@/components/admin/FileUploader";
import { BlobImage, ImagePicker } from "@/components/admin/ImagePicker";
import { ToggleCard } from "@/components/admin/ToggleCard";
import { UploadPageLayout } from "@/components/admin/UploadPageLayout";
import { isStale, useDraft } from "@/components/admin/useDraft";
import { newResourceDraftId } from "@/lib/drafts";
import { useLeaveWarning } from "@/components/admin/useLeaveWarning";
import type { AdminResource, CourseOption } from "@/lib/admin-content";
import type { PendingImage } from "@/lib/image-crop";
import { publicUrl } from "@/lib/storage";
import { saveWithImage } from "@/lib/thumbnail-upload";

const MAX_RESOURCE_BYTES = 1024 * 1024 * 1024;
const TYPES = [
  { value: "pdf", label: "PDF Guide" },
  { value: "poster", label: "Awareness Poster" },
  { value: "worksheet", label: "Worksheet" },
  { value: "audio", label: "Audio Guide" },
] as const;
const TYPE_ICON: Record<string, string> = {
  pdf: "picture_as_pdf",
  poster: "image",
  worksheet: "assignment",
  audio: "headphones",
};
type ResourceFields = {
  title: string;
  type: (typeof TYPES)[number]["value"];
  description: string;
  courseId: string;
  lessonId: string;
  allowDownload: boolean;
  file: UploadedFile | null;
};
const smallPrimary =
  "rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-50";

/**
 * AD2c: upload a PDF, poster, worksheet or audio guide (up to 1 GB). The file
 * goes from the browser straight to the private `resources` bucket; only its
 * path is sent to `saveResource`.
 *
 * With `resource` the form edits it instead: the current file is kept unless
 * a new one is uploaded (the old object is deleted on save), and so is the
 * cover. Editing keeps the status (the library row has the Publish switch)
 * and offers Save & Publish while the resource is Unpublished, plus Delete.
 * Laid out as Stitch AD2c: form on the left, the file card on the right.
 */
export function ResourceForm({
  courses,
  initialCourseId = "",
  initialLessonId = "",
  resource,
  returnTo = "/admin/content?tab=resources",
}: {
  courses: CourseOption[];
  /** Where back, save and delete go (already checked with `safeReturnTo`). */
  returnTo?: string;
  initialCourseId?: string;
  initialLessonId?: string;
  resource?: AdminResource;
}) {
  const router = useRouter();
  const current: UploadedFile | null = resource
    ? { path: resource.filePath, fileName: resource.fileName, sizeBytes: resource.sizeBytes }
    : null;
  const server: ResourceFields = {
    title: resource?.title ?? "",
    type: resource?.type ?? "pdf",
    description: resource?.description ?? "",
    courseId: resource?.courseId ?? initialCourseId,
    lessonId: resource?.lessonId ?? initialLessonId,
    allowDownload: resource?.allowDownload ?? true,
    file: current,
  };
  const [title, setTitle] = useState(server.title);
  const [type, setType] = useState(server.type);
  const [description, setDescription] = useState(server.description);
  const [courseId, setCourseId] = useState(server.courseId);
  const [lessonId, setLessonId] = useState(server.lessonId);
  const [file, setFile] = useState(server.file);
  const [cover, setCover] = useState<PendingImage | null>(null);
  const [allowDownload, setAllowDownload] = useState(server.allowDownload);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const fields: ResourceFields = { title, type, description, courseId, lessonId, allowDownload, file };
  const canPublish = resource?.status !== "published";
  const dirty = cover !== null || JSON.stringify(fields) !== JSON.stringify(server);
  const draft = useDraft<ResourceFields>({
    form: "resource",
    // A new resource's draft belongs to the course and video it was started from.
    id: resource?.id ?? newResourceDraftId(initialCourseId, initialLessonId),
    baseUpdatedAt: resource?.updatedAt ?? null,
    fields,
    image: cover,
    dirty,
    onRestore: ({ fields: f, image }) => apply(f, image),
  });
  useLeaveWarning(busy > 0);

  function apply(f: ResourceFields, image: PendingImage | null) {
    setTitle(f.title);
    setType(f.type);
    setDescription(f.description);
    setCourseId(f.courseId);
    setLessonId(f.lessonId);
    setAllowDownload(f.allowDownload);
    setFile(f.file);
    setCover(image);
  }

  const lessons = courses.find((c) => c.id === courseId)?.lessons ?? [];
  const canSave = !!file && busy === 0 && !saving && title.trim().length > 0 && courseId !== "";
  const trackBusy = (isBusy: boolean) => setBusy((n) => Math.max(0, n + (isBusy ? 1 : -1)));

  /** `newStatus` left out keeps the resource's status (only when editing). */
  async function save(newStatus?: "draft" | "published") {
    if (!file) return;
    setError("");
    setSaving(true);
    try {
      const result = await saveWithImage(cover, courseId || "standalone", (image) =>
        saveResource({
          id: resource?.id,
          title,
          type,
          description,
          courseId,
          lessonId: lessonId || null,
          ...(newStatus ? { status: newStatus } : {}),
          filePath: file.path,
          fileName: file.fileName,
          sizeBytes: file.sizeBytes,
          cover: image,
          allowDownload,
        }),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await draft.clear();
      router.push(returnTo);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const coverMedia = cover ? (
    <BlobImage blob={cover.output} alt="" />
  ) : resource?.cover ? (
    // eslint-disable-next-line @next/next/no-img-element -- CDN image, shown as is
    <img src={publicUrl("thumbnails", resource.cover.path)} alt="" className="absolute inset-0 h-full w-full object-cover" />
  ) : undefined;

  const deleteButton = resource && (
    <DeleteResourceButton id={resource.id} title={resource.title} disabled={saving} returnTo={returnTo} />
  );

  return (
    <UploadPageLayout
      title={resource ? "Edit Resource" : "Upload Resource"}
      backHref={returnTo}
      backLabel={returnTo.startsWith("/admin/content/courses/") ? "Back to course videos" : "Back to Content Library"}
      actions={
        resource ? (
          <>
            {deleteButton}
            <button
              type="button"
              disabled={!canSave}
              onClick={() => void save()}
              className={canPublish ? secondaryButton : primaryButton}
            >
              Save Changes
            </button>
            {canPublish && (
              <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
                Save &amp; Publish
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" disabled={!canSave} onClick={() => void save("draft")} className={secondaryButton}>
              Save as Unpublished
            </button>
            <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
              Publish Resource
            </button>
          </>
        )
      }
      mobileAction={
        <button
          type="button"
          disabled={!canSave}
          onClick={() => void save(resource ? undefined : "published")}
          className={smallPrimary}
        >
          {resource ? "Save" : "Publish"}
        </button>
      }
      footer={
        resource ? (
          <>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => void save()}
              className={canPublish ? secondaryButton : primaryButton}
            >
              Save Changes
            </button>
            {canPublish && (
              <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
                Save &amp; Publish
              </button>
            )}
            {deleteButton}
          </>
        ) : (
          <>
            <button type="button" disabled={!canSave} onClick={() => void save("draft")} className={secondaryButton}>
              Save Unpublished
            </button>
            <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
              Publish Now
            </button>
          </>
        )
      }
      aside={
        <FileUploader
          label="Resource file"
          folder={courseId || "standalone"}
          accept="application/pdf,image/png,image/jpeg,audio/mpeg,.pdf,.png,.jpg,.jpeg,.mp3"
          maxBytes={MAX_RESOURCE_BYTES}
          hint="Supports PDF, PNG, JPG, or MP3 up to 1 GB"
          current={file}
          media={coverMedia}
          icon={TYPE_ICON[type]}
          onUploaded={setFile}
          onCleared={() => setFile(server.file)}
          onBusyChange={trackBusy}
        />
      }
    >
      {draft.restored && (
        <DraftNotice
          savedAt={draft.restored.savedAt}
          stale={isStale(draft.restored, resource?.updatedAt ?? null)}
          onDiscard={() => {
            void draft.discard();
            apply(server, null);
          }}
        />
      )}
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}

      <Field label="Resource Title" htmlFor="resource-title">
        <input
          id="resource-title"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <ChipGroup label="Resource Type" options={TYPES} value={type} onChange={setType} />

      <Field label="Description" htmlFor="resource-description">
        <textarea
          id="resource-description"
          rows={4}
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <div className={`grid gap-gutter-lg ${resource ? "md:grid-cols-2" : ""}`}>
        <Field label="Assign to Topic / Course" htmlFor="resource-course">
          <select
            id="resource-course"
            value={courseId}
            onChange={(event) => {
              setCourseId(event.target.value);
              setLessonId("");
            }}
            className={fieldClass}
          >
            <option value="" disabled>
              Choose a course
            </option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </Field>

      </div>

      {lessons.length > 0 && (
        <Field label="Attach to a video (optional)" htmlFor="resource-lesson">
          <select
            id="resource-lesson"
            value={lessonId}
            onChange={(event) => setLessonId(event.target.value)}
            className={fieldClass}
          >
            <option value="">The whole course</option>
            {lessons.map((lesson) => (
              <option key={lesson.id} value={lesson.id}>
                {lesson.title}
              </option>
            ))}
          </select>
        </Field>
      )}

      <ImagePicker label="Cover Preview" optional current={resource?.cover ?? null} pending={cover} onChange={setCover} />

      <ToggleCard
        label="Allow Offline Download"
        description="Learners can save the file to their device. Off: it opens in the browser."
        checked={allowDownload}
        onChange={setAllowDownload}
      />
    </UploadPageLayout>
  );
}
