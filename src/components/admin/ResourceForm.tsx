"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveResource } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileUploader, type UploadedFile } from "@/components/admin/FileUploader";
import { DeleteResourceButton } from "@/components/admin/DeleteResourceButton";
import type { AdminResource, CourseOption } from "@/lib/admin-content";
import { formatBytes } from "@/lib/format";

const MAX_RESOURCE_BYTES = 1024 * 1024 * 1024;
const TYPES = [
  { value: "pdf", label: "PDF Guide" },
  { value: "poster", label: "Awareness Poster" },
  { value: "worksheet", label: "Worksheet" },
  { value: "audio", label: "Audio Guide" },
] as const;

/**
 * AD2c: upload a PDF, poster, worksheet or audio guide (up to 1 GB). The file
 * goes from the browser straight to the private `resources` bucket; only its
 * path is sent to `saveResource`.
 *
 * With `resource` the form edits it instead: the current file is kept unless
 * a new one is uploaded (the old object is deleted on save), and so is the
 * cover. Editing has a Status picker, one Save button and Delete.
 */
export function ResourceForm({
  courses,
  initialCourseId = "",
  initialLessonId = "",
  resource,
}: {
  courses: CourseOption[];
  initialCourseId?: string;
  initialLessonId?: string;
  resource?: AdminResource;
}) {
  const router = useRouter();
  const current: UploadedFile | null = resource
    ? { path: resource.filePath, fileName: resource.fileName, sizeBytes: resource.sizeBytes }
    : null;
  const [title, setTitle] = useState(resource?.title ?? "");
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>(resource?.type ?? "pdf");
  const [description, setDescription] = useState(resource?.description ?? "");
  const [courseId, setCourseId] = useState(resource?.courseId ?? initialCourseId);
  const [lessonId, setLessonId] = useState(resource?.lessonId ?? initialLessonId);
  const [status, setStatus] = useState<"draft" | "published">(resource?.status ?? "draft");
  const [file, setFile] = useState<UploadedFile | null>(current);
  const [coverPath, setCoverPath] = useState<string | undefined>();
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const lessons = courses.find((c) => c.id === courseId)?.lessons ?? [];
  const canSave = !!file && busy === 0 && !saving && title.trim().length > 0 && courseId !== "";
  const trackBusy = (isBusy: boolean) => setBusy((n) => Math.max(0, n + (isBusy ? 1 : -1)));

  async function save(newStatus: "draft" | "published") {
    if (!file) return;
    setError("");
    setSaving(true);
    try {
      const result = await saveResource({
        id: resource?.id,
        title,
        type,
        description,
        courseId,
        lessonId: lessonId || null,
        status: newStatus,
        filePath: file.path,
        fileName: file.fileName,
        sizeBytes: file.sizeBytes,
        cover: coverPath ? { path: coverPath, sourcePath: null, crop: null } : undefined,
        allowDownload: resource?.allowDownload ?? true,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/admin/content?tab=resources");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-gutter-lg rounded-md border border-outline-variant p-gutter-lg"
    >
      <Field label="Resource Title" htmlFor="resource-title">
        <input
          id="resource-title"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <Field label="Resource Type" htmlFor="resource-type">
        <select
          id="resource-type"
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
          className={fieldClass}
        >
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Description" htmlFor="resource-description">
        <textarea
          id="resource-description"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>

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

      {resource && (
        <Field label="Status" htmlFor="resource-status">
          <select
            id="resource-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
            className={fieldClass}
          >
            <option value="draft">Unpublished</option>
            <option value="published">Published</option>
          </select>
        </Field>
      )}

      <FileUploader
        label={resource ? "Replace Cover Preview (optional)" : "Cover Preview"}
        bucket="thumbnails"
        folder={courseId || "standalone"}
        accept="image/jpeg,image/png,image/webp"
        maxBytes={2 * 1024 * 1024}
        hint="JPG, PNG or WebP up to 2 MB"
        onUploaded={(uploaded) => setCoverPath(uploaded.path)}
        onCleared={() => setCoverPath(undefined)}
        onBusyChange={trackBusy}
      />

      {resource && (
        <p className="font-body text-body-md text-on-surface-variant">
          Current file: <span className="text-on-surface">{resource.fileName}</span> ({formatBytes(resource.sizeBytes)}).
          Upload another below to replace it.
        </p>
      )}
      <FileUploader
        label={resource ? "Replace file (optional)" : "Resource file"}
        bucket="resources"
        folder={courseId || "standalone"}
        accept="application/pdf,image/png,image/jpeg,audio/mpeg,.pdf,.png,.jpg,.jpeg,.mp3"
        maxBytes={MAX_RESOURCE_BYTES}
        hint="Supports PDF, PNG, JPG, or MP3 up to 1 GB"
        onUploaded={setFile}
        onCleared={() => setFile(current)}
        onBusyChange={trackBusy}
      />

      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-gutter-sm">
        {resource ? (
          <>
            <DeleteResourceButton id={resource.id} title={resource.title} disabled={saving} />
            <button type="button" disabled={!canSave} onClick={() => void save(status)} className={primaryButton}>
              Save Changes
            </button>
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
        )}
      </div>
    </form>
  );
}
